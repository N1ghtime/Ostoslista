import test from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { handleRecipe } from "../reader/worker.mjs";
import {
  readLines,
  ingredient,
  extract,
  baseServings,
  recipeURL,
  sites,
} from "../companion/recipes.mjs";
import {
  indexProducts,
  rank,
  productRow,
  suggest,
  totals,
  reviewSources,
  updateReviewed,
  nutrition,
  basket,
  required,
} from "../companion/shop.mjs";
import {
  initial,
  catalogue,
  exportCatalogue,
  backup,
  nativeBackup,
  merge,
  readBackup,
} from "../companion/data.mjs";
import { purchaseHistory, zipSources } from "../companion/history.mjs";
const milk = {
  name: "Maito",
  pack: "1 l",
  sokId: "110880850",
  details: {
    net: 1000,
    measure: "ml",
    nutrition: { basis: "ml", state: "asSold", protein: 3 },
  },
};
const index = indexProducts([
  milk,
  { name: "Maitorahka", pack: "100 g", sokId: "2" },
  { name: "Makaroni", pack: "400 g", sokId: "3" },
]);
const map = new Map([[milk.sokId, milk]]);
test("Reader limits origin, path, redirects, request size and output fields", async () => {
  const origin = "https://n1ghtime.github.io";
  const env = { RECIPE_LIMIT: { limit: async () => ({ success: true }) } };
  const url = "https://www.valio.fi/reseptit/testi/";
  const req = (body, site = origin, method = "POST") =>
    new Request("https://example.test/recipe", {
      method,
      headers: { Origin: site, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  let hits = 0;
  const load = async (target, options) => {
    hits++;
    assert.equal(target, url);
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers.Cookie, undefined);
    return new Response(
      '<script type="application/ld+json">{"@type":"Recipe","name":"Testi","recipeIngredient":["1 l maitoa"],"description":"ignored"}</script>',
      { headers: { "Content-Type": "text/html" } },
    );
  };
  for (const [request, status] of [
    [req(undefined, origin, "OPTIONS"), 204],
    [req({ url }, "https://example.test"), 403],
    [req({ url: "https://example.test/reseptit/ruoka" }), 400],
    [req({ url, other: "extra" }), 400],
    [req({ url: url + "a".repeat(2200) }), 400],
  ])
    assert.equal((await handleRecipe(request, env, load)).status, status);
  assert.equal(hits, 0);
  const res = await handleRecipe(
    req({ url: url + "?ref=test#section" }),
    env,
    load,
  );
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), origin);
  assert.deepEqual(await res.json(), {
    name: "Testi",
    yieldText: "",
    text: "1 l maitoa",
  });
  assert.equal(
    (await handleRecipe(req({ url }), env, async () => Response.redirect(url)))
      .status,
    422,
  );
  assert.equal(
    (
      await handleRecipe(
        req({ url }),
        { RECIPE_LIMIT: { limit: async () => ({ success: false }) } },
        load,
      )
    ).status,
    429,
  );
  assert.equal(hits, 1);
});
test("Review edits only the contributors, keeping pantry, pending and template rows", () => {
  const template = { batches: 2, parts: [productRow(milk)] };
  const list = { items: [], groups: [structuredClone(template)] };
  const sources = () => reviewSources(list, map, milk.sokId);
  updateReviewed(list, sources(), milk, 4);
  assert.equal(totals(list, map).lines[0].count, 4);
  assert.equal(template.parts[0].count, 1);
  list.items.push(productRow(milk));
  list.groups[0].parts.push(
    { ...productRow(milk), status: "home" },
    { ...productRow(milk), confirmed: false },
  );
  assert.equal(sources().length, 2);
  updateReviewed(list, sources(), milk, 3);
  assert.equal(totals(list, map).lines[0].count, 3);
  assert.equal(totals(list, map).pending.length, 1);
  assert.equal(list.groups[0].parts[1].status, "home");
  updateReviewed(list, sources(), null);
  assert.equal(totals(list, map).lines.length, 0);
  const copy = { items: [], groups: [structuredClone(template)] };
  updateReviewed(copy, reviewSources(copy, map, milk.sokId), null);
  assert.equal(copy.groups.length, 0);
  assert.equal(template.parts[0].status, "buy");
});
test("Recipe object, graph and entities across registered hosts", () => {
  for (const [host, path] of Object.entries(sites)) {
    const url = recipeURL("https://" + host + "/" + path + "test?ref=discard");
    assert.ok(!url.includes("?"));
    const r = extract(
      '<script type="application/ld&#x2B;json">' +
        JSON.stringify({
          "@graph": [
            {
              "@type": "Recipe",
              name: "A",
              recipeYield: "4 portions",
              recipeIngredient: ["1 kg jauhoja", "tai sokeria", "2 dl vettä"],
            },
          ],
        }) +
        "</script>",
      url,
    );
    assert.equal(readLines(r.text).length, 2);
    assert.equal(baseServings(r.yieldText), 4);
  }
  assert.throws(() => extract("<html>No recipe</html>"));
  for (const u of [
    "http://valio.fi/reseptit/a",
    "https://valio.fi.evil.com/reseptit/a",
    "https://valio.fi:8000/reseptit/test",
    "https://user@valio.fi/reseptit/test",
    "https://127.0.0.1",
    "https://valio.fi/reseptit/../private",
  ])
    assert.throws(() => recipeURL(u));
});
test("Brands, prefixes and fat levels cannot substitute unrelated items", () => {
  const i = indexProducts(
    [
      "Coop valkosipuli",
      "Kotimaista punasipuli",
      "Arla laktoositon jogurtti",
      "Valio maitorahka",
      "Jauheliha 17 %",
      "Jauheliha 10 %",
      "Xtra mozzarella juusto",
    ].map((name, k) => ({ name, sokId: String(k + 1), pack: "400 g" })),
  );
  const match = (q) => rank(i, q, { recipe: true }).map((p) => p.sokId);
  assert.deepEqual(match("sipulia"), ["2"]);
  assert.deepEqual(match("laktoositonta maitoa"), []);
  assert.deepEqual(match("Valio Eila maitojuomaa 3%"), []);
  assert.deepEqual(match("naudanjauhelihaa, rasvaa 10 %"), ["6"]);
  assert.deepEqual(match("kasvipohjaista juustoa"), []);
});
test("Five layouts, synthetic sections and split quantities", () => {
  for (const [i, n] of [9, 9, 12, 11, 7].entries()) {
    const items = Array.from(
      { length: n },
      (_, j) =>
        (i === 0 ? "1\ndl\n" : i === 2 ? "1 dl 1 dl " : "1 dl ") + "tuote" + j,
    );
    items.splice(3, 0, "Munamaito");
    const rows = readLines(
      "Ainekset\n" + items.join("\n") + "\nOhje\n5 g turha",
    );
    assert.equal(rows.length, n);
    assert.equal(rows[3].section, "Munamaito");
    assert.equal(rows[1].term, "tuote1");
  }
  const r = readLines(
    "1 ps (400 g) 1 ps (400 g) makaroneja\n2–3 kananmunaa\n¾ l maitoa\n⅕ tl jauhetta\n1 ½ dl vettä",
  );
  assert.equal(r[0].amount, 400);
  assert.equal(r[0].term, "makaroneja");
  assert.equal(r[1].hi, 3);
  assert.ok(r[1].decision);
  assert.deepEqual(
    r.slice(2).map((x) => x.amount),
    [0.75, 0.2, 1.5],
  );
  assert.equal(ingredient("0,5 tl suolaa").amount, 0.5);
  assert.equal(ingredient("1 pussi (400 g/7 dl) pastaa").amount, 400);
  assert.equal(baseServings("4–6"), null);
});
test("Ranking, exact matches, dietary constraints, unresolved text", () => {
  const row = ingredient("400 g makaroneja");
  suggest(row, index, {});
  assert.equal(row.id, "3");
  assert.equal(rank(index, "maito")[0].name, "Maito");
  assert.equal(rank(index, "maito", { pref: "2" })[0].name, "Maitorahka");
  assert.equal(rank(index, "laktoositonta maitoa", { recipe: true }).length, 0);
  const unknown = ingredient("3 rkl sumakkia");
  suggest(unknown, index, {});
  assert.equal(unknown.id, null);
  assert.equal(unknown.raw, "3 rkl sumakkia");
});
test("Fractional usage pools once, pantry contributes nutrition and whole packs remain additive", () => {
  const r = ingredient("¾ l maitoa");
  Object.assign(r, { id: milk.sokId, confirmed: true });
  const g = { base: 6, servings: 3, batches: 2, parts: [r] };
  assert.equal(required(r, g).amount, 750);
  const list = { items: [productRow(milk)], groups: [g] };
  assert.equal(totals(list, map).lines[0].count, 2);
  assert.equal(nutrition(g, map).protein, 22.5);
  r.status = "home";
  assert.equal(totals(list, map).lines[0].count, 1);
  assert.equal(nutrition(g, map).protein, 22.5);
  r.status = "buy";
  r.unit = "g";
  assert.equal(totals(list, map).pending.length, 1);
});
test("S-kaupat raw DEFLATE, 5 and 15 products, unsupported and unresolved items", async () => {
  for (const n of [5, 15]) {
    const products = Array.from({ length: n }, (_, i) => ({
        ...milk,
        sokId: String(i + 1),
      })),
      m = new Map(products.map((p) => [p.sokId, p]));
    const cart = totals(
      {
        items: [...products.map((p) => productRow(p)), productRow(products[0])],
        groups: [],
      },
      m,
    );
    const link = new URL(await basket(cart, m)),
      bytes = Buffer.from(
        decodeURIComponent(link.pathname.split("/").pop()),
        "base64",
      );
    assert.equal(
      inflateRawSync(bytes).toString(),
      products
        .map((p, i) => "id=" + p.sokId + "_" + (i ? 1 : 2) + "_KPL")
        .join("&"),
    );
    await assert.rejects(basket({ ...cart, pending: [{}] }, m));
    products[0].unit = "KG";
    await assert.rejects(basket(cart, m));
    await assert.rejects(basket(cart, new Map()));
  }
});
test("Versioned native and browser backups, retained text, catalogue hash, delta mismatch", async () => {
  const s = initial();
  s.lists[0].items.push(productRow(milk));
  s.templates.push({
    name: "Meal",
    icon: "M",
    base: 2,
    servings: 2,
    batches: 1,
    parts: [ingredient("2 g pippuria")],
  });
  assert.deepEqual(await readBackup(await backup(s)), s);
  const restored = await readBackup(await nativeBackup(s, map));
  assert.equal(restored.lists[0].items[0].id, milk.sokId);
  assert.equal(restored.templates[0].parts[0].raw, "2 g pippuria");
  assert.equal(merge(s, restored, "local").templates.length, 1);
  assert.equal(merge(s, restored, "replace").lists.length, 1);
  const wire = await exportCatalogue({ products: [milk] });
  assert.equal((await catalogue(wire)).products.length, 1);
  await assert.rejects(catalogue(wire.replace("Maito", "X")));
  await assert.rejects(catalogue(wire.replace("full", "delta")));
  await assert.rejects(readBackup(new Blob(["bad"])));
});
test("Private export keeps only selected product fields, quoted CSV, no payments", async () => {
  const rows = purchaseHistory(
    'Etunimi;Ostoskori;\r\nTest;"Test; item 2 KPL 2.50€|Nouto 1 KPL 1€";',
  );
  assert.deepEqual(rows, [
    { name: "Test; item", count: 1, ean: "", weight: false, frequency: 1 },
  ]);
  assert.equal(
    purchaseHistory(
      "TUOTENIMI;EAN-koodi;Ostetut tuotteet (paino/kpl)\nTest;12345678;0.2",
    )[0].weight,
    true,
  );
  await assert.rejects(zipSources(new Blob(["abc"])));
});
