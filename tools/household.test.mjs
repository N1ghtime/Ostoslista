import { createRequire } from "node:module";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
const root = "https://n1ghtime.github.io/Ostoslista/",
  server = new Map(),
  errors = [];
const click = (p, n) =>
  p.getByRole("button", { name: n, exact: true }).first().click();
async function device() {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    serviceWorkers: "block",
  });
  p.setDefaultTimeout(7500);

  p.on("pageerror", (e) => errors.push(e.message));
  await p.route(root + "**", (route) => {
    const file =
      route.request().url().slice(root.length).split("#")[0] || "index.html";
    assert.match(file, /^[-a-z0-9.]+$/i);
    return route.fulfill({
      path: resolve("build/site", file),
      ...(file.endsWith(".mjs") ? { contentType: "text/javascript" } : {}),
    });
  });
  await p.route(
    "https://ostoslista-koti.ostoslista-web.workers.dev/list",
    (route) => {
      const r = route.request(),
        k = r.headers().authorization,
        rev = +r.headers()["x-revision"],
        owner = r.headers()["x-owner"],
        v = server.get(k);
      const reply = (status, json) =>
        route.fulfill({
          status,
          json,
          headers: {
            "access-control-allow-origin": "https://n1ghtime.github.io",
          },
        });
      if (r.method() === "OPTIONS")
        return route.fulfill({
          status: 204,
          headers: {
            "access-control-allow-origin": "https://n1ghtime.github.io",
            "access-control-allow-methods": "PUT,GET,DELETE",
            "access-control-allow-headers": "*",
          },
        });
      if (r.method() === "GET")
        return v
          ? v.revision === rev
            ? reply(204)
            : reply(200, { revision: v.revision, cipher: v.cipher })
          : reply(404);
      if (r.method() === "DELETE") {
        if (!v || v.owner !== owner) return reply(403);
        server.delete(k);
        return reply(204);
      }
      if (v && v.revision !== rev) return reply(409);
      if (!v && (!owner || rev)) return reply(404);
      assert.ok(!r.postData().includes("Banaani"));
      server.set(k, {
        owner: v?.owner || owner,
        cipher: r.postData(),
        revision: rev + 1,
      });
      return reply(200, { revision: rev + 1 });
    },
  );
  return p;
}
async function add(p, name) {
  await click(p, "Lisää tuotteita");
  await p.locator("dialog .search input").fill(name);
  await p.locator(".results .tile").first().click();
  await click(p, "Lisää");
  await click(p, "Valmis");
}
try {
  const a = await device(),
    b = await device();
  await a.goto(root);
  await add(a, "banaani");
  await click(a, "Jaa lista");
  await a.getByText("Jaa myös muita tietoja").click();
  await a.getByLabel("Kotivaraston määrät").check();
  await click(a, "Aloita jako");
  await click(a, "Vahvista");
  const url = await a
    .getByPlaceholder("Kutsulinkki", { exact: true })
    .inputValue();
  await click(a, "Sulje");
  await b.goto(url);
  await b.getByPlaceholder("Laitteen nimi").fill("Puhelin 2");
  await click(b, "Liity listalle");
  await click(b, "Vahvista");
  await b.locator("main .row").first().waitFor();
  await a.context().setOffline(true);
  await b.context().setOffline(true);
  await add(a, "kurkku");
  await add(b, "tomaatti");
  await a.context().setOffline(false);
  await b.context().setOffline(false);
  const sync = async (p) => {
    await click(p, "Jaa lista");
    await click(p, "Päivitä nyt");
    await p.locator("dialog[open]").waitFor({ state: "hidden" });
  };
  for (const p of [a, b, a, b, a]) await sync(p);
  for (const p of [a, b]) assert.equal(await p.locator("main .row").count(), 3);
  await click(a, "Kauppatila");
  await click(b, "Kauppatila");
  // The list behind the dialog may still show the previous "up to date"
  // status while the new check is being saved and debounced.
  const sent = b.waitForResponse(
    (response) => response.request().method() === "PUT" && response.ok(),
  );
  await b.locator(".tour .tile").first().click();
  await b
    .locator(".tour .tile[aria-pressed=true]")
    .getByText(/Puhelin 2/)
    .waitFor();
  await sent;
  await a.evaluate(() => window.dispatchEvent(new Event("online")));
  await a
    .locator(".tour .tile[aria-pressed=true]")
    .getByText(/Puhelin 2/)
    .waitFor();
  await click(b, "Sulje");
  await click(a, "Sulje");
  await click(a, "Listan toiminnot");
  await click(a, "Hallitse listoja");
  await click(a, "Uusi lista");
  await click(a, "Luo lista");
  await click(a, "Jaa lista");
  await click(a, "Aloita jako");
  await click(a, "Vahvista");
  await a.getByPlaceholder("Kutsulinkki", { exact: true }).waitFor();
  assert.equal(server.size, 2);
  await click(a, "Sulje");
  await a.reload();
  await a.waitForSelector("h1");
  await click(a, "Jaa lista");
  await a.getByText("Jaot · 2").waitFor();
  await click(a, "Lopeta jako");
  await click(a, "Vahvista");
  await a.locator("dialog[open]").waitFor({ state: "hidden" });
  assert.equal(server.size, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Encrypted two-device sync, independent edits, multiple rooms, reload and revocation passed",
  );
} finally {
  await browser.close();
}
