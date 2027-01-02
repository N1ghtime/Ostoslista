import { div, note, btn, actions, title, bold, modal, el } from "./ui.mjs";
const day = 86400000;
export function reminderDue(p, now = Date.now()) {
  return now >= (p.exported || p.started) + 14 * day && now >= (p.snooze || 0);
}
export function connectionLabel() {
  return navigator.onLine
    ? "Yhteys käytössä"
    : "Ei verkkoyhteyttä · muutokset tallentuvat laitteelle";
}
export async function setup(db, newUser, render, settings, exportData, scan) {
  const prefs = (await db.get("onboarding")) || {
    started: Date.now(),
    guide: newUser,
  };
  const save = async (change) => {
    const onboarding = { ...prefs, ...change };
    await db.put({ onboarding });
    Object.assign(prefs, change);
  };
  await save({});
  function guide() {
    const { body, foot, close } = modal("Aloitusopas");
    body.append(
      title("1. Valitse tuotteet"),
      note(
        "Aloita valmiilla tuotteilla tai tuo oma luettelo asetuksissa. Tarkista noutomyymälä ja hintojen lähde.",
      ),
      btn("Avaa asetukset", () => {
        close();
        settings();
      }),
      title("2. Kokoa ostoslista"),
      note(
        "Hae tuotteita ja tallennettuja aterioita listan yläreunasta tai lue käsinkirjoitettu lista kameralla. Tarkista määrät ja valitse puuttuvat tuotteet. Muista valinta tallentaa suosikkisi.",
      ),
      btn("Lue kuva", () => {
        close();
        scan();
      }),
      title("3. Tee ostokset"),
      note(
        "Kauppatilassa voit merkitä tuotteet kerätyiksi. Tarkista hinnat ja noutoaika S-kaupoissa ennen tilaamista.",
      ),
      title("4. Säilytä omat tiedot"),
      note(
        "Selaintietojen tyhjennys poistaa paikalliset tiedot. Vie varmuuskopio ja oma luettelo erikseen. Säilytä tiedostot yksityisesti.",
      ),
    );
    foot.append(
      btn(
        "Valmis",
        async () => {
          await save({ guide: false });
          close();
          render();
        },
        "primary",
      ),
    );
  }
  function banner() {
    if (reminderDue(prefs))
      return div(
        "box stack tight",
        bold("Muista varmuuskopio"),
        note("Säilytä tiedot myös selaimen ulkopuolella."),
        actions(
          btn("Vie varmuuskopio nyt", exportData, "primary"),
          btn(
            "Viikon päästä",
            async () => {
              await save({ snooze: Date.now() + 7 * day });
              render();
            },
            "plain",
          ),
        ),
      );
    if (prefs.guide)
      return div(
        "between",
        btn("Aloitusopas", guide, "tint"),
        btn(
          "Ohita opas",
          async () => {
            await save({ guide: false });
            render();
          },
          "plain",
        ),
      );
    return false;
  }
  function status() {
    const cache = note("Tarkistetaan paikalliset tiedostot…"),
      storage = note("");
    const inspect = async () => {
      try {
        const e = await navigator.storage.estimate();
        const mb = (n) =>
          (n / 1e6).toLocaleString("fi", { maximumFractionDigits: 1 }) + " Mt";
        storage.textContent =
          "Sivuston tilankäyttö noin " +
          mb(e.usage) +
          " / " +
          mb(e.quota) +
          " (selaimen arvio)";
      } catch {
        storage.textContent = "Tilankäytön arvio ei ole saatavilla.";
      }
      try {
        const keys = await caches.keys(),
          prefix = "ostoslista:" + new URL("./", document.baseURI).href;
        const active = keys.filter((k) => k.startsWith(prefix)).at(-1);
        if (!navigator.serviceWorker?.controller || !active) throw Error();
        const files = await (await caches.open(active)).keys();
        const names = new Set(
          files.map((r) => new URL(r.url).pathname.split("/").pop()),
        );
        const ready = [
          "ocr.mjs",
          "detect.onnx",
          "latin.onnx",
          "chars.txt",
          "words.txt",
          "ort.wasm.min.mjs",
          "ort-wasm-simd-threaded.wasm",
          "ort-wasm-simd-threaded.mjs",
        ].every((f) => names.has(f));
        cache.textContent =
          "Offline-käyttö: " +
          (names.has("app.mjs") ? "valmis" : "kesken") +
          " · Käsiala: " +
          (ready ? "valmis" : "valmistele tunnistus verkossa");
      } catch {
        cache.textContent = "Offline-käyttöä ei voitu varmistaa.";
      } finally {
        cache.dispatchEvent(new Event("readiness", { bubbles: true }));
      }
    };
    inspect();
    const log = el(
      "details",
      "",
      el("summary", "", "Päivityshistoria"),
      note("34 · Listapohjan valinnat, viikkonimet ja ateriahaku"),
      note("33 · Vahvistetut ostokset listapohjaksi"),
      note("32 · Ostettujen tuotteiden ja määrien muokkaus"),
      note("31 · Ostosten vahvistaminen ja listan poistaminen"),
      note("30 · Tuoteosastot, yksinkertainen näkymä ja valkoinen ulkoasu"),
      note("29 · Ostoslistojen arkistointi ja kopiointi"),
      note("28 · Perheen yhteiset listat ja laitteiden synkronointi"),
      note("23–27 · Ohjeet, osastot, kuvan rajaus ja viikkosuunnitelma"),
      note("22 · Käsinkirjoitetut määrät, tuoteryhmät ja oma sanakirja"),
      note("21 · Tuoteluettelon tuonti ZIP-paketista osa kerrallaan"),
      note("20 · Käsialan tunnistus, aloitusopas ja varmuuskopiomuistutus"),
      note("19 · Hintavertailu, kulut ja ravintotavoitteet"),
      note("18 · Kauppatila, vakio-ostokset ja yhteiset ateriat"),
      note("16–17 · Oma luettelo ja ostohistoria"),
    );
    return div(
      "panel stack tight",
      title("Ostoslista 34.0"),
      el("p", "muted network", connectionLabel()),
      cache,
      storage,
      note(
        prefs.exported
          ? "Viimeisin varmuuskopion vienti aloitettu " +
              new Date(prefs.exported).toLocaleDateString("fi")
          : "Varmuuskopiosta muistutetaan 14 päivän välein.",
      ),
      actions(
        btn("Aloitusopas", guide),
        btn("Tarkista tila", inspect, "plain"),
      ),
      log,
    );
  }
  return {
    exportedAt: () => prefs.exported,
    banner,
    status,
    exported: () => save({ exported: Date.now(), snooze: 0 }),
  };
}
