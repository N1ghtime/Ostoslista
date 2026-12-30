import { correctedReading, scanCount } from "./dictionary.mjs";
import { spellingKey } from "./handwriting.mjs";
import { database } from "./data.mjs";
import {
  modal,
  el,
  split,
  note,
  btn,
  checkBox,
  field,
  input,
  div,
  step,
  flash,
  choose,
  saveBlob,
} from "./ui.mjs";
import { productRow, suggest, lower } from "./shop.mjs";
export async function installOcr() {
  const { body, foot, close } = modal("Käsialantunnistus");
  const p = note("Valmistellaan…");
  body.append(p);
  try {
    await navigator.serviceWorker.ready;
    let size = 0;
    for (const file of [
      "ocr.mjs",
      "detect.onnx",
      "latin.onnx",
      "chars.txt",
      "words.txt",
      "ort.wasm.min.mjs",
      "ort-wasm-simd-threaded.wasm",
      "ort-wasm-simd-threaded.mjs",
    ]) {
      const r = await fetch("./" + file);
      if (!r.ok) throw Error("Mallin lataus epäonnistui.");
      size += (await r.arrayBuffer()).byteLength;
      p.textContent = "Ladattu " + (size / 1e6).toFixed(1) + " Mt";
    }
    p.textContent += " · Valmis";
  } catch (e) {
    p.textContent = e.message;
  }
  foot.append(btn("Sulje", close));
}
export async function recognize(file, s, index, map, done, pick) {
  const { body, foot, close, d } = modal("Tarkista tunnistus");
  const p = note("Luetaan kuvaa…");
  body.append(p);
  const src = URL.createObjectURL(file),
    image = el("img", "scan-preview");
  image.src = src;
  image.alt = "Alkuperäinen ostoslista";
  d.addEventListener("close", () => URL.revokeObjectURL(src), { once: true });
  body.prepend(
    el("details", "", el("summary", "", "Näytä alkuperäinen kuva"), image),
  );
  const worker = new Worker("./ocr.mjs", { type: "module" });
  d.addEventListener("close", () => worker.terminate());
  worker.onerror = () => {
    p.textContent =
      "Tunnistus ei käynnistynyt. Tarkista asetusten mallit ja selain.";
  };
  worker.onmessage = async ({ data }) => {
    if (data.progress) {
      p.textContent =
        "Tunnistetaan tekstiä · " +
        Math.floor((100 * data.progress) / data.total) +
        " %";
      return;
    }
    worker.terminate();
    if (data.error) {
      p.textContent = data.error;
      return;
    }
    p.textContent =
      data.out.length + " ehdotusta · " + (data.ms / 1000).toFixed(1) + " s";
    let collect = false;
    const entries = [],
      checks = [],
      samples = [];
    body.append(
      checkBox(
        "Säilytä korjatut rivikuvat tällä laitteella",
        false,
        (v) => (collect = v),
      ),
      note(
        "Valinnainen · enintään 100 rajattua näytettä. Kuvat eivät siirry varmuuskopioon tai yhteiselle listalle.",
      ),
    );
    body.append(
      split(
        btn("Valitse kaikki", () =>
          checks.forEach(({ toggle, note }) => {
            if (!note) toggle.checked = true;
          }),
        ),
        btn("Poista valinnat", () =>
          checks.forEach(({ toggle }) => (toggle.checked = false)),
        ),
      ),
    );
    for (const r of data.out) {
      const key = lower(r.raw),
        reading = correctedReading(r, s);
      const name = input(reading.term, "Tuote tai ryhmä");
      const original = name.value,
        originalCount = r.count;
      r.selected = reading.selected;
      let learn = false,
        picked;
      const box = checkBox(r.raw, r.selected, () => {}),
        toggle = box.querySelector("input");
      checks.push({ toggle, note: r.note });
      const hint = note(""),
        conversion = note(""),
        controls = div("line");
      let manual = false;
      function setCount(id) {
        const packs = scanCount(originalCount, id, s);
        if (!manual) {
          r.count = packs;
          controls.replaceChildren(
            step(packs, (n) => {
              manual = true;
              r.count = n;
              conversion.textContent = "";
            }),
          );
        }
        conversion.textContent =
          manual || packs === originalCount
            ? ""
            : originalCount +
              " kpl · " +
              s.pieces[id] +
              " kpl/pakkaus → " +
              packs +
              " pakkausta";
      }
      function preview() {
        const term = name.value.trim();
        if (!term) {
          setCount(null);
          hint.textContent = "";
          return;
        }
        if (
          s.templates.some((g) => !g.draft && lower(g.name) === lower(term))
        ) {
          setCount(null);
          hint.textContent = "Tallennettu ryhmä";
          return;
        }
        const row = { term };
        suggest(row, index, s.preferences, s.store, { shopping: true });
        setCount(row.id);
        hint.textContent = row.id
          ? (row.confirmed ? "Valittu · " : "Tarkista ehdotus · ") +
            map.get(row.id).name
          : "Ei osumaa · säilyy tekstinä";
      }
      preview();
      name.oninput = () => {
        preview();
        picked = null;
        toggle.checked = true;
      };
      entries.push(() => {
        if (!toggle.checked || !name.value.trim()) return null;
        const term = name.value.trim();
        if (learn) s.spellings[spellingKey(key) || key] = term;
        if (
          collect &&
          r.box &&
          (term !== original || (manual && r.count !== originalCount))
        )
          samples.push({ box: r.box, term, count: r.count });
        if (picked) return productRow(picked, r.count);
        const group = s.templates.find(
          (g) => !g.draft && lower(g.name) === lower(term),
        );
        if (group) {
          s.lists[s.current].groups.push({
            ...structuredClone(group),
            batches: r.count,
          });
          return null;
        }
        const e = productRow({ name: term, sokId: null }, r.count);
        suggest(e, index, s.preferences, s.store, { shopping: true });
        return e;
      });
      body.append(
        div(
          "box stack tight",
          split(
            box,
            el("small", "badge", r.selected ? "Tunnistettu" : "Tarkista"),
          ),
          div("line", name, controls),
          conversion,
          r.note && note(r.note + " · ei valittu automaattisesti"),
          r.section && el("small", "eyebrow", r.section),
          hint,
          pick &&
            btn(
              "Valitse luettelosta",
              () =>
                pick({
                  shopping: true,
                  row: { term: name.value },
                  term: name.value,
                  onPick: (product) => {
                    picked = product;
                    setCount(product.sokId);
                    name.value = product.name;
                    hint.textContent = "Oma valinta · " + product.name;
                    toggle.checked = true;
                  },
                }),
              "tint",
            ),
          checkBox("Muista kirjoitusasu", false, (v) => (learn = v)),
        ),
      );
    }
    foot.append(
      btn(
        "Lisää valitut",
        async () => {
          const rows = entries.map((f) => f()).filter(Boolean);
          if (samples.length) {
            try {
              const db = await database(),
                old = (await db.get("samples")) || [];
              await image.decode();
              for (const { box: b, term, count } of samples) {
                const canvas = el("canvas");
                canvas.width = Math.min(384, b.w);
                canvas.height = Math.min(
                  112,
                  Math.ceil((b.h * canvas.width) / b.w),
                );
                canvas
                  .getContext("2d")
                  .drawImage(
                    image,
                    b.x,
                    b.y,
                    b.w,
                    b.h,
                    0,
                    0,
                    canvas.width,
                    canvas.height,
                  );
                old.push({
                  term,
                  count,
                  preview: canvas.toDataURL("image/jpeg", 0.78),
                });
              }
              await db.put({ samples: old.slice(-100) });
            } catch {
              flash("Näytteiden tallennus epäonnistui.");
            }
          }
          close();
          return done(rows);
        },
        "primary",
      ),
    );
  };
  worker.postMessage(file);
}
export async function diagnostics() {
  const { body } = modal("Selaintesti");
  const space = await navigator.storage.estimate();
  body.append(
    note(
      "Tallennus käytössä " +
        Math.round(space.usage / 1e6) +
        " / " +
        Math.round(space.quota / 1e6) +
        " Mt",
    ),
    note(
      navigator.serviceWorker.controller
        ? "Offline-välimuisti käytössä"
        : "Lataa sivu uudelleen tarkistaaksesi välimuistin.",
    ),
    field("Testaa liittämistä", input("", "Liitä teksti tähän")),
    btn("Vie testitiedosto", () =>
      saveBlob(new Blob(["Ostoslista-test"]), "test.txt"),
    ),
    btn("Lue testitiedosto", () =>
      choose(".txt", async (file) =>
        flash(
          (await file.text()) === "Ostoslista-test"
            ? "Tuonti onnistui"
            : "Tuntematon tiedosto",
        ),
      ),
    ),
    btn("Vertaa tallennustapoja", async () => {
      const status = note("5 000 testituotetta…");
      body.append(status);
      const rows = Array.from({ length: 5000 }, (_, i) => "Tuote " + i),
        t = performance.now();
      const db = await new Promise((ok, fail) => {
        const a = indexedDB.open("ostos-testi", 1);
        a.onupgradeneeded = () => a.result.createObjectStore("rows");
        a.onsuccess = () => ok(a.result);
        a.onerror = () => fail(a.error);
      });
      const tx = db.transaction("rows", "readwrite");
      rows.forEach((v, i) => tx.objectStore("rows").put(v, i));
      await new Promise((ok, fail) => {
        tx.oncomplete = ok;
        tx.onabort = fail;
      });
      db.close();
      indexedDB.deleteDatabase("ostos-testi");
      status.textContent =
        "IndexedDB " + Math.round(performance.now() - t) + " ms";
      if (!window.initSqlJs)
        await new Promise((ok, fail) => {
          const script = document.createElement("script");
          script.onload = ok;
          script.onerror = fail;
          script.src = "./sql-wasm.js";
          document.head.append(script);
        });
      const SQL = await window.initSqlJs(),
        start = performance.now(),
        sql = new SQL.Database();
      sql.run("CREATE TABLE rows (n TEXT); BEGIN");
      const stmt = sql.prepare("INSERT INTO rows VALUES(?)");
      for (const v of rows) stmt.run([v]);
      stmt.free();
      sql.run("COMMIT");
      sql.export();
      sql.close();
      status.textContent +=
        " · SQLite (muistissa ja vienti) " +
        Math.round(performance.now() - start) +
        " ms";
    }),
  );
}

export async function samplesView() {
  const db = await database();
  const samples = (await db.get("samples")) || [];
  const { body, foot, close } = modal("Omat käsialanäytteet");
  body.append(
    note(
      samples.length +
        " / 100 · rajatut korjaukset säilyvät tässä selaimessa. Tunnistin käyttää muistettuja kirjoitusasuja. Kuvat eivät kouluta mallia automaattisesti.",
    ),
  );
  for (const sample of samples.slice().reverse()) {
    const img = el("img", "scan-preview");
    img.src = sample.preview;
    img.alt = sample.term;
    body.append(div("box", img, note(sample.term + " × " + sample.count)));
  }
  if (samples.length)
    foot.append(
      btn(
        "Poista kaikki näytteet",
        async () => {
          if (confirm("Poistetaanko kaikki paikalliset rivikuvat pysyvästi?")) {
            await db.put({ samples: [] });
            close();
          }
        },
        "danger",
      ),
    );
}
