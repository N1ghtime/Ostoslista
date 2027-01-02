import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { server } from "./server.mjs";
import { exportPersonal } from "../companion/personal.mjs";
import { archive } from "./zip-fixture.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const srv = server({
  reader: async () => ({
    name: "Testiateria",
    yieldText: "6",
    minutes: 45,
    text: "400 g makaroneja\n2 kpl ei-osumaa",
  }),
}).listen(4176, "127.0.0.1");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(4500);
  const press = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first().click();
  const setting = async (name) => {
    const section = page.locator("details.setting").filter({
      has: page.locator("summary").getByText(name, { exact: true }),
    });
    if (!(await section.evaluate((e) => e.open)))
      await section.locator(":scope > summary").click();
  };
  const modal = () => page.locator("dialog[open]").last();
  const remember = page
    .locator("dialog.verification[open]")
    .filter({ hasText: "Muistetaanko valinta" });
  await page.addLocatorHandler(remember, () => press("Peruuta", remember));
  const shot = (name) => page.screenshot({ path: "build/" + name + ".png" });
  try {
    await page.goto("http://127.0.0.1:4176/");
    await page.waitForSelector("h1");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    async function checkMenu() {
      await press("Listan toiminnot");
      assert.doesNotMatch(await modal().innerText(), /false|undefined|null/);
      await press("Sulje", modal());
    }
    await page.waitForSelector('html[data-layout="simple"]');
    await checkMenu();
    assert.match(
      await page.locator("main h1").innerText(),
      /^Lista - \d{1,2}\/\d\d$/,
    );
    await press("Aloitusopas");
    await modal().getByText("1. Valitse tuotteet").waitFor();
    await press("Valmis", modal());
    await page
      .getByText("Aloitusopas", { exact: true })
      .first()
      .waitFor({ state: "detached" });
    await page.reload();
    await page.waitForSelector("h1");
    assert.equal(await page.getByText("Aloitusopas").count(), 0);
    await press("Asetukset");
    await setting("Ulkoasu");
    await page.getByLabel("Käyttöliittymä").selectOption("advanced");
    await press("Ostoslista");
    await checkMenu();
    await press("Ohjeet");
    await modal().getByPlaceholder("Hae ohjeista").fill("ZIP");
    await modal().locator(".example").first().waitFor();
    await shot("guide");
    await page.goBack();
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    await press("Kamera tai kuva");
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, 640, 360);
      navigator.mediaDevices.getUserMedia = async () => {
        window.testStream = canvas.captureStream(12);
        setTimeout(() => ctx.fillRect(0, 0, 10, 10), 80);
        return window.testStream;
      };
    });
    await press("Kuvaa rajaimella", modal());
    await press("Kuvaa sivu", modal());
    await modal().locator(".crop-wrap").waitFor();
    assert.equal(
      await page.evaluate(() => window.testStream.getTracks()[0].readyState),
      "ended",
    );
    await press("Poista sivu", modal());
    const fileChooser = page.waitForEvent("filechooser");
    await press("Valitse kuva tai kuvakaappaus", modal());
    const mock = {
      name: "sample.png",
      mimeType: "image/png",
      buffer: await page.screenshot(),
    };
    await (await fileChooser).setFiles([mock, mock]);
    await press("Sivu 2", modal());
    await press("Käännä 90°", modal());
    await press("Rajaa automaattisesti", modal());
    await modal().getByLabel("Vasen yläkulma").press("ArrowRight");
    await modal().getByText("Esikatsele rajausta").click();
    await modal().locator("details canvas").waitFor();
    await press("Poista sivu", modal());
    await modal().getByText("Tunnista · 1 sivu").waitFor();
    await press("Sulje", modal());
    await press("Vahvista", modal());
    await press("Ateriat");
    await press("Uusi ryhmä");
    await modal().getByPlaceholder("Ryhmän nimi").fill("Kesken");
    await press("Jatka myöhemmin", modal());
    await press("Asetukset");
    await shot("settings");
    await setting("Ulkoasu");
    await page.getByLabel("Tekstin koko").selectOption("xl");
    await page.waitForSelector("html[data-size=xl]");
    await press("Ostoslista");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await press("Asetukset");
    await setting("Ulkoasu");
    await page.getByLabel("Tekstin koko").selectOption("normal");
    await page.waitForSelector("html[data-size=normal]");
    await press("Jatka · Muokkaa ryhmää");
    assert.equal(
      await modal().getByPlaceholder("Ryhmän nimi").inputValue(),
      "Kesken",
    );
    await modal().press("Escape");
    await press("Peruuta", modal());
    assert.ok(await modal().isVisible());
    await press("Sulje", modal());
    await press("Vahvista", modal());
    await press("Ateriat");
    await press("Tuo resepti linkistä");
    await press("Perusainekset");
    await modal().getByLabel("Suola", { exact: true }).check();
    await press("Tallenna perusainekset");
    await page
      .getByPlaceholder("https://…")
      .fill("https://www.valio.fi/reseptit/testi/");
    await press("Tuo resepti");

    await page.getByText("Resepti luettu", { exact: false }).waitFor();
    const outgoing = page.waitForEvent("download");
    await press("Vie aineslista tiedostoon");
    const recipe = await outgoing;
    await press("Sulje", modal());
    await press("Vahvista", modal());
    await press("Tuo resepti linkistä");
    const incoming = page.waitForEvent("filechooser");
    await press("Tuo tiedosto");
    await (
      await incoming
    ).setFiles({
      name: "Test.resepti",
      mimeType: "application/octet-stream",
      buffer: await (
        await import("node:fs/promises")
      ).readFile(await recipe.path()),
    });
    await page.getByText("Resepti luettu", { exact: false }).waitFor();
    await press("Tarkista ainekset");
    await modal().getByPlaceholder("Esim. Arkiruoka").fill("Arki");
    assert.equal(
      await modal().getByPlaceholder("Valmistusaika minuutteina").inputValue(),
      "45",
    );
    await shot("recipe");
    await modal().getByText("Ei osumaa", { exact: false }).first().click();
    await modal().getByPlaceholder("Hae tuotteita").fill("banaani");
    await modal().getByText("Banaani", { exact: true }).first().click();
    await press("Tallenna ja lisää");
    await page
      .locator("main .row")
      .getByText("Testiateria", { exact: true })
      .click();
    await modal().getByText("Banaani", { exact: true }).first().click();
    await modal().getByPlaceholder("Hae tuotteita").fill("kurkku");
    await modal()
      .getByText("Kotimaista kurkku", { exact: true })
      .first()
      .click();
    await press("Tallenna listalle");
    await press("Ateriat");
    await press("Merkitse ateriasuosikiksi");
    await press("Valmistin tänään");
    await press("Mitä tänään syötäisiin?");
    await page
      .getByPlaceholder("Hae ateriaa tai aineksia")
      .fill("makaroni, arki");
    await page.getByRole("button", { name: "Valmistettu tänään" }).waitFor();
    await page.getByText("Testiateria", { exact: true }).first().click();
    await modal().getByText("Banaani", { exact: true }).first().waitFor();
    await press("Sulje", modal());
    await press("Ostoslista");
    await press("Tarkista ostokset");
    const href = await modal()
      .getByText("Avaa S-kaupassa")
      .getAttribute("href");
    assert.match(href, /^https:\/\/www.s-kaupat.fi\/ostoskoriin\//);
    assert.equal(await modal().getByRole("checkbox").count(), 0);
    await press("Sulje", modal());
    await press("Lisää tuotteita");
    const search = modal().getByRole("searchbox");
    const typing = () => search.evaluate((e) => document.activeElement === e);
    assert.equal(await typing(), false);
    await modal().getByText("Osastot ja suodattimet").click();
    await modal()
      .getByLabel("Tuoteosasto")
      .selectOption("Hedelmät ja vihannekset");
    const hits = modal().locator(".results .tile");
    assert.ok((await hits.count()) > 1);
    const star = modal()
      .locator(".results .row")
      .filter({ hasText: "Chiquita" })
      .getByRole("button", { name: /Suosikki/ });
    await star.click();
    await modal()
      .locator(".results .row")
      .filter({ hasText: "Chiquita" })
      .locator('button[aria-pressed="true"]')
      .waitFor();
    await star.click();
    await modal()
      .locator(".results .row")
      .filter({ hasText: "Chiquita" })
      .locator('button[aria-pressed="false"]')
      .waitFor();
    assert.equal(await hits.filter({ hasText: "Kevytmaito" }).count(), 0);
    await search.fill("maito");
    assert.equal(await hits.count(), 0);
    await modal().locator(".tags button").first().click();
    await hits.filter({ hasText: "Kevytmaito" }).first().waitFor();
    await search.fill("maito");
    assert.equal(await search.getAttribute("type"), "text");
    await press("Tyhjennä haku", modal());
    assert.equal(await search.inputValue(), "");
    await search.tap();
    await page.setViewportSize({ width: 390, height: 390 });
    await page.locator("dialog.picker.short-view").waitFor();
    assert.ok((await search.boundingBox()).y < 24);
    assert.ok((await modal().locator(".results").boundingBox()).height > 200);
    const results = modal().locator(".results");
    await results.hover();
    await page.mouse.wheel(0, 320);
    await page.waitForFunction(
      () => document.querySelector(".results").scrollTop > 100,
    );
    assert.ok(await search.evaluate((e) => e === document.activeElement));
    const rowHeight = await results
      .locator(".row")
      .evaluateAll(
        (rows) =>
          rows.map((e) => e.offsetHeight).sort((a, b) => a - b)[
            Math.floor(rows.length / 2)
          ],
      );
    assert.ok(rowHeight >= 44 && rowHeight < 60);
    console.log("Compact result height", rowHeight);
    await shot("keyboard");
    await search.fill("maito");
    assert.equal(await results.evaluate((e) => e.scrollTop), 0);
    await modal().getByText("Kevytmaito", { exact: true }).first().click();
    assert.equal(await typing(), false);
    const counter = results.locator(".step");
    assert.ok(
      await counter
        .locator("input")
        .evaluate((e) => e.readOnly && e.inputMode === "none"),
    );
    await press("+", counter);
    assert.equal(await counter.locator("input").inputValue(), "2");
    await press("−", counter);
    await press("Peru", modal());
    assert.equal(await typing(), false);
    await modal().getByText("Kevytmaito", { exact: true }).first().tap();
    await press("Lisää", modal());
    await results.locator(".in-list").first().waitFor();
    assert.equal(await typing(), false);
    await results.locator(".in-list .tile").first().click();
    await press("Päivitä", modal());
    await press("Valmis", modal());
    await page.setViewportSize({ width: 390, height: 844 });
    await press("Tarkista ostokset");
    await modal()
      .locator(".checkout-department")
      .filter({ hasText: "Maito, munat ja rasvat" })
      .waitFor();
    const milkRow = modal()
      .locator(".between")
      .filter({ hasText: "Kevytmaito" });
    await press("Muokkaa", milkRow);
    await press("+", modal());
    await press("Tallenna", modal());
    await milkRow.getByText("2 kpl").waitFor();
    await press("Muokkaa", milkRow);
    await press("Vaihda tuote", modal());
    await modal().getByRole("searchbox").fill("banaani");
    await modal().getByText("Banaani", { exact: true }).first().click();
    await press("Tallenna", modal());
    const banana = modal().locator(".between").filter({ hasText: "Banaani" });
    await banana.getByText("2 kpl").waitFor();
    await press("Muokkaa", banana);
    await press("Poista", modal());
    await modal().getByText("Avaa S-kaupassa").waitFor();
    assert.equal(await banana.count(), 0);
    await press("Sulje", modal());
    await press("Lisää tuotteita");
    await modal().getByRole("searchbox").fill("maito");
    await modal().getByText("Kevytmaito", { exact: true }).first().click();
    await press("Lisää", modal());
    await press("Valmis", modal());
    await page.context().setOffline(true);
    await page.reload();
    await page.getByText("Kevytmaito", { exact: true }).waitFor();
    await page.locator(".offline").waitFor();
    await page.getByText("Testiateria", { exact: true }).first().waitFor();
    await shot("list");
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.context().setOffline(false);
    await press("Asetukset");
    await setting("Tietoja sovelluksesta");
    await page.getByText("Ostoslista 34.0", { exact: true }).waitFor();
    await page.getByText(/Offline-käyttö: valmis/).waitFor();
    await setting("Suosikit ja tuotevalinnat");
    const dictionary = page.waitForEvent("filechooser");
    await press("Tuo sanakirja");
    await (
      await dictionary
    ).setFiles({
      name: "dictionary.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          format: "ostoslista-dictionary-v1",
          matches: [
            {
              term: "koetuote",
              sokId: "110880850",
              piecesPerPack: 6,
              corrections: ["koelvote"],
            },
          ],
        }),
      ),
    });
    await press("Lisää valinnat", modal());
    await page
      .getByText(/6 kpl\/pakkaus/)
      .first()
      .waitFor();
    await page.reload();
    await press("Asetukset");
    await setting("Suosikit ja tuotevalinnat");
    await page
      .getByText(/6 kpl\/pakkaus/)
      .first()
      .waitFor();
    await setting("Lisäasetukset");
    await press("Testaa selain");
    await press("Vertaa tallennustapoja");
    console.log(await page.getByText(/SQLite.*ms/).innerText());
    await press("Sulje", modal());
    await page.setViewportSize({ width: 1280, height: 840 });
    await press("Ostoslista");
    await shot("desktop");
    await page.setViewportSize({ width: 390, height: 844 });
    await press("Ateriat");
    await shot("meals");
    await press("Ruudukkonäkymä");
    await shot("grid");
    await page.getByText("Tiedot ja annokset").first().click();
    await press("Tee kopio");
    assert.match(
      await modal().getByPlaceholder("Ryhmän nimi").inputValue(),
      /kopio/,
    );
    await press("Sulje", modal());
    await press("Vahvista", modal());
    await press("Listanäkymä");
    await press("Viikko");
    await press("Ateria");
    await press("Valitse", modal());
    await page.getByText("1 ateriaa", { exact: false }).first().waitFor();
    await press("Päivätavoitteet");
    await modal().getByPlaceholder("Proteiini (g)").fill("70");
    await press("Tallenna tavoitteet");
    await page.getByText("Päivän ravintoarvot").click();
    await page.getByText(/70 g/).first().waitFor();
    await shot("week");
    await page.locator(".week-days .tile").first().click();
    await modal().getByLabel("Ruokailu").selectOption("lunch");
    await press("Kopioi", modal());
    await page
      .getByText(/Lounas · /)
      .first()
      .waitFor();
    await press("Kumoa");
    await press("Seuraava");
    await press("Kopioi aiempi viikko");
    await modal().locator(".stack button").first().click();
    await page.locator(".week-days .tile").first().waitFor();
    await press("Kumoa");
    await press("Edellinen");
    await press("Luo viikon ostoslista");
    await press("Luo uusi lista", modal());
    await page.getByRole("heading", { name: /^Viikko / }).waitFor();
    await press("Kauppatila");
    await modal().locator(".tile").first().click();
    await modal()
      .getByText(/^1 \/ .* kerätty$/)
      .waitFor();
    await press("Kumoa", modal());
    await modal()
      .getByText(/^0 \/ .* kerätty$/)
      .waitFor();
    await modal().locator(".tile").first().click();
    await press("Kirjaa ostos", modal());
    await modal().getByPlaceholder("Kuitin summa (€)").fill("5,50");
    await press("Tallenna ostos");
    await press("Hinnat ja kulut");
    await modal()
      .getByText(/Viikko 5,50/)
      .waitFor();
    await press("Sulje", modal());
    await press("Optimoi pakkaukset");
    await modal().getByLabel("Valintaperuste").selectOption("few");
    await press("Käytä valintaa", modal());
    await page
      .locator("main .row")
      .getByText("Makaroni", { exact: true })
      .first()
      .waitFor();
    await press("Lisää tuotteita");
    await modal().getByRole("searchbox").fill("banaani");
    await press("Suosikki · Banaani", modal());
    await press("Valmis", modal());
    await page.locator(".chip").first().click();
    await page
      .locator("main .row")
      .getByText("Banaani", { exact: true })
      .waitFor();
    await press("Poista Banaani");
    await press("Kumoa");
    await press("Jaa lista");
    const sharedFile = page.waitForEvent("download");
    await press("Jaa tai lataa", modal());
    const content = await (
      await import("node:fs/promises")
    ).readFile(await (await sharedFile).path());
    assert.equal(JSON.parse(content).format, "ostoslista-one");
    const read = page.waitForEvent("filechooser");
    await press("Tuo lista", modal());
    await (
      await read
    ).setFiles({
      name: "Test.ostoslist",
      mimeType: "application/octet-stream",
      buffer: content,
    });
    await press("Vahvista", modal());
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    await press("Asetukset");
    await setting("Ulkoasu");
    await page.getByLabel("Ulkoasu").selectOption("dark");
    await page.waitForSelector('html[data-theme="dark"]');
    await setting("Kauppa ja tuoteluettelo");
    await press("Huolla luetteloa");
    await modal().getByRole("searchbox").fill("Banaani");
    await modal().getByText("Banaani", { exact: true }).first().click();
    await modal().getByPlaceholder("Myymälä").fill("Test");
    await modal().getByPlaceholder("Hinta €").fill("1.45");
    await press("Tallenna", modal());
    await page
      .locator("dialog[aria-label='Muokkaa tuotetta']")
      .waitFor({ state: "hidden" });
    await press("Sulje", modal());
    await press("Ostoslista");
    await shot("dark");
    await page.reload();
    await page.waitForSelector('html[data-theme="dark"]');
    await page
      .locator("main .row")
      .getByText("Banaani", { exact: true })
      .waitFor();
    const personalFile = await exportPersonal(
      {
        products: [
          {
            name: "Testituote",
            pack: "1 l",
            sokId: "999999991",
            ean: "12345678",
          },
        ],
      },
      [
        { name: "Testinimike", ean: "12345678", frequency: 6 },
        { name: "Mallinimike", ean: "11223344", frequency: 2 },
      ],
      "Testinouto",
    );
    await press("Asetukset");
    await setting("Kauppa ja tuoteluettelo");
    const upload = page.waitForEvent("filechooser");
    await press("Tuo luettelo");
    await (
      await upload
    ).setFiles({
      name: "sample.json",
      mimeType: "application/json",
      buffer: Buffer.from(personalFile),
    });
    await press("Yhdistä luetteloon", modal());
    await setting("Suosikit ja tuotevalinnat");
    await page.getByText("1 / 2 tuotetta yhdistetty luetteloon").waitFor();
    await press("Oma tuoteluettelo");
    await modal().getByLabel("Ryhmittele tuotteet").check();
    await modal().getByText("1 tuotetta · 6 ostoa").waitFor();
    await press("Sulje", modal());
    await press("Ostoslista");
    await press("Lisää tuotteita");
    await modal().getByRole("searchbox").fill("Mallinimike");
    await modal().getByText("Mallinimike", { exact: true }).click();
    await press("Valitse vastaava tuote", modal());
    await modal().getByRole("searchbox").fill("Testituote");
    await modal().getByText("Testituote", { exact: true }).click();
    await modal().getByText("Testituote", { exact: true }).waitFor();
    await press("Valmis", modal());
    await page.reload();
    await press("Asetukset");
    await setting("Suosikit ja tuotevalinnat");
    await page.getByText("2 / 2 tuotetta yhdistetty luetteloon").waitFor();
    assert.equal(
      await page.getByPlaceholder("Noutomyymälän nimi").inputValue(),
      "Testinouto",
    );
    await setting("Kauppa ja tuoteluettelo");
    // Exercise the same picker in offline mode with a bad last part, then
    // a valid ZIP. Only the single confirmed preview may reach IndexedDB.
    await page.context().setOffline(true);
    const part = await exportPersonal(
      {
        products: [
          {
            name: "ZIP-testi",
            pack: "1 kpl",
            sokId: "999999992",
            ean: "87654321",
          },
        ],
      },
      [],
    );
    async function openPackage(last) {
      const chooser = page.waitForEvent("filechooser");
      await press("Tuo luettelo");
      await (
        await chooser
      ).setFiles({
        name: "test.zip",
        mimeType: "application/zip",
        buffer: archive([
          ["Lisays-1-2.json", part],
          ["Lisays-2-2.json", last],
        ]),
      });
    }
    await openPackage("invalid");
    await modal().getByText("Nykyinen luettelo säilyi ennallaan.").waitFor();
    await press("Valmis", modal());
    await openPackage(personalFile);
    await modal().getByText("1 uutta tuotetta", { exact: true }).waitFor();
    await modal()
      .getByText(/Kaikki 2 osaa/)
      .waitFor();
    await press("Yhdistä luetteloon", modal());
    await page.locator("dialog[open]").first().waitFor({ state: "hidden" });
    await page.reload();
    await press("Lisää tuotteita");
    await modal().getByRole("searchbox").fill("87654321");
    await modal().getByText("ZIP-testi", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(async () => {
        const { database } = await import("./data.mjs");
        const db = await database();
        try {
          await db.put({ testRollback: 1, nonCloneable: () => {} });
          return false;
        } catch {
          return (await db.get("testRollback")) === undefined;
        }
      }),
      true,
    );
    await press("Sulje", modal());
    const rowCount = await page.locator("main .row").count();
    assert.ok(rowCount > 0);
    await press("Tarkista ostokset");
    await press("Ostokset tehty", modal());
    await modal()
      .getByText(/Ostohistoria ei muutu/)
      .waitFor();
    await modal().getByPlaceholder("Arkistonimi").fill("Testiostos");
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (key === "state") {
          IDBObjectStore.prototype.put = put;
          throw new DOMException("Test", "QuotaExceededError");
        }
        return put.call(this, value, key);
      };
    });
    await press("Vahvista ostokset", modal());
    await modal()
      .getByText(/Tallennus epäonnistui/)
      .waitFor();
    assert.equal(await page.locator("main .row").count(), rowCount);
    await press("Vahvista ostokset", modal());
    await page.locator(".empty").waitFor();
    await page.reload();
    await press("Arkistoidut listat");
    await modal().getByText("Testiostos", { exact: true }).click();
    await shot("archive");
    const archiveRows = modal().locator(".archive-row");
    await press("Valitse kaikki", modal());
    await press("Poista valinnat", modal());
    assert.ok(
      await modal().getByRole("button", { name: "Käytä pohjana" }).isDisabled(),
    );
    await archiveRows.first().getByRole("checkbox").check();
    await press("+", archiveRows.first());
    await press("Sulje", modal());
    await modal().getByText("Testiostos", { exact: true }).click();
    assert.equal(
      await archiveRows.first().locator("input[type=number]").inputValue(),
      "1",
    );
    await press("Käytä pohjana", modal());
    await page.locator("main .row").first().waitFor();
    assert.equal(await page.locator("main .row").count(), rowCount);
    await press("Asetukset");
    await setting("Ulkoasu");
    await page.getByLabel("Käyttöliittymä").selectOption("simple");
    await page.waitForSelector('html[data-layout="simple"]');
    await page.getByLabel("Ulkoasu").selectOption("white");
    await page.waitForSelector('html[data-theme="white"]');
    await page.reload();
    await page.waitForSelector(
      'html[data-theme="white"][data-layout="simple"]',
    );
    assert.deepEqual(
      await page
        .locator("html")
        .evaluate((e) => [
          getComputedStyle(e).color,
          getComputedStyle(e).backgroundColor,
        ]),
      ["rgb(0, 0, 0)", "rgb(255, 255, 255)"],
    );
    assert.equal(await page.locator("main .row").count(), rowCount);
    assert.equal(
      await page.getByText("Omat ryhmät", { exact: true }).count(),
      0,
    );
    await page.setViewportSize({ width: 360, height: 740 });
    await shot("simple");
    const fields = page.locator("main .shop-searches .search");
    assert.equal(await fields.count(), 2);
    assert.equal(
      (await fields.first().boundingBox()).y,
      (await fields.last().boundingBox()).y,
    );
    assert.ok(
      await page
        .locator(".checkout")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await checkMenu();
    await page.getByPlaceholder("Hae aterioita", { exact: true }).tap();
    await modal().getByRole("searchbox").fill("Testiateria");
    await shot("meal-search");
    await press("Lisää ateria · Testiateria", modal());
    await page.locator("main .row").nth(rowCount).waitFor();
    // Simulate an overlay keyboard without resizing the layout viewport.
    await page.evaluate(() => {
      Object.defineProperty(navigator, "virtualKeyboard", {
        configurable: true,
        value: Object.assign(new EventTarget(), {
          boundingRect: new DOMRect(),
        }),
      });
    });
    await page.getByPlaceholder("Hae tuotteita").tap();
    assert.ok(await typing());
    await page.evaluate(() => {
      const k = navigator.virtualKeyboard;
      k.boundingRect = new DOMRect(0, 365, 360, 375);
      k.dispatchEvent(new Event("geometrychange"));
    });
    await search.fill("maito");
    const visibleResults = await modal().locator(".results").boundingBox();
    assert.ok(
      visibleResults.height > 180 &&
        visibleResults.y + visibleResults.height <= 365,
    );
    assert.ok((await search.boundingBox()).y < 24);
    await shot("overlay");
    await page.evaluate(() => {
      const k = navigator.virtualKeyboard;
      k.boundingRect = new DOMRect();
      k.dispatchEvent(new Event("geometrychange"));
      delete navigator.virtualKeyboard;
    });
    await press("Valmis", modal());
    assert.ok(
      await page.evaluate(() => document.activeElement.tagName !== "INPUT"),
    );
    await press("Viikko");
    await page.getByText("Hinnat ja ravintotiedot", { exact: true }).click();
    await page.getByRole("button", { name: "Päivätavoitteet" }).waitFor();
    await press("Asetukset");
    await setting("Ulkoasu");
    await page.getByLabel("Käyttöliittymä").selectOption("advanced");
    await page.waitForSelector(
      'html[data-layout="advanced"][data-theme="white"]',
    );
    await press("Ostoslista");
    await page.getByText("Omat ryhmät", { exact: true }).waitFor();
    // Use a fresh list and intercept every retailer request in this offline context.
    const stored = () =>
      page.evaluate(async () => {
        const { database } = await import("./data.mjs");
        return (await database()).get("state");
      });
    const before = await stored();
    await press("Lisää aterioita");
    await modal().getByRole("searchbox").fill("Testiateria");
    await modal()
      .getByRole("button", { name: "Lisää ateria · Testiateria" })
      .waitFor();
    await press("Sulje", modal());
    await press("Listan toiminnot");
    await press("Hallitse listoja", modal());
    await press("Uusi lista", modal());
    const newTitle = modal().getByPlaceholder("Uuden listan nimi");
    assert.match(await newTitle.inputValue(), /^Lista - \d+\/\d\d/);
    await newTitle.fill("Testiostos");
    await modal()
      .getByText(/Arkistossa on jo samanniminen/)
      .waitFor();
    await press("Luo lista", modal());
    await page
      .getByRole("heading", { name: "Testiostos", exact: true })
      .waitFor();
    await press("Lisää tuotteita");
    await search.fill("maito");
    await modal().getByText("Kevytmaito", { exact: true }).first().tap();
    await press("+", modal());
    await press("Lisää", modal());
    await press("Valmis", modal());
    await page
      .context()
      .route("https://www.s-kaupat.fi/**", (route) =>
        route.fulfill({ body: "Test basket" }),
      );
    async function handoff() {
      await press("Tarkista ostokset");
      const popup = page.waitForEvent("popup");
      await modal().getByText("Avaa S-kaupassa", { exact: true }).click();
      await (await popup).close();
      await page.waitForFunction(async () => {
        const { database } = await import("./data.mjs");
        const state = await (await database()).get("state");
        return !!state.lists[state.current].checkout;
      });
    }
    await handoff();
    await shot("completion");
    await press("Ostokset tehty", modal());
    await modal()
      .getByText(/sekä arkistoon että ostohistoriaan/)
      .waitFor();
    const purchased = page.locator(".purchase-line");
    await press("+", purchased);
    assert.equal(await purchased.locator("input").inputValue(), "3");
    await press("Poista", purchased);
    assert.ok(
      await modal()
        .getByRole("button", { name: "Vahvista ostokset" })
        .isDisabled(),
    );
    await press("Kumoa", purchased);
    await press("Peruuta", modal());
    const cancelled = await stored();
    assert.equal(cancelled.lists[cancelled.current].checkout[0].count, 2);
    assert.deepEqual(cancelled.history, before.history);
    await page.reload();
    await press("Listan toiminnot");
    await press("Ostokset tehty", modal());
    assert.equal(await purchased.locator("input").inputValue(), "2");
    await press("Vaihda", purchased);
    await search.fill("banaani");
    await modal().getByText("Banaani", { exact: true }).first().tap();
    await purchased.getByText("Banaani", { exact: true }).waitFor();
    assert.equal(await purchased.locator("input").inputValue(), "2");
    await press("+", purchased);
    await press("Lisää tuote", modal());
    await search.fill("maito");
    await modal().getByText("Kevytmaito", { exact: true }).first().tap();
    await press("Lisää", modal());
    await search.fill("banaani");
    await modal().getByText("Banaani", { exact: true }).first().tap();
    await press("Lisää", modal());
    await press("Valmis", modal());
    assert.equal(await purchased.count(), 2);
    assert.equal(
      await purchased
        .filter({ hasText: "Banaani" })
        .locator("input")
        .inputValue(),
      "4",
    );
    assert.ok(await modal().evaluate((e) => e.scrollWidth <= e.clientWidth));
    await shot("confirm-order");
    await press("Poista", purchased.filter({ hasText: "Kevytmaito" }));
    assert.deepEqual((await stored()).history, before.history);
    await modal()
      .getByText(/Arkistossa on jo samanniminen/)
      .waitFor();
    await press("Vahvista ostokset", modal());
    await page.locator("main .empty").waitFor();
    const recorded = await stored();
    assert.equal(recorded.archives.length, before.archives.length + 1);
    const purchases = recorded.history
      .flatMap((r) => r.events || [])
      .filter((e) => e.orderId === recorded.archives[0].id);
    assert.equal(purchases.length, 1);
    assert.equal(purchases[0].quantity, 4);
    assert.equal(
      recorded.history.find((r) =>
        r.events?.some((e) => e.orderId === recorded.archives[0].id),
      ).name,
      "Banaani",
    );
    assert.deepEqual(recorded.archives[0].lines, [
      { name: "Banaani", count: 4 },
    ]);
    await press("Arkistoidut listat");
    await modal().locator(".tile").first().click();
    await modal().getByText("Banaani", { exact: true }).first().waitFor();
    assert.equal(
      await modal().locator(".archive-row .step input").inputValue(),
      "4",
    );
    await press("Käytä pohjana", modal());
    await page.locator("main .row").filter({ hasText: "Banaani" }).waitFor();
    assert.equal(await page.locator("main .row .step input").inputValue(), "4");
    assert.equal(await page.locator("main .row").count(), 1);
    await handoff();
    await press("Poista lista", modal());
    await press("Peruuta", modal());
    assert.ok((await stored()).lists[0].checkout);
    await press("Poista lista", modal());
    await press("Poista lista", modal());
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    const discarded = await stored();
    assert.equal(discarded.lists.length, before.lists.length);
    assert.deepEqual(discarded.archives, recorded.archives);
    assert.deepEqual(discarded.history, recorded.history);
    await checkMenu();
    await press("Tyhjennä lista");
    await shot("clear");
    assert.ok(
      await modal().evaluate((e) => e.clientHeight < innerHeight * 0.8),
    );
    await press("Peruuta", modal());
    assert.deepEqual((await stored()).lists, discarded.lists);
    await press("Tyhjennä lista");
    await press("Tyhjennä lista", modal());
    await page.locator("main .empty").waitFor();
    const cleared = await stored();
    assert.equal(cleared.lists.length, discarded.lists.length);
    assert.deepEqual(cleared.history, recorded.history);
    assert.deepEqual(cleared.archives, recorded.archives);
    await press("Arkistoidut listat");
    await modal().locator(".tile").nth(1).click();
    await press("Valitse kaikki", modal());
    await press("Poista valinnat", modal());
    await archiveRows.first().getByRole("checkbox").check();
    await press("+", archiveRows.first());
    await press("Käytä pohjana", modal());
    await page.locator("main .row").waitFor();
    assert.equal(await page.locator("main .row .step input").inputValue(), "2");
    assert.deepEqual((await stored()).archives, recorded.archives);
    assert.deepEqual(errors, []);
    console.log("Browser smoke OK");
  } catch (e) {
    console.error(
      errors,
      await page
        .locator("body")
        .innerText()
        .then((s) => s.slice(-600)),
    );
    throw e;
  }
} finally {
  await browser.close();
  srv.close();
}
