import { ask } from "./ui.mjs";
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
import { productRow, suggest, lower, totals } from "./shop.mjs";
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
function snippet(bitmap, b) {
  const c = el("canvas", "snippet");
  c.width = Math.min(384, b.w);
  c.height = Math.max(1, Math.round((b.h * c.width) / b.w));
  c.getContext("2d").drawImage(
    bitmap,
    b.x,
    b.y,
    b.w,
    b.h,
    0,
    0,
    c.width,
    c.height,
  );
  return c;
}
async function scanPage(file, d, report) {
  const worker = new Worker("./ocr.mjs", { type: "module" });
  let cancel;
  try {
    return await new Promise((resolve, reject) => {
      cancel = () => reject(Error("Keskeytetty"));
      d.addEventListener("close", cancel, { once: true });
      worker.onerror = () =>
        reject(
          Error(
            "Tunnistus ei käynnistynyt. Valmistele tunnistus asetuksissa ja yritä uudelleen.",
          ),
        );
      worker.onmessage = ({ data }) => {
        if (data.progress != null) return report(data.progress / data.total);
        if (data.error)
          reject(
            Error(
              "Kuvaa ei voitu lukea. Tarkista rajaus ja valmistele tunnistus asetuksissa.",
            ),
          );
        else resolve(data.out);
      };
      worker.postMessage(file);
    });
  } finally {
    worker.terminate();
    d.removeEventListener("close", cancel);
  }
}
export async function recognize(jobs, s, index, map, done, pick) {
  const { body, foot, close, d } = modal("Tarkista tunnistus");
  const p = note("Luetaan kuvaa…"),
    bar = el("progress"),
    started = performance.now();
  bar.max = 1;
  p.setAttribute("role", "status");
  body.append(p, bar);
  const data = { out: [] },
    originals = el("details", "", el("summary", "", "Näytä alkuperäinen kuva"));
  d.guard = async () => await ask("Keskeytetäänkö tunnistus?");
  try {
    for (const [i, job] of jobs.entries()) {
      const file = await job();
      if (!d.open) return;
      function report(part) {
        const fraction = (i + part) / jobs.length;
        bar.value = fraction;
        const left = Math.round(
          (((performance.now() - started) / 1000) * (1 - fraction)) / fraction,
        );
        p.textContent =
          "Sivu " +
          (i + 1) +
          " / " +
          jobs.length +
          " · " +
          Math.floor(fraction * 100) +
          " %" +
          (fraction > 0.04 && left > 0
            ? " · noin " + left + " s jäljellä"
            : "");
      }
      report(0);
      const rows = await scanPage(file, d, report);
      if (!d.open) return;
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 900 / bitmap.width, 1200 / bitmap.height);
        const preview = el("canvas", "scan-preview");
        preview.width = bitmap.width * scale;
        preview.height = bitmap.height * scale;
        preview
          .getContext("2d")
          .drawImage(bitmap, 0, 0, preview.width, preview.height);
        originals.append(preview);
        for (const row of rows)
          data.out.push({
            ...row,
            page: i + 1,
            snippet: row.box && snippet(bitmap, row.box),
          });
      } finally {
        bitmap.close();
      }
    }
    if (!data.out.length)
      throw Error(
        "Tekstiä ei löytynyt. Kokeile lähempää kuvaa hyvässä valossa.",
      );
  } catch (e) {
    if (d.open) {
      d.guard = null;
      bar.remove();
      p.textContent = e.message;
      foot.append(btn("Sulje", close), btn("Valmistele tunnistus", installOcr));
    }
    return;
  }
  if (!d.open) return;
  bar.remove();
  d.guard = async () => await ask("Hylätäänkö tunnistuksen tulokset?");
  const seen = new Set(
    totals(s.lists[s.current], map)
      .lines.map((x) => x.id)
      .filter(Boolean),
  );
  const review = div("stack tight"),
    ready = div("stack tight"),
    notes = div("stack tight");
  const group = (title, list) =>
    el(
      "details",
      "review-section",
      el("summary", "", title + " · " + list.childElementCount),
      list,
    );
  const counter = el("b");
  function recount() {
    counter.textContent =
      checks.filter((c) => c.toggle.checked).length + " valittu";
  }
  body.addEventListener("change", recount);
  let collect = false;
  const entries = [],
    checks = [],
    samples = [];
  const privacy = el(
    "details",
    "",
    el("summary", "", "Rivikuvien tallennus"),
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
      btn("Valitse kaikki", () => {
        checks.forEach(({ toggle, note }) => {
          if (!note) toggle.checked = true;
        });
        recount();
      }),
      btn("Poista valinnat", () => {
        checks.forEach(({ toggle }) => (toggle.checked = false));
        recount();
      }),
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
    let manual = false,
      matched,
      confident;
    const summary = el("summary", "scan-row");
    function refresh() {
      const detail = picked?.name || map.get(matched)?.name;
      const text = div("grow", el("b", "", name.value || r.raw));
      if (detail && detail !== name.value) text.append(el("small", "", detail));
      if (conversion.textContent)
        text.append(el("small", "", conversion.textContent));
      summary.replaceChildren(text, el("small", "badge", r.count + " kpl"));
      recount();
    }
    function setCount(id) {
      const packs = scanCount(originalCount, id, s);
      if (!manual) {
        r.count = packs;
        controls.replaceChildren(
          step(packs, (n) => {
            manual = true;
            r.count = n;
            conversion.textContent = "";
            refresh();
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
      matched = null;
      confident = false;
      const term = name.value.trim();
      if (!term) {
        setCount(null);
        hint.textContent = "";
        return;
      }
      if (s.templates.some((g) => !g.draft && lower(g.name) === lower(term))) {
        setCount(null);
        confident = true;
        hint.textContent = "Tallennettu ryhmä";
        return;
      }
      const row = { term };
      suggest(row, index, s.preferences, s.store, { shopping: true });
      matched = row.id;
      confident = row.confirmed;
      setCount(row.id);
      hint.textContent = row.id
        ? (row.confirmed ? "Valittu · " : "Tarkista ehdotus · ") +
          map.get(row.id).name
        : "Ei osumaa · säilyy tekstinä";
    }
    preview();
    const duplicate = !r.note && matched && seen.has(matched);
    if (duplicate || r.note) toggle.checked = false;
    if (!r.note && matched && toggle.checked) seen.add(matched);
    const parent = r.note
      ? notes
      : !r.selected || !confident || duplicate
        ? review
        : ready;
    refresh();
    name.oninput = () => {
      preview();
      picked = null;
      toggle.checked = true;
      refresh();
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
        samples.push({
          preview: r.snippet.toDataURL("image/jpeg", 0.78),
          term,
          count: r.count,
        });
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
    const panel = el(
      "details",
      "scan-panel",
      summary,
      div(
        "stack tight",
        r.snippet,
        jobs.length > 1 && note("Sivu " + r.page),
        duplicate &&
          note("Tuote on jo listalla tai toisella rivillä. Tarkista määrä."),
        box,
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
                  refresh();
                },
              }),
            "tint",
          ),
        checkBox("Muista kirjoitusasu", false, (v) => (learn = v)),
      ),
    );
    parent.append(panel);
  }
  const show = (panel) => {
    if (!panel) return;
    panel.open = true;
    panel.querySelector("summary").focus({ preventScroll: true });
    panel.scrollIntoView({ block: "start" });
  };
  for (const panel of review.children) {
    const next = panel.nextElementSibling;
    if (next)
      panel.append(
        btn(
          "Seuraava",
          () => {
            panel.open = false;
            show(next);
          },
          "tint",
        ),
      );
  }
  const selected = group("Tunnistetut", ready),
    extra = group("Ateriat ja muut merkinnät", notes);
  selected.hidden = !ready.childElementCount;
  extra.hidden = !notes.childElementCount;
  const count = review.childElementCount;
  p.textContent =
    ready.childElementCount +
    " tunnistettu · " +
    count +
    " tarkistettavaa · " +
    notes.childElementCount +
    " merkintää";
  const choices = body.lastElementChild;
  body.append(
    count
      ? split(
          btn(
            "Tarkista " + count,
            () => show(review.firstElementChild),
            "tint",
          ),
          btn("Näytä kaikki", () => {
            selected.open = extra.open = true;
          }),
        )
      : note("Tarkista määrät ennen lisäämistä."),
    review,
    selected,
    extra,
    originals,
    choices,
    privacy,
  );
  if (count) review.firstElementChild.open = true;
  recount();
  foot.append(
    counter,
    btn(
      "Lisää valitut",
      async () => {
        if (!checks.some((c) => c.toggle.checked))
          return flash("Valitse ensin vähintään yksi rivi.");
        const rows = entries.map((f) => f()).filter(Boolean);
        if (samples.length) {
          try {
            const db = await database(),
              old = (await db.get("samples")) || [];
            old.push(...samples);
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
          if (
            await ask("Poistetaanko kaikki paikalliset rivikuvat pysyvästi?")
          ) {
            await db.put({ samples: [] });
            close();
          }
        },
        "danger",
      ),
    );
}
