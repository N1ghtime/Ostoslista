import { fixture } from "./family-fixture.mjs";
import { exportPersonal } from "../companion/personal.mjs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
const root = "https://n1ghtime.github.io/Ostoslista/",
  server = fixture(),
  errors = [];
const click = (p, n) =>
  p.getByRole("button", { name: n, exact: true }).first().click();
async function device(width = 390) {
  const p = await browser.newPage({
    viewport: { width, height: 844 },
    hasTouch: true,
    serviceWorkers: "block",
  });
  p.setDefaultTimeout(18000);

  p.on("pageerror", (e) => {
    console.error(e.message);
    errors.push(e.message);
  });

  await p.route("**/*", async (route) => {
    const r = route.request(),
      url = r.url();
    if (url.startsWith(root)) {
      const file = url.slice(root.length).split("#")[0] || "index.html";
      assert.match(file, /^[-a-z0-9.]+$/i);
      return route.fulfill({
        path: resolve("build/site", file),
        ...(file.endsWith(".mjs") ? { contentType: "text/javascript" } : {}),
      });
    }
    if (url !== "https://ostoslista-koti.ostoslista-web.workers.dev/family")
      return route.abort();
    const headers = {
      "access-control-allow-origin": "https://n1ghtime.github.io",
      "access-control-allow-headers": "Authorization,Content-Type",
      "access-control-allow-methods": "POST",
    };
    if (r.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const { status, data } = server.post(r.headers(), r.postData());
    if (p.holdPoll && r.postDataJSON().action === "poll") {
      p.holdPoll.resolve();
      await p.releasePoll.promise;
    }
    return route.fulfill({ status, headers, json: data || {} });
  });
  return p;
}
async function add(p, name) {
  await click(p, "Lisää tuotteita");
  await p.locator("dialog .search input").fill(name);
  await p.locator(".results .tile").first().click();
  await click(p, "Lisää");
  await click(p, "Valmis");
}

const dashboard = (p) => p.locator("#family-status").click();
const ready = (p) => p.waitForSelector("#family-status[data-state=ready]");
const rows = (p, n) =>
  p.waitForFunction(
    (count) => document.querySelectorAll("main .row").length === count,
    n,
  );
const lists = async (p) => {
  await click(p, "Listan toiminnot");
  await click(p, "Hallitse listoja");
};
try {
  const a = await device(1250),
    b = await device(),
    c = await device(360);
  await a.goto(root);
  await add(a, "banaani");
  await click(a, "Asetukset");
  await a
    .locator("details.setting summary")
    .filter({ hasText: "Jakaminen" })
    .click();
  await click(a, "Perhe ja synkronointi");
  await click(a, "Luo uusi perhe");
  await a.getByPlaceholder("Laitteen nimi").fill("Tietokone");
  await click(a, "Aloita synkronointi");
  await click(a, "Vahvista");
  await ready(a);
  for (const [p, name] of [
    [b, "Puhelin A"],
    [c, "Puhelin B"],
  ]) {
    await click(a, "Kutsu perheenjäsen");
    await a.locator("canvas.family-qr").waitFor();
    const link = await a.getByPlaceholder("Perhekutsu").inputValue();
    await a
      .locator("dialog[open]")
      .last()
      .getByRole("button", { name: "Valmis", exact: true })
      .click();
    await p.goto(link);
    await p.getByPlaceholder("Laitteen nimi").fill(name);
    assert.equal(p.url(), root);
    await click(p, "Yhdistä laite");
    await click(p, "Vahvista");
    await click(p, "Valmis");
    await rows(p, 1);
    await ready(p);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await a.getByText("Puhelin B", { exact: true }).waitFor();
  await click(a, "Valmis");
  console.log("Three devices paired");
  for (const p of [b, c]) await p.context().setOffline(true);
  await add(b, "kurkku");
  await add(c, "tomaatti");
  for (const p of [b, c]) await p.context().setOffline(false);
  for (const p of [a, b, c]) await rows(p, 3);
  console.log("Offline edits merged");
  await click(b, "Kauppatila");
  await click(c, "Kauppatila");
  await b.locator(".tour .tile").first().click();
  await c
    .locator(".tour .tile[aria-pressed=true]")
    .getByText(/Puhelin A/)
    .waitFor();
  for (const p of [b, c]) await click(p, "Sulje");
  await c.reload();
  await rows(c, 3);
  await lists(b);
  await click(b, "Uusi lista");
  await click(b, "Luo lista");
  await lists(b);
  await b.getByPlaceholder("Listan nimi").fill("Synkkatesti");
  await click(b, "Nimeä uudelleen");
  await ready(b);
  await click(c, "Vaihda listaa · 2");
  await c
    .locator("dialog[open] .tile")
    .filter({ hasText: "Synkkatesti" })
    .click();
  await lists(c);
  await click(c, "Poista lista");
  await c.locator(".verification .danger").click();
  await rows(b, 3);
  console.log("Live collection and list creation/removal passed");
  for (const p of [b, c]) {
    await p.context().setOffline(true);
    await lists(p);
    await p
      .getByPlaceholder("Listan nimi")
      .fill(p === b ? "Yhteinen" : "Kopio");
    await click(p, "Nimeä uudelleen");
  }
  await b.context().setOffline(false);
  await a.getByText("Yhteinen", { exact: true }).first().waitFor();
  await c.context().setOffline(false);
  await c.getByText("Yhteinen", { exact: true }).first().waitFor();
  await dashboard(c);
  await c.getByText("Palautus ja yhteyden poisto", { exact: true }).click();
  await click(c, "Ennen ristiriitaa");
  await click(c, "Avaa palautus");
  await click(c, "Sulje");
  console.log("Conflict snapshot available");
  const data = await exportPersonal(
    {
      products: [
        {
          name: "Synkkatesti",
          pack: "1 l",
          sokId: "999999991",
          ean: "12345678",
        },
      ],
    },
    [{ name: "Yksityinen", ean: "12345678", frequency: 3 }],
    "Testinouto",
  );
  await click(a, "Asetukset");
  const section = a
    .locator("details.setting")
    .filter({ hasText: "Kauppa ja tuoteluettelo" })
    .first();
  if (!(await section.evaluate((e) => e.open)))
    await section.locator(":scope > summary").click();
  const upload = a.waitForEvent("filechooser");
  await click(a, "Tuo luettelo");
  await (
    await upload
  ).setFiles({
    name: "sample.json",
    mimeType: "application/json",
    buffer: Buffer.from(data),
  });
  await click(a, "Yhdistä luetteloon");
  for (let n = 0; n < 100; n++) {
    if (
      await b.evaluate(async () => {
        const db = await (await import("./data.mjs")).database();
        return (await db.get("catalogue"))?.products.some(
          (p) => p.name === "Synkkatesti",
        );
      })
    )
      break;
    if (n === 99)
      throw Error(
        "Catalogue transfer stalled: " +
          (await b.locator("#family-status").getAttribute("title")),
      );
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.equal(
    await b.evaluate(async () => {
      const db = await (await import("./data.mjs")).database();
      return (await db.get("state")).history.length;
    }),
    0,
  );
  await add(b, "Synkkatesti");
  await rows(c, 4);
  console.log("Catalogue updated without personal history");
  await click(b, "Tarkista ostokset");
  await click(b, "Ostokset tehty");
  await click(b, "Peruuta");
  await click(b, "Sulje");
  await rows(b, 4);
  await click(b, "Listan toiminnot");
  await click(b, "Ostokset tehty");
  await b.getByPlaceholder("Arkistonimi").fill("Viikon ruuat");
  await click(b, "Vahvista ostokset");
  await rows(b, 0);
  await rows(c, 0);
  await c.reload();
  await click(c, "Arkistoidut listat");
  await c.getByPlaceholder("Hae listaa tai tuotetta").fill("Synkkatesti");
  await c
    .locator("dialog[open] .tile")
    .filter({ hasText: "Viikon ruuat" })
    .click();
  await click(c, "Käytä pohjana");
  await rows(c, 4);
  await rows(b, 4);
  await click(b, "Kauppatila");
  assert.equal(await b.locator(".tour .tile[aria-pressed=true]").count(), 0);
  await click(b, "Sulje");
  await click(b, "Listan toiminnot");
  await click(b, "Arkistoidut listat");
  await b
    .locator("dialog[open] .tile")
    .filter({ hasText: "Viikon ruuat" })
    .click();
  await click(b, "Käytä pohjana");
  await c.getByRole("button", { name: "Vaihda listaa · 2" }).waitFor();
  await click(c, "Listan toiminnot");
  await click(c, "Arkistoidut listat");
  await c
    .locator("dialog[open] .tile")
    .filter({ hasText: "Viikon ruuat" })
    .click();
  await click(c, "Poista arkistosta");
  await click(c, "Poista pohja");
  await c.getByText(/Arkisto on tyhjä/).waitFor();
  await click(c, "Sulje");
  await rows(c, 4);
  await click(c, "Tyhjennä lista");
  await c.locator(".verification .danger").click();
  await rows(c, 0);
  await rows(a, 0);
  await rows(b, 4);
  console.log(
    "Archived list synced, reused independently and removed. Clear synced only the selected list.",
  );

  await dashboard(a);
  await click(a, "Poista laite");
  await click(a, "Vahvista");
  await b.waitForSelector("#family-status[data-state=error]");
  await a.getByText("Palautus ja yhteyden poisto", { exact: true }).click();
  a.holdPoll = Promise.withResolvers();
  a.releasePoll = Promise.withResolvers();
  await click(a, "Päivitä nyt");
  await a.holdPoll.promise;
  await click(a, "Poista perhe");
  await click(a, "Vahvista");
  await a
    .locator("dialog[open]")
    .getByText("Yhteyttä poistetaan…", { exact: true })
    .waitFor();
  assert.equal(server.sql("SELECT * FROM member").length, 2);
  a.releasePoll.resolve();
  await a.waitForSelector("#family-status", { state: "hidden" });
  await c.waitForSelector("#family-status[data-state=error]");
  assert.equal(server.sql("SELECT * FROM part").length, 0);
  assert.equal(server.sql("SELECT * FROM member").length, 0);
  assert.deepEqual(errors, []);
  console.log("Revocation and family deletion passed");
} finally {
  await browser.close();
}
