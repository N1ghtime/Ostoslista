import { notebook, ink } from "./handwriting.mjs";
import { headers, fold, similarity, resolveRows } from "./reading.mjs";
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
      self.postMessage({ progress: rows.length, total: boxes.length * 2 });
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

    const medianHeight = rows.map((b) => b.h).sort((a, b) => a - b)[
      Math.floor(rows.length / 2)
    ];
    for (const b of rows) {
      if (b.w > 2 * b.h || b.h < 22 || titles.includes(b)) continue;
      if (b.h > 1.55 * b.w) {
        b.parts = [];
        for (const y of [b.y, b.y + b.h * 0.5]) {
          const half = { x: b.x - 8, y, w: b.w + 16, h: b.h * 0.5 };
          b.parts.push({
            ...half,
            variants: [
              await read(img, half, model, chars),
              await read(img, half, model, chars, true),
            ],
          });
        }
      } else if (
        b.variants.some((t) => /^[x×]?\d+[x×]?$/i.test(t)) ||
        b.w < 1.3 * b.h
      ) {
        const padded = { ...b, x: b.x - 0.52 * b.h, w: b.w + 0.75 * b.h };
        b.digits = [
          await read(img, padded, model, chars),
          await read(img, padded, model, chars, area),
        ];
      }
    }

    let progress = rows.length;
    for (const b of rows) {
      self.postMessage({ progress: ++progress, total: boxes.length * 2 });
      if (titles.includes(b) || (titles.length >= 2 && b.y + b.h < titles[0].y))
        continue;
      const raw = b.variants.find((t) => fold(t).length >= 2);
      if (b.parts || (!raw && b.w < 1.65 * b.h) || b.h < 12) continue;
      if (
        titles.some((t) => Math.abs(t.y - b.y) < 1.1 * b.h) &&
        /^[A-ZÄÖÅ]{2}/.test(raw || "") &&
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

      if (b.w < 3.8 * b.h || !raw || fold(raw).length < 3) {
        const pad = Math.min(b.x, b.h * 0.9);
        const wider = {
          ...b,
          x: b.x - pad,
          w: b.w + pad,
          y: b.y - b.h * 0.15,
          h: b.h * 1.3,
        };
        b.variants.push(
          await read(img, wider, model, chars, false, b.h * 0.55),
          await read(img, wider, model, chars, area, b.h * 0.55),
        );
      }
      if (
        b.variants.some((v) => /[x×]\s*[zil?]?$/i.test(v)) ||
        b.h > b.w * 0.28 ||
        (right && right.x - b.x - b.w < 1.8 * b.h && right.w < 2 * b.h)
      ) {
        const tail = Math.min(
          2.6 * b.h,
          right && right.w > 2 * b.h
            ? Math.max(0, right.x - b.x - b.w)
            : Infinity,
        );
        b.variants.push(
          await read(img, b, model, chars, false, tail),
          await read(img, b, model, chars, area, tail),
        );
      }

      // A raised count can merge with the line below or sit above the baseline.
      if (b.h > b.w * 0.25 && b.w > b.h * 2.7 && b.h > 1.5 * medianHeight) {
        const corner = {
          x: b.x + b.w - 0.95 * b.h,
          y: b.y,
          w: b.h,
          h: b.h * 0.52,
        };
        b.raised = [
          await read(img, corner, model, chars),
          await read(img, corner, model, chars, true),
        ];
      }
      if (
        b.variants.some((v) => /[^0-9]x$/i.test(v)) &&
        !b.variants.some((v) => /x\s*\d+$/i.test(v))
      ) {
        const end = {
          x: b.x + b.w - b.h * 1.6,
          y: b.y - b.h * 0.4,
          w: b.h * 2,
          h: b.h * 1.5,
        };
        b.suffix = [
          await read(img, end, model, chars),
          await read(img, end, model, chars, true),
        ];
      }
      if (b.variants.length <= 5 || b.variants.some((v) => /x\s*\?$/i.test(v)))
        b.variants.push(
          await read(img, b, model, chars, area, Math.max(0, extra)),
        );
    }
    const out = resolveRows(rows, titles, words, img.width);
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
