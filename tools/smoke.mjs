import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { server } from "./server.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const srv = server({
  reader: async () => ({
    name: "Testiateria",
    yieldText: "6",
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
  const modal = () => page.locator("dialog[open]").last();
  const shot = (name) => page.screenshot({ path: "build/" + name + ".png" });
  try {
    await page.goto("http://127.0.0.1:4176/");
    await page.waitForSelector("h1");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await press("Omat ryhmät");
    await press("Tuo resepti linkistä");
    await page
      .getByPlaceholder("https://…")
      .fill("https://www.valio.fi/reseptit/testi/");
    await press("Tuo resepti");

    await page.getByText("Resepti luettu", { exact: false }).waitFor();
    const outgoing = page.waitForEvent("download");
    await press("Vie aineslista tiedostoon");
    const recipe = await outgoing;
    await press("Sulje", modal());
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
    await press("Omat ryhmät");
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
    await search.fill("maito");
    assert.equal(await search.getAttribute("type"), "text");
    await press("Tyhjennä haku", modal());
    assert.equal(await search.inputValue(), "");
    await page.setViewportSize({ width: 390, height: 390 });
    const results = modal().locator(".results");
    await results.hover();
    await page.mouse.wheel(0, 320);
    await page.waitForFunction(
      () => document.querySelector(".results").scrollTop > 100,
    );
    assert.ok(await search.evaluate((e) => e === document.activeElement));
    const rowHeight = await results
      .locator(".row")
      .first()
      .evaluate((e) => e.offsetHeight);
    assert.ok(rowHeight >= 44 && rowHeight < 60);
    console.log("Compact result height", rowHeight);
    await shot("keyboard");
    await search.fill("maito");
    assert.equal(await results.evaluate((e) => e.scrollTop), 0);
    await modal().getByText("Kevytmaito", { exact: true }).first().click();
    await press("Lisää", modal());
    await press("Valmis", modal());
    await page.setViewportSize({ width: 390, height: 844 });
    await press("Tarkista ostokset");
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
    await press("Testaa selain");
    await press("Vertaa tallennustapoja");
    console.log(await page.getByText(/SQLite.*ms/).innerText());
    await press("Sulje", modal());
    await page.setViewportSize({ width: 1280, height: 840 });
    await press("Ostoslista");
    await shot("desktop");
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
