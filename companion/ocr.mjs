import { notebook, ink, quantity, spellingKey } from "./handwriting.mjs";
import * as ort from "./ort.wasm.min.mjs";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./", import.meta.url).href;
const session = async (name) =>
  ort.InferenceSession.create(
    new Uint8Array(await (await fetch(name + ".onnx")).arrayBuffer()),
    { executionProviders: ["wasm"] },
  );
const load = async (file) =>
  (await (await fetch(file)).text()).trimEnd().split(/\r?\n/);
const fold = (s) => s.toLowerCase().replace(/[^a-zäöå]/g, "");
function similarity(a, b) {
  const row = new Array(b.length + 1).fill(0);
  for (const x of a) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = x === b[j - 1] ? prev + 1 : Math.max(row[j], row[j - 1]);
      prev = old;
    }
  }
  return (2 * row[b.length]) / (a.length + b.length);
}
function pixels(image, x, y, w, h, W, H) {
  const canvas = new OffscreenCanvas(W, H),
    ctx = canvas.getContext("2d");
  ctx.drawImage(image, x, y, w, h, 0, 0, W, H);
  return ctx.getImageData(0, 0, W, H).data;
}
async function infer(model, data, w, h) {
  const result = await model.run({
    [model.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, h, w]),
  });
  return result[model.outputNames[0]];
}
async function detect(img, model) {
  const scale = Math.min(1, 2950 / Math.max(img.width, img.height)),
    w = Math.round((img.width * scale) / 32) * 32,
    h = Math.round((img.height * scale) / 32) * 32;
  const rgba = pixels(img, 0, 0, img.width, img.height, w, h),
    n = w * h,
    tensor = new Float32Array(3 * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 3; j++)
      tensor[i + n * j] = rgba[4 * i + 2 - j] / 127.5 - 1;
  const { data } = await infer(model, tensor, w, h),
    boxes = [],
    queue = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (!(data[i] > 0.3)) continue;
    let a = i % w,
      b = (i / w) | 0,
      c = a,
      d = b,
      head = 0,
      tail = 1,
      sum = data[i];
    queue[0] = i;
    data[i] = 0;
    while (head < tail) {
      const pt = queue[head++],
        x = pt % w,
        y = (pt / w) | 0;
      a = Math.min(a, x);
      b = Math.min(b, y);
      c = Math.max(c, x);
      d = Math.max(d, y);
      for (const j of [
        pt - 1,
        pt + 1,
        pt - w,
        pt + w,
        pt - w - 1,
        pt - w + 1,
        pt + w - 1,
        pt + w + 1,
      ])
        if (data[j] > 0.3) {
          queue[tail++] = j;
          sum += data[j];
          data[j] = 0;
        }
    }
    if (
      c - a < 4 ||
      d - b < 3 ||
      tail < 22 ||
      sum / tail < 0.48 ||
      d - b > h * 0.25
    )
      continue;
    const ext = (tail * 0.8) / (c - a + d - b);
    boxes.push({
      x: Math.max(0, Math.round(((a - ext) * img.width) / w)),
      y: Math.max(0, Math.round(((b - ext) * img.height) / h)),
      w: Math.round(((c - a + ext * 2) * img.width) / w),
      h: Math.round(((d - b + ext * 2) * img.height) / h),
    });
  }
  return boxes.sort((a, b) => a.y - b.y).slice(0, 120);
}
async function read(img, box, model, chars, clean = false, extra = 0) {
  const { x, y, w, h } = box,
    H = 48,
    W = Math.min(1600, Math.round((H * (w + 8 + extra)) / (h + 8))),
    width = Math.max(W, 320);
  let p = pixels(
    img,
    Math.max(0, x - 4),
    Math.max(0, y - 4),
    w + 8 + extra,
    h + 8,
    W,
    H,
  );
  if (typeof clean === "object") {
    const slope = (y) =>
      clean.first +
      ((clean.last - clean.first) * (y - clean.top)) /
        (clean.bottom - clean.top);
    p = ink(p, W, H, slope(y), slope(y + h));
    clean = false;
  }
  const data = new Float32Array(width * H * 3);
  for (let i = 0; i < W * H; i++) {
    const a = p[4 * i],
      b = p[4 * i + 1],
      c = p[4 * i + 2];
    let v = 0;
    if (clean) {
      let sum = 0,
        n = 0;
      for (let k = -15; k <= 15; k += 3) {
        const j = i + k * W;
        if (j < 0 || j >= W * H) continue;
        sum += p[j * 4 + 1];
        n++;
      }
      v =
        255 -
        Math.min(255, Math.max(0, (sum / n - b - 14) * 5, (c - a - 14) * 6));
    }
    for (let j = 0; j < 3; j++)
      data[(i % W) + width * (((i / W) | 0) + j * H)] =
        (clean ? v : p[4 * i + 2 - j]) / 127.5 - 1;
  }
  const result = await infer(model, data, width, H),
    size = result.dims.at(-1),
    scores = result.data;
  let text = "",
    prev = 0;
  for (let j = 0; j < scores.length; j += size) {
    let best = 0;
    for (let k = 1; k < size; k++)
      if (scores[j + k] > scores[j + best]) best = k;
    if (best && prev !== best) text += chars[best] || "";
    prev = best;
  }
  return text.trim();
}
const headers = [
  "MAITO",
  "HEVI",
  "LIHA",
  "TEOLLINEN",
  "LAPSET",
  "PAKASTE",
  "RUOAT",
  "RYHMÄT",
  "ATERIAT",
  "PAKASTEET",
  "KUIVAT",
  "JUOMAT",
  "KALA JA LIHA",
  "LEIPÄTUOTTEET",
  "KODINHOITO",
  "HYGIENIA",
  "HERKUT",
  "MAUSTEET",
  "PAKASTIMET",
  "MUUT",
];
self.onmessage = async ({ data: file }) => {
  try {
    const start = performance.now(),
      img = await createImageBitmap(file);
    if (
      img.width * img.height > 32000000 ||
      Math.min(img.width, img.height) < 80
    )
      throw Error("Kuvan koko ei sovi tunnistukseen.");
    const chars = ["", ...(await load("./chars.txt")), " "],
      words = [
        ...new Set([
          ...(await load("./words.txt")),
          "ikaffe",
          "kaurajuoma",
          "kahvimaito",
          "kahvikerma",
        ]),
      ];
    const detector = await session("detect"),
      area = notebook(await detect(img, detector), img.width, img.height),
      boxes = area.boxes;
    await detector.release();
    const model = await session("latin"),
      rows = [];
    for (const box of boxes) {
      const variants = [
        await read(img, box, model, chars),
        await read(img, box, model, chars, true),
      ];
      rows.push({ ...box, variants });
      self.postMessage({ progress: rows.length, total: boxes.length });
    }
    const titles = rows.filter((b) =>
      b.variants.some(
        (t) =>
          headers.includes(t) ||
          (b.y < rows[0].y + b.h * 1.3 &&
            /^[A-ZÄÖÅ]{2}/.test(t) &&
            headers.some((h) => similarity(fold(h), fold(t)) >= 0.65)) ||
          (t === t.toUpperCase() &&
            headers.some((h) => similarity(fold(h), fold(t)) > 0.72)),
      ),
    );
    // Recover abbreviated headings aligned with other columns.
    for (const b of rows)
      if (
        !titles.includes(b) &&
        titles.length >= 2 &&
        titles.some((t) => Math.abs(t.y - b.y) < b.h * 1.1) &&
        b.variants.some(
          (v) =>
            /^[A-ZÄÖÅ]{2}/.test(v) &&
            headers.some((t) => similarity(fold(v), fold(t)) > 0.5),
        )
      )
        titles.push(b);
    const out = [];
    for (const b of rows) {
      if (titles.includes(b) || (titles.length >= 2 && b.y + b.h < titles[0].y))
        continue;
      const raw = b.variants.find((t) => fold(t).length >= 2);
      if (!raw) continue;
      if (
        titles.some((t) => Math.abs(t.y - b.y) < 1.1 * b.h) &&
        /^[A-ZÄÖÅ]{2}/.test(raw) &&
        headers.some((t) => similarity(fold(raw), fold(t)) > 0.5)
      )
        continue;
      const right = rows
        .filter(
          (t) =>
            t.x > b.x + b.w &&
            Math.abs(t.y + t.h / 2 - b.y - b.h / 2) < 0.6 * b.h,
        )
        .sort((a, b) => a.x - b.x)[0];
      const extra = Math.min(
        1.35 * b.h,
        right && fold(right.variants[0]).length >= 2
          ? right.x - b.x - b.w - 6
          : Infinity,
      );
      if (extra > 4)
        b.variants.push(
          await read(img, b, model, chars, false, extra),
          await read(img, b, model, chars, true, extra),
        );
      const tight = { ...b, x: b.x + 3, y: b.y + 4, w: b.w - 6, h: b.h - 8 };
      if (tight.h > 4 && tight.w > 10)
        b.variants.push(
          await read(img, tight, model, chars, false, Math.max(0, extra)),
        );
      const count = quantity(
        b.variants,
        right && right.x - b.x - b.w < 1.6 * b.h ? right.variants[0] : null,
      );
      const normalize = (s) => fold(s).replace(/[äå]/g, "a").replace(/ö/g, "o");
      const score = () =>
        words
          .map((w) => [
            w,
            Math.max(
              ...b.variants.map((v) =>
                Math.max(
                  similarity(normalize(w), normalize(v)),
                  /ff/.test(w) && /tt/.test(v)
                    ? similarity(
                        normalize(w),
                        normalize(v).replace("tt", "ff"),
                      ) - 0.04
                    : 0,
                ),
              ),
            ),
          ])
          .sort((a, b) => b[1] - a[1]);
      let scores = score();
      const sure = () =>
        scores[0][1] >= 0.66 &&
        scores[0][1] - scores[1][1] >= 0.055 &&
        fold(raw).length >= 3;
      if (!sure()) {
        b.variants.push(
          await read(img, b, model, chars, area, Math.max(0, extra)),
        );
        scores = score();
      }
      const normalized = normalize(raw);
      const compound =
        normalized.length >= 8 &&
        scores[0][1] > 0.72 &&
        scores[0][1] > scores[1][1] &&
        normalize(scores[0][0]).startsWith(normalized.slice(0, 6)) &&
        normalize(scores[1][0]).length <= normalized.length * 0.6;
      const confident =
        compound ||
        sure() ||
        (scores[0][1] >= 0.78 &&
          scores[0][1] - scores[1][1] >= 0.035 &&
          normalized.length >= 5);
      const name = confident ? scores[0][0] : spellingKey(raw) || raw;
      const section = titles
        .filter((t) => t.y <= b.y && t.x <= b.x + b.w * 0.45)
        .sort(
          (a, c) => Math.abs(a.x - b.x) - Math.abs(c.x - b.x) || c.y - a.y,
        )[0];
      const sectionName =
        section &&
        headers
          .slice()
          .sort(
            (x, y) =>
              Math.max(
                ...section.variants.map((v) => similarity(fold(y), fold(v))),
              ) -
                Math.max(
                  ...section.variants.map((v) => similarity(fold(x), fold(v))),
                ) || x.length - y.length,
          )[0];
      out.push({
        box: { x: b.x, y: b.y, w: b.w, h: b.h },
        section: sectionName,
        raw,
        name: name === "konetiskitbl" ? "konetiskitabletit" : name,
        count,
        selected: confident && b.x + b.w < img.width - 2,
      });
    }
    await model.release();
    img.close();
    self.postMessage({
      out,
      area: { top: area.top, bottom: area.bottom },
      ms: performance.now() - start,
      heap: performance.memory?.usedJSHeapSize || null,
    });
  } catch (e) {
    self.postMessage({ error: String(e.message || e) });
  }
};
