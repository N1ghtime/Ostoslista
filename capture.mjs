import { ask } from "./ui.mjs";
import {
  btn,
  modal,
  note,
  el,
  div,
  actions,
  split,
  bold,
  run,
  flash,
  warning,
} from "./ui.mjs";
import { check } from "./data.mjs";

// Locate occupied strips from locally contrasting ink. Exclude isolated
// pixels and leave generous margins for quantities and titles.
export function analyse(p, w, h) {
  const xs = new Uint32Array(w),
    ys = new Uint32Array(h);
  let light = 0,
    detail = 0,
    strokes = 0;
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++) {
      const i = 4 * (y * w + x) + 1,
        g = p[i],
        diff = (p[i - 8] + p[i + 8] + p[i - w * 8] + p[i + w * 8]) / 4 - g;
      light += g;
      detail += Math.abs(
        4 * g - p[i - 4] - p[i + 4] - p[i - 4 * w] - p[i + 4 * w],
      );
      if (
        diff > 16 &&
        g < 206 &&
        (p[i + 1] - g > 5 || (diff > 45 && g < 140))
      ) {
        xs[x]++;
        ys[y]++;
        strokes++;
      }
    }
  function span(arr, threshold) {
    const first = arr.findIndex((n) => n >= threshold),
      last = arr.findLastIndex((n) => n >= threshold);
    if (first < 0 || last - first < arr.length * 0.12) return [0, 1];
    return [
      Math.max(0, first / arr.length - 0.06),
      Math.min(1, last / arr.length + 0.06),
    ];
  }
  const count = (w - 4) * (h - 4);
  const box = [
    ...span(xs, Math.max(2, h * 0.005)),
    ...span(ys, Math.max(2, w * 0.005)),
  ];
  return {
    box,
    dim: light / count < 92,
    blur: detail / count < 5 || strokes < count * 0.0006,
  };
}
function draw(canvas, img, turns, max) {
  const w = turns % 2 ? img.height : img.width,
    h = turns % 2 ? img.width : img.height;
  const scale = Math.min(1, max / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(
    img,
    (-img.width * scale) / 2,
    (-img.height * scale) / 2,
    img.width * scale,
    img.height * scale,
  );
  return ctx;
}
const whole = () => [0, 1, 0, 1];
function crop(canvas, box) {
  const [x, x2, y, y2] = box;
  const out = el("canvas");
  out.width = Math.round((x2 - x) * canvas.width);
  out.height = Math.round((y2 - y) * canvas.height);
  out.getContext("2d").drawImage(canvas, -x * canvas.width, -y * canvas.height);
  return out;
}
async function prepare(page) {
  if (!page.turns && page.box.every((v, i) => v === whole()[i]))
    return page.file;
  const img = await createImageBitmap(page.file);
  try {
    const canvas = el("canvas");
    draw(canvas, img, page.turns, 4096);
    const region = crop(canvas, page.box);
    return await new Promise((ok, fail) =>
      region.toBlob(
        (blob) =>
          blob
            ? ok(blob)
            : fail(Error("Rajaus ei onnistunut. Kokeile pienempää kuvaa.")),
        "image/jpeg",
        0.97,
      ),
    );
  } finally {
    img.close();
  }
}
export function cameraView(start, install) {
  const { body, foot, d, close } = modal("Lue ostoslista");
  const pages = [],
    editor = div("stack tight"),
    pagesBar = div("rail");
  let at = 0,
    revision = 0;
  function choose(camera, replace = false) {
    const f = el("input");
    f.type = "file";
    f.accept = "image/*";
    f.multiple = !camera;
    if (camera) f.setAttribute("capture", "environment");
    f.onchange = run(async () => {
      if (!d.open) return;
      const files = [...f.files];
      if (!files.length) return;
      if (replace) pages.splice(at, 1);
      if (!replace) at = pages.length;
      pages.splice(
        at,
        0,
        ...files.map((file) => ({ file, turns: 0, box: whole() })),
      );
      await show();
    });
    f.click();
  }
  async function guided() {
    const win = modal("Kuvaa rajaimella"),
      video = el("video"),
      status = note("Avataan kameraa…");
    video.muted = true;
    video.playsInline = true;
    const stop = () => video.srcObject?.getTracks().forEach((t) => t.stop());
    win.d.addEventListener("close", stop);
    const exit = () => {
      stop();
      win.close();
    };
    const snap = btn(
      "Kuvaa sivu",
      async () => {
        const canvas = el("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext("2d").drawImage(video, 0, 0);
        const file = await new Promise((ok) =>
          canvas.toBlob(ok, "image/jpeg", 0.97),
        );
        if (!win.d.open) return;
        check(file, "Kuvaa ei saatu tallennettua. Käytä puhelimen kameraa.");
        exit();
        at = pages.length;
        pages.push({ file, turns: 0, box: whole() });
        await show();
      },
      "primary",
      "camera",
    );
    snap.disabled = true;
    win.body.append(status, div("live-frame", video));
    win.foot.append(
      btn("Puhelimen kamera", () => {
        exit();
        choose(true);
      }),
      snap,
    );
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 3840 },
          height: { ideal: 2160 },
        },
        audio: false,
      });
      video.srcObject = stream;
      if (!win.d.open) return stop();
      await video.play();
      status.textContent =
        "Aseta koko lista kehyksen sisään. Pidä puhelin suorassa.";
      snap.disabled = false;
    } catch {
      stop();
      status.textContent =
        "Kameraa ei voitu avata. Kokeile puhelimen omaa kameraa tai valitse tallennettu kuva.";
    }
  }
  const guidedButton = () =>
    navigator.mediaDevices?.getUserMedia
      ? btn("Kuvaa rajaimella", guided, "tint")
      : null;
  const frame = div("frame", div("guides"), bold("Pidä koko paperi kuvassa"));
  const take = btn("Ota kuva", () => choose(true), "primary", "camera");
  const browse = btn("Valitse kuva tai kuvakaappaus", () => choose(false));
  const go = btn(
    "Tunnista",
    async () => {
      const jobs = pages.map((page) => () => prepare(page));
      close();
      start(jobs);
    },
    "primary full",
    "list",
  );
  const initial = div(
    "stack",
    frame,
    take,
    guidedButton(),
    browse,
    note(
      "Voit valita useita kuvia. Lisää sama sivu vain kerran. Kuvat käsitellään tällä laitteella.",
    ),
    btn("Valmistele tunnistus", install),
  );
  body.append(initial, pagesBar, editor);
  async function show() {
    const version = ++revision;
    initial.hidden = !!pages.length;
    pagesBar.replaceChildren();
    editor.replaceChildren();
    foot.replaceChildren();
    if (!pages.length) return;
    pages.forEach((p, i) =>
      pagesBar.append(
        btn(
          "Sivu " + (i + 1),
          () => {
            at = i;
            return show();
          },
          i === at ? "chip tint" : "chip",
        ),
      ),
    );
    const page = pages[at],
      canvas = el("canvas");
    editor.append(note("Avataan kuvaa…"));
    let img;
    try {
      img = await createImageBitmap(page.file);
      if (!d.open || version !== revision) return;
      check(
        img.width * img.height <= 32000000 &&
          Math.min(img.width, img.height) >= 80,
        "Kuva on liian suuri tai pieni.",
      );
      draw(canvas, img, page.turns, 850);
    } catch (e) {
      editor.replaceChildren(
        warning("Kuvaa ei voi käyttää. Valitse toinen JPG- tai PNG-kuva."),
        btn("Poista sivu", remove),
      );
      return;
    } finally {
      img?.close();
    }
    const { width: w, height: h } = canvas;
    const info = analyse(
      canvas.getContext("2d").getImageData(0, 0, w, h).data,
      w,
      h,
    );
    const layer = div("crop-mark"),
      wrap = div("crop-wrap", canvas, layer);
    const sample = div("stack tight");
    function refresh() {
      const [x, x2, y, y2] = page.box;
      Object.assign(layer.style, {
        left: x * 100 + "%",
        top: y * 100 + "%",
        width: (x2 - x) * 100 + "%",
        height: (y2 - y) * 100 + "%",
      });
      sample.replaceChildren(crop(canvas, page.box));
    }
    for (const [x, y, label] of [
      [0, 2, "Vasen yläkulma"],
      [1, 2, "Oikea yläkulma"],
      [0, 3, "Vasen alakulma"],
      [1, 3, "Oikea alakulma"],
    ]) {
      const handle = btn("", () => {}, "handle");
      handle.setAttribute("aria-label", label);
      handle.style.left = x * 100 + "%";
      handle.style.top = (y - 2) * 100 + "%";
      function move(i, v) {
        const b = page.box,
          other = b[i ^ 1];
        b[i] =
          i % 2
            ? Math.min(1, Math.max(v, other + 0.12))
            : Math.max(0, Math.min(v, other - 0.12));
        refresh();
      }
      handle.onpointerdown = (e) => handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (e) => {
        if (handle.hasPointerCapture(e.pointerId)) {
          const rect = wrap.getBoundingClientRect();
          move(x, (e.clientX - rect.left) / rect.width);
          move(y, (e.clientY - rect.top) / rect.height);
        }
      };
      handle.onkeydown = (e) => {
        if (!e.key.startsWith("Arrow")) return;
        e.preventDefault();
        const i = /Up|Down/.test(e.key) ? y : x;
        move(i, page.box[i] + (/Right|Down/.test(e.key) ? 0.02 : -0.02));
      };
      layer.append(handle);
    }
    refresh();
    function remove() {
      pages.splice(at, 1);
      at = Math.max(0, at - 1);
      return show();
    }
    editor.replaceChildren(
      note("Vedä kulmista. Tarkista, että otsikot ja määrät jäävät mukaan."),
      wrap,
      ...(info.dim || info.blur
        ? [
            warning(
              info.dim
                ? "Kuva voi olla liian tumma. Kokeile valoisampaa paikkaa."
                : "Teksti voi olla epätarkka. Tarkista esikatselu.",
            ),
          ]
        : []),
      actions(
        btn(
          "Rajaa automaattisesti",
          () => {
            page.box = [...info.box];
            refresh();
            if (page.box.every((v, i) => v === whole()[i]))
              flash("Rajaa käsin vetämällä kulmista.");
          },
          "tint",
        ),
        btn("Käännä 90°", () => {
          page.turns = (page.turns + 1) % 4;
          page.box = whole();
          return show();
        }),
        btn("Koko kuva", () => {
          page.box = whole();
          refresh();
        }),
      ),
      el("details", "", el("summary", "", "Esikatsele rajausta"), sample),
      actions(
        btn("Lisää sivu", () => choose(false), "", "plus"),
        guidedButton(),
        btn("Kuvaa uusi sivu", () => choose(true)),
        btn("Ota uudelleen", () => choose(true, true)),
        btn("Poista sivu", remove, "danger"),
      ),
    );
    go.lastChild.textContent =
      "Tunnista · " + pages.length + " sivu" + (pages.length === 1 ? "" : "a");
    foot.append(go);
  }
  d.guard = async () =>
    !pages.length || (await ask("Hylätäänkö valitut kuvat?"));
}
