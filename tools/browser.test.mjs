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
  observeChoice,
  rememberChoice,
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
  merge,
  readBackup,
} from "../companion/data.mjs";
import { purchaseHistory, zipSources } from "../companion/history.mjs";
import { archive } from "./zip-fixture.mjs";
import { prepareCatalogue } from "../companion/catalogue-import.mjs";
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

const zip = (entries) => new File([archive(entries)], "test.zip");
test("A barcode conflict across ZIP parts excludes both new records", async () => {
  const entries = [];
  for (const sokId of ["1", "2"]) {
    const product = { ...milk, sokId, ean: "12345678" };
    entries.push([
      sokId + ".json",
      await exportPersonal({ products: [product] }, []),
    ]);
  }
  const result = await prepareCatalogue(
    zip(entries),
    { products: [] },
    initial(),
  );
  assert.equal(result.conflicts, 2);
  assert.equal(result.added, 0);
});
test("Catalogue ZIP stages in sequence, preserves choices and merges history once", async () => {
  const a = { ...milk, ean: "12345678" };
  const b = { ...milk, sokId: "2", ean: "12345679" };
  const c = { products: [{ ...a, name: "Oma" }] };
  const state = initial(),
    progress = [];
  const history = [{ name: "Maito", ean: a.ean, frequency: 2 }];
  const file = zip([
    [
      "data/Oma-2-2.json",
      await exportPersonal({ products: [b] }, history, "Testi"),
    ],
    ["notes.txt", "skip"],
    [
      "data/Oma-1-2.json",
      await exportPersonal({ products: [a] }, history),
      true,
    ],
  ]);
  const report = await prepareCatalogue(file, c, state, {
    report: (x) => progress.push(x.fraction),
  });
  assert.equal(report.count, 2);
  assert.equal(report.added, 1);
  assert.equal(report.pickup, "Testi");
  assert.equal(report.history.rows[0].frequency, 2);
  assert.equal(report.next.products[0].name, "Oma");
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.includes(0.5));
  assert.deepEqual(
    progress,
    [...progress].sort((a, b) => a - b),
  );
  assert.equal((await prepareCatalogue(file, report.next, state)).added, 0);
  assert.equal(state.history.length, 0);
  assert.equal(c.products.length, 1);
});

test("Cancelled or corrupt later parts cannot change the active catalogue", async () => {
  const data = await exportPersonal({ products: [milk] }, []);
  const c = { products: [] },
    s = initial();
  const first = ["Lisays-1-2.json", data];
  const next = ["Lisays-2-2.json", data];
  const controller = new AbortController();
  await assert.rejects(
    prepareCatalogue(zip([first, next]), c, s, {
      signal: controller.signal,
      report: ({ part }) => {
        if (part === 2) controller.abort();
      },
    }),
    { name: "AbortError" },
  );
  for (const entries of [
    [first],
    [first, first],
    [["../bad.json", data]],
    [["a.txt", data]],
    [first, [next[0], data.replace("Maito", "Vika")]],
    [first, [next[0], "{}"]],
  ])
    await assert.rejects(prepareCatalogue(zip(entries), c, s));
  const raw = archive([first, next]);
  const dir = raw.readUInt32LE(raw.length - 6);
  for (const [index, value] of [
    [dir + 16, 0],
    [dir + 24, 1],
    [dir + 24, 60 * 1024 * 1024],
    [dir + 8, 1],
  ]) {
    const bad = Buffer.from(raw);
    bad.writeUInt32LE(value, index);
    await assert.rejects(prepareCatalogue(new File([bad], "bad.zip"), c, s));
  }
  assert.deepEqual(c, { products: [] });
  assert.deepEqual(s, initial());
});

test("Single full catalogue keeps its replacement preview and CSV selection stays separate", async () => {
  const data = await exportCatalogue({ products: [milk] });
  const csv = [
    "sok-gdpr-report/bonus_data/Ostot-raportti.csv",
    "TUOTENIMI;EAN-koodi;Ostetut tuotteet (paino/kpl)\nTest;12345678;2",
  ];
  const file = zip([csv, ["products.json", data]]);
  for (const source of [file, new File([data], "products.json")]) {
    const result = await prepareCatalogue(source, { products: [] }, initial());
    assert.equal(result.replacement.products[0].name, milk.name);
  }
  const sources = await zipSources(file);
  assert.equal(sources.length, 1);
  assert.equal((await sources[0].read())[0].ean, "12345678");
});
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

import {
  perPlate,
  spending,
  stale,
  cheaper,
  archivePrices,
} from "../companion/daily.mjs";
test("Store-specific price comparisons include whole packages and skip stale prices", () => {
  const observed = new Date().toISOString();
  const p = { ...milk, prices: [{ store: "X", observed, cents: 150 }] };
  const q = { ...small, prices: [{ store: "X", observed, cents: 50 }] };
  const products = new Map([
    [p.sokId, p],
    ["2", q],
  ]);
  const [option] = cheaper(p, 1, products, "X");
  assert.equal(option.count, 2);
  assert.equal(option.saved, 50);
  assert.equal(cheaper(p, 1, products, "Y").length, 0);
  q.prices[0].observed = "2020-01-01";
  assert.ok(stale(q.prices[0]));
  assert.equal(cheaper(p, 1, products, "X").length, 0);
  assert.equal(
    archivePrices(
      initial(),
      { products: [p] },
      { products: [{ ...p, prices: [{ store: "X", observed, cents: 130 }] }] },
    )[0].cents,
    150,
  );
});
test("Weekly and monthly totals separate receipt amounts and imported rows", () => {
  const result = spending(
    {
      history: [
        {
          events: [
            { date: "2025-12-30", paid: 230 },
            { date: "2026-01-01", paid: 127 },
          ],
        },
      ],
      receipts: [{ date: "2026-01-01", ids: [], paid: 420 }],
    },
    "2026-01-01",
  );
  assert.deepEqual(result.history, { week: 357, month: 127 });
  assert.deepEqual(result.manual, { week: 420, month: 420 });
});
test("Daily targets count a single portion per meal and weekly nutrition weights servings", () => {
  const p = structuredClone(milk);
  Object.assign(p.details.nutrition, { kcal: 40, carbohydrate: 5, fat: 1 });
  const m = new Map([[p.sokId, p]]),
    meal = { parts: [productRow(p)], batches: 1, base: 2, servings: 2 };
  const arr = [meal, { ...meal, servings: 4 }];
  const d = perPlate(arr, m);
  assert.equal(d.protein, 22.5);
  assert.equal(d.kcal, 300);
  assert.equal(d.fat, 7.5);
  assert.equal(d.carbohydrate, 37.5);
  assert.equal(perPlate(arr, m, false).protein, 10);
});

import { events } from "../companion/data.mjs";
import { suggestions, usageLog } from "../companion/daily.mjs";
import { project, reconcile, receive } from "../companion/share.mjs";
test("Dated purchases survive overlapping snapshots and repeats only appear when due", async () => {
  const rows = purchaseHistory(
    "PÄIVÄMÄÄRÄ;Tuotenimi;EAN-koodi;Ostetut tuotteet (paino/kpl);Yksikköhinta € verollinen;Ostot €\n" +
      [1, 8, 15]
        .map(
          (d) =>
            "2026-01-" +
            String(d).padStart(2, "0") +
            ";Maito;12345678;2;1,20;2,40",
        )
        .join("\n"),
  );
  assert.equal(rows[0].events.length, 3);
  assert.equal(rows[0].events[0].paid, 240);
  const state = initial();
  state.history = updateHistory(rows, rows).rows;
  const log = usageLog(personal(state.history, [testMilk]), state),
    cart = { lines: [], pending: [] };
  const due = () => suggestions(log, state, map, cart, "2026-01-22");
  assert.equal(due()[0].gap, 7);
  assert.equal(suggestions(log, state, map, cart, "2026-01-16").length, 0);
  state.dismissed = { [milk.sokId]: "2026-01-24" };
  assert.equal(due().length, 0);
  state.dismissed = {};
  cart.lines = [{ id: milk.sokId }];
  assert.equal(due().length, 0);
  assert.throws(() => events([{ date: "2026-02-31" }]));
  assert.deepEqual(await readBackup(await backup(state)), state);
});
test("Shared resources are opt-in, merge per record and exclude private metadata", () => {
  const s = initial();
  const group = {
    name: "Soup",
    parts: [productRow(milk)],
    icon: "A",
    batches: 1,
    base: 1,
    servings: 1,
    thumbnail: "data:image/jpeg;base64,YWJj",
    url: "https://www.valio.fi/reseptit/testi/",
  };
  s.templates = [group];
  s.week = { "2026-01-01": [group] };
  s.preferences = { "s:test": "2" };
  s.pantry = [{ id: "2", home: true, target: 2, have: 1 }];
  assert.deepEqual(project(s, []), {});
  const house = project(s, ["templates", "week", "preferences", "pantry"]);
  assert.doesNotMatch(JSON.stringify(house), /thumbnail|valio|YWJj/);
  const base = { house, list: s.lists[0] },
    mine = structuredClone(base),
    other = structuredClone(base);
  mine.house.pantry[0].have = 2;
  other.house.preferences["s:new"] = "3";
  mine.list.items.push(productRow(milk));
  other.list.items.push(productRow(small));
  other.list.checked = ["2"];
  const next = reconcile(base, mine, other);
  assert.equal(next.conflict, false);
  assert.equal(next.list.items.length, 2);
  receive(s, s.lists[0], next);
  assert.equal(s.templates[0].thumbnail, group.thumbnail);
  assert.equal(s.preferences["s:new"], "3");
  assert.equal(s.pantry[0].have, 2);
  assert.deepEqual(s.lists[0].checked, ["2"]);
  assert.throws(() => project(s, ["history"]));
  assert.throws(() => project(s, ["spellings"]));
  const a = structuredClone(next),
    b = structuredClone(next);
  a.list.items[0].count = 3;
  b.list.items[0].count = 4;
  assert.ok(reconcile(next, a, b).conflict);
});

test("Finnish baking ingredients and grated vegetables stay distinct from cheese", () => {
  const idx = indexProducts(
    [
      "Leivinjauhe",
      "Nonparelli",
      "Porkkanaraaste",
      "Juustoraaste",
      "Soijakastike",
      "Lihaliemikuutiot",
    ].map((name, i) => ({ name, sokId: String(i + 1), pack: "100 g" })),
  );
  for (const [i, t] of [
    "leivinjauhetta",
    "nonparelleja",
    "porkkanaraastetta",
    "juustoraastetta",
    "soijakastiketta",
    "lihaliemikuutiota",
  ].entries()) {
    assert.deepEqual(
      rank(idx, t, { recipe: true }).map((p) => p.sokId),
      [String(i + 1)],
    );
  }
});

test("Recipe ranking keeps incidental flavours and non-food products out of the results", () => {
  const products = [
    ["Kasvoöljy", "Kosmetiikka"],
    ["Rypsiöljy", "Rypsiöljyt"],
    ["Ilman lisättyä sokeria ketsuppi", "Ketsupit"],
    ["Hienosokeri", "Sokerit"],
    ["Basilika maissinaksu", "Lastenruoka"],
    ["Basilika ruukussa", "Yrtit"],
    ["Kala ja persilja", "Kalat"],
  ].map(([name, category], i) => ({
    name,
    category,
    sokId: String(i + 1),
    pack: "1 kpl",
  }));
  const idx = indexProducts(products);
  const ids = (q) => rank(idx, q, { recipe: true }).map((p) => p.sokId);
  assert.deepEqual(ids("öljyä"), ["2"]);
  assert.deepEqual(ids("sokeria"), ["4"]);
  assert.deepEqual(ids("basilikaa"), ["6"]);
  assert.deepEqual(ids("persiljaa"), []);
  assert.equal(rank(idx, "kasvoöljy")[0].sokId, "1");
});
test("A carton code indicates the egg count even with a weight label", () => {
  const p = {
    name: "Vapaan kanan munat M10 580 g",
    pack: "580 g",
    sokId: "42",
    details: { net: 580, measure: "g" },
  };
  const row = prepareIngredient(
    ingredient("2–3 kananmunaa"),
    indexProducts([p]),
    initial(),
  );
  const group = {
    parts: [{ ...row, confirmed: true }],
    batches: 4,
    base: 2,
    servings: 2,
  };
  assert.equal(
    totals({ items: [], groups: [group] }, new Map([["42", p]])).lines[0].count,
    2,
  );
});
test("Other brands must be enabled explicitly and requests for packs stay separate", () => {
  const m = new Map([
    ["1", { ...milk, brand: "A", sokId: "1" }],
    ["2", { ...milk, brand: "B", sokId: "2" }],
  ]);
  const parts = ["1", "2"].map((id) => ({
    ...ingredient("5 dl maitoa"),
    confirmed: true,
    id,
  }));
  parts.push({ ...ingredient("2 pkt maitoa"), confirmed: true, id: "1" });
  const list = {
    items: [],
    groups: [{ base: 1, servings: 1, batches: 1, parts }],
  };
  assert.equal(pools(list, m).length, 2);
  const combined = pools(list, m, true);
  assert.equal(combined.length, 1);
  assert.equal(combined[0].amount, 1000);
  assert.equal(combined[0].families.size, 2);
});

import {
  personal,
  savedProduct,
  activity,
  inspectProducts,
  exportPersonal,
  readPersonal,
  historyMatches,
  groupedHistory,
  productLink,
  updateHistory,
} from "../companion/personal.mjs";
import {
  monday,
  planList,
  mealCopy,
  prepareIngredient,
  duplicateMeal,
  meals,
  sizeFamily,
  applyPlans,
  summary,
  pools,
  optimize,
} from "../companion/planner.mjs";
import {
  portable,
  packList,
  unpackList,
  secret,
  invitation,
  inviteKey,
  exchange,
} from "../companion/share.mjs";
const testMilk = {
  ...milk,
  ean: "12345678",
  prices: [{ store: "X", cents: 100 }],
};
const small = {
  ...milk,
  sokId: "2",
  name: "Maito 0.5 l",
  details: { ...milk.details, net: 500 },
  prices: [{ store: "X", cents: 65 }],
};
test("Purchase matching distinguishes absent and ambiguous codes and rejects other pages", () => {
  const history = [{ name: "A", ean: "12345678", frequency: 3, count: 1 }];
  assert.equal(personal(history, [testMilk]).matched, 1);
  assert.equal(
    personal(history, [testMilk, { ...testMilk, sokId: "2" }]).matched,
    0,
  );
  assert.equal(
    personal(history, [small], { 12345678: "2" }).frequency.get("2"),
    3,
  );
  const page =
    '<script id="__NEXT_DATA__" type="application/json">' +
    JSON.stringify({
      product: {
        __typename: "Product",
        sokId: "5",
        ean: "12345678",
        name: "Maito 1 l",
        basicQuantityUnit: "KPL",
      },
    }) +
    "</script>";
  assert.equal(savedProduct(page, "12345678").sokId, "5");
  assert.throws(() => savedProduct(page, "98765432"));
  assert.throws(() => savedProduct("<script>alert(1)</script>"));
  assert.equal(inspectProducts([testMilk], "X").missing(small), true);
});
test("Cumulative reports preserve earlier counts, add new rows and group sizes without merging IDs", () => {
  const first = {
    name: "Testi Maito 1 l",
    count: 1,
    ean: "12345678",
    frequency: 8,
    slug: "testi-maito",
  };
  const other = {
    name: "Toinen Maito 500 ml",
    count: 1,
    ean: "12345679",
    frequency: 3,
  };
  const report = updateHistory([first], [{ ...first, frequency: 5 }, other]);
  assert.equal(report.added, 1);
  assert.equal(report.updated, 0);
  assert.equal(report.rows[0].frequency, 8);
  assert.equal(updateHistory(report.rows, report.rows).updated, 0);
  assert.equal(
    updateHistory(report.rows, [{ ...first, frequency: 9 }]).updated,
    1,
  );
  const stats = personal(report.rows, [testMilk]);
  assert.equal(historyMatches(stats, "maito", true).length, 1);
  assert.equal(historyMatches(stats, "12345678").length, 1);
  assert.equal(groupedHistory(stats.rows)[0].frequency, 11);
  assert.equal(groupedHistory(stats.rows)[0].entries.length, 2);
  assert.equal(productLink({ ...first, slug: "../host" }), null);
  assert.equal(
    productLink(first),
    "https://www.s-kaupat.fi/tuote/testi-maito/12345678",
  );
});
test("Personal file enriches starter records, retains edits and rejects damaged imports", async () => {
  const rows = [
    {
      name: "Vanha\nnimi",
      ean: "12345678",
      frequency: 7,
      count: 9,
      privateNote: "omit",
    },
  ];
  const wire = await exportPersonal(
    { products: [{ ...milk, ean: "12345678" }] },
    rows,
  );
  assert.ok(!wire.includes("privateNote"));
  const local = { products: [{ ...milk, name: "Oma nimi" }] };
  const report = await readPersonal(JSON.parse(wire), local, initial());
  assert.equal(report.next.products[0].ean, "12345678");
  assert.equal(report.next.products[0].name, "Oma nimi");
  assert.equal(report.history.rows[0].count, 1);
  const idx = indexProducts(report.next.products);
  activity({ history: report.history.rows }, idx);
  assert.equal(rank(idx, "vanha")[0].name, "Oma nimi");
  assert.equal(rank(idx, "vanha", { recipe: true }).length, 0);
  assert.equal(
    (
      await readPersonal(
        JSON.parse(wire),
        { products: [{ ...milk, ean: "98765432" }] },
        initial(),
      )
    ).conflicts,
    1,
  );
  await assert.rejects(
    readPersonal(JSON.parse(wire.replace("Vanha", "Vika")), local, initial()),
  );
  const duplicate = await exportPersonal(
    {
      products: [
        { ...milk, ean: "12345678" },
        { ...milk, sokId: "2", ean: "12345678" },
      ],
    },
    [],
  );
  const conflict = await readPersonal(
    JSON.parse(duplicate),
    { products: [] },
    initial(),
  );
  assert.equal(conflict.conflicts, 2);
  assert.equal(conflict.next.products.length, 0);
});
test("Preference, purchase signal and mandatory claims", () => {
  const idx = indexProducts([testMilk, small]);
  activity(
    {
      history: [{ name: "Milk", ean: "12345678", frequency: 80 }],
      favorites: ["2"],
    },
    idx,
  );
  assert.equal(rank(idx, "mai")[0].sokId, "2");
  assert.equal(rank(idx, "mai", { pref: milk.sokId })[0].sokId, milk.sokId);
  assert.equal(
    rank(idx, "maito", { pref: milk.sokId, filter: { claims: ["G"] } }).length,
    0,
  );
  assert.equal(ingredient("2 tl suolaa (halutessasi)").status, "omit");
  assert.equal(
    readLines("Nimi\nAinekset\n1 l maitoa\nValmistusohjeet\nTesti").length,
    1,
  );
});
test("Exact package combinations, price, pantry, serving and week isolation", () => {
  const need = { unit: "ml", amount: 1400 };
  const choices = [testMilk, small];
  assert.equal(optimize(need, choices, "price", "X").cents, 165);
  assert.equal(
    optimize(need, choices, "few", "X").packs.reduce((a, b) => a + b.count, 0),
    2,
  );
  assert.equal(optimize(need, choices, "waste", "X").extra, 100);
  assert.equal(
    optimize(need, choices, "favorite", "X", ["2"]).packs[0].count,
    3,
  );
  assert.equal(optimize(need, choices, "price", "unknown"), null);
  assert.equal(optimize({ ...need, unit: "g" }, choices, "few", "X"), null);
  const days = monday(new Date(2026, 11, 30));
  assert.equal(days[0], "2026-12-28");
  assert.equal(days[6], "2027-01-03");
  const row = { ...ingredient("7 dl maitoa"), id: milk.sokId, confirmed: true };
  const meal = {
    name: "A",
    icon: "A",
    servings: 2,
    base: 2,
    batches: 1,
    parts: [row],
  };
  const week = { [days[0]]: [meal], [days[1]]: [mealCopy(meal, 2)] };
  const list = planList(week, days);
  const m = new Map([[milk.sokId, testMilk]]);
  assert.equal(pools(list, m)[0].amount, 1400);
  assert.equal(summary(list, m, "X").cents, 200);
  assert.equal(summary(list, m, "X").protein, 42);
  assert.equal(
    summary(
      planList(week, days, [{ id: milk.sokId, have: 1, home: true }]),
      m,
      "X",
    ).cents,
    0,
  );
  list.groups[0].parts[0].status = "omit";
  assert.equal(row.status, "buy");
});
test("Personal settings round trip, sharing excludes private fields and detects tampering", async () => {
  const state = initial();
  state.favorites = ["2"];
  state.theme = "dark";
  state.links = { test: "2" };
  state.diet = ["L"];
  state.pantry = [{ id: "2", have: 0, target: 2, home: true }];
  state.week = {
    "2026-12-28": [
      {
        name: "Meal",
        icon: "A",
        base: 1,
        batches: 1,
        servings: 1,
        parts: [productRow(milk)],
      },
    ],
  };
  const list = state.lists[0];
  list.photo = "YWJj";
  list.groups = [
    {
      ...state.week["2026-12-28"][0],
      thumbnail: "data:image/jpeg;base64,YWJj",
      url: "https://www.valio.fi/reseptit/testi/",
    },
  ];
  assert.deepEqual(await readBackup(await backup(state)), state);
  const wire = packList(list);
  assert.doesNotMatch(wire, /photo|YWJj|valio|favorite|history|thumbnail/);
  assert.deepEqual(unpackList(wire), portable(list));
  const key = secret(),
    room = { key, revision: 0, owner: secret() };
  assert.equal(inviteKey(invitation(key)), key);
  assert.throws(() => inviteKey(invitation(key).replace("n1ghtime", "test")));
  let cipher;
  await exchange(room, "PUT", list, async (url, o) => {
    cipher = o.body;
    assert.ok(!cipher.includes("Meal"));
    assert.ok(!JSON.stringify(o).includes(key));
    return Response.json({ revision: 1 });
  });
  const get = async () => Response.json({ revision: 1, cipher });
  assert.deepEqual(
    (await exchange({ key, revision: 0 }, "GET", null, get)).list,
    portable(list),
  );
  await assert.rejects(
    exchange({ key: secret(), revision: 0 }, "GET", null, get),
  );
  cipher = (cipher[0] === "A" ? "B" : "A") + cipher.slice(1);
  await assert.rejects(exchange({ key, revision: 0 }, "GET", null, get));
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
              totalTime: "PT1H20M",
              recipeIngredient: ["1 kg jauhoja", "tai sokeria", "2 dl vettä"],
            },
          ],
        }) +
        "</script>",
      url,
    );
    assert.equal(readLines(r.text).length, 2);
    assert.equal(baseServings(r.yieldText), 4);
    assert.equal(r.minutes, 80);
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
test("Versioned browser backups, retained text, catalogue hash, delta mismatch", async () => {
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
  const restored = await readBackup(await backup(s));
  assert.deepEqual(restored, s);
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

test("Finnish shorthand, typo suggestions and remembered replacements", async () => {
  const rows = indexProducts(
    [
      "Housuvaippa",
      "Teippivaippa",
      "Maitorahka",
      "Konetiskitabletit",
      "Kaurajuoma",
      "Mansikka",
    ].map((name, i) => ({ name, sokId: String(i + 1), pack: "1 kpl" })),
  );
  for (const [q, expected] of [
    ["teippivaipat", "2"],
    ["rahka", "3"],
    ["konetiskitbl", "4"],
    ["kauramaitoa", "5"],
    ["mansikka", "6"],
  ])
    assert.equal(rank(rows, q, { recipe: true })[0]?.sokId, expected, q);
  const row = ingredient("1 kpl mansika");
  suggest(row, rows, {});
  assert.equal(row.id, "6");
  assert.equal(row.confirmed, false);
  assert.equal(rank(rows, "teippivaipat", { recipe: true }).length, 1);
  const state = initial(),
    term = "koti";
  assert.equal(observeChoice(state, term, milk), false);
  assert.equal(observeChoice(state, term, milk), true);
  assert.equal(observeChoice(state, term, milk), false);
  rememberChoice(state, term, milk);
  assert.equal(observeChoice(state, term, milk), false);
  assert.equal(observeChoice(state, term, small), false);
  state.pickup = "Testimyymälä";
  const restored = await readBackup(await backup(state));
  assert.equal(restored.pickup, state.pickup);
  assert.equal(observeChoice(restored, term, small), true);
  const chosen = { term };
  suggest(chosen, index, state.preferences);
  assert.equal(chosen.id, milk.sokId);
  assert.equal(chosen.confidence, "saved");
  assert.equal(
    observeChoice({ ...state, learnEnabled: false }, "uusi", milk),
    false,
  );
});

test("Finnish quantities and opt-in staple handling", () => {
  const state = initial();
  state.staples = ["Suola", "Mustapippuri"];
  const parse = (t) => prepareIngredient(ingredient(t), index, state);
  const eggs = parse("2–3 kananmunaa");
  assert.equal(eggs.amount, 3);
  assert.equal(eggs.decision, false);
  assert.equal(eggs.usedUpper, true);
  assert.equal(parse("2–3 dl maitoa").decision, true);
  assert.equal(parse("2–3 sipulia tai purjoa").decision, true);
  assert.equal(parse("2 × 400 g jauhelihaa").amount, 800);
  assert.equal(parse("1 iso sipuli").term, "iso sipuli");
  assert.equal(parse("½ tl mustapippuria").amount, 0.5);
  assert.equal(parse("½ tl mustapippuria").status, "home");
  assert.equal(parse("1 tl suolaa").status, "home");
  assert.equal(parse("1 tl yrttisuolaa").status, "buy");
  assert.equal(parse("voita paistamiseen").status, "omit");
  assert.equal(parse("suolaa maun mukaan").status, "omit");
  state.pantry = [{ id: milk.sokId, home: true, have: 1 }];
  assert.equal(parse("7 dl maitoa").status, "home");
  state.pantry[0].have = 0;
  assert.equal(parse("7 dl maitoa").status, "buy");
});
test("Meal library, duplicate warnings and local settings persist in a backup", async () => {
  const state = initial(),
    now = Date.now();
  const a = {
    name: "Keitto",
    category: "Arki",
    favorite: true,
    cookedAt: now,
    icon: "A",
    base: 2,
    servings: 2,
    batches: 1,
    parts: [productRow(milk)],
  };
  const b = {
    ...a,
    name: "Puuro",
    category: "Aamu",
    favorite: false,
    cookedAt: now - 864000000,
    parts: [productRow(milk), productRow(small)],
  };
  state.templates = [a, b];
  state.strategy = "price";
  state.staples = ["Maito"];
  state.pickup = "Testinouto";
  assert.deepEqual(await readBackup(await backup(state)), state);
  assert.equal(meals([a, b], state, { mode: "ideas", today: now })[0].g, b);
  assert.equal(meals([b, a], state, { mode: "recent" })[0].g, a);
  assert.equal(meals([b, a], state, { mode: "favorite" }).length, 1);
  assert.equal(
    meals([b, a], state, { category: "Arki", query: "maitoa, keitto" })[0].have,
    1,
  );
  assert.equal(
    duplicateMeal({ ...b, name: "Toinen", parts: [...b.parts].reverse() }, [
      a,
      b,
    ]),
    b,
  );
  assert.equal(duplicateMeal({ ...a, name: "Muu" }, [a]), undefined);
});
test("Pool equivalent sizes, exclude different products and commit reviewed packs atomically", () => {
  const pack = (id, n) => ({
    name: "Jauheliha " + n + " g",
    brand: "A",
    sokId: id,
    pack: n + " g",
  });
  const p = pack("1", 400),
    q = pack("2", 700);
  const products = new Map([
    ["1", p],
    ["2", q],
  ]);
  assert.equal(sizeFamily(p), sizeFamily(q));
  assert.notEqual(sizeFamily(p), sizeFamily({ ...q, brand: "B" }));
  assert.notEqual(
    sizeFamily(p),
    sizeFamily({ ...q, details: { organic: true } }),
  );
  const template = (n) => ({
    name: "Ateria " + n,
    base: 1,
    servings: 1,
    batches: 1,
    parts: [
      {
        ...ingredient(n + " g jauhelihaa"),
        confirmed: true,
        id: n === 600 ? "2" : "1",
      },
    ],
  });
  const templates = [400, 600, 400].map(template);
  const list = { items: [], groups: structuredClone(templates) };
  const [pool] = pools(list, products);
  assert.equal(pool.amount, 1400);
  const plan = optimize(pool, [p, q], "waste");
  assert.deepEqual(plan.packs, [{ id: "2", count: 2 }]);
  assert.throws(() =>
    applyPlans(
      list,
      [
        { pool, plan },
        { pool, plan },
      ],
      products,
    ),
  );
  assert.throws(() =>
    applyPlans(
      list,
      [{ pool, plan: { packs: [{ id: "2", count: 1 }] } }],
      products,
    ),
  );
  assert.deepEqual(list.groups, templates);
  applyPlans(list, [{ pool, plan }], products);
  assert.deepEqual(list.items, [productRow(q, 2)]);
  assert.equal(templates[0].parts[0].status, "buy");
  assert.equal(pools(list, products).length, 0);
});

import { reminderDue } from "../companion/release.mjs";
import {
  notebook,
  ink,
  quantity,
  spellingKey,
} from "../companion/handwriting.mjs";
test("Local export reminder respects first use, snooze and export dates", () => {
  const d = 86400000;
  assert.equal(reminderDue({ started: d }, 14 * d), false);
  assert.equal(reminderDue({ started: d }, 15 * d), true);
  assert.equal(reminderDue({ started: d, snooze: 20 * d }, 16 * d), false);
  assert.equal(reminderDue({ started: d, exported: 15 * d }, 28 * d), false);
});
test("Photo strip ignores background, corrects tilt and suppresses a grey grid", () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    x: (i % 2) * 200,
    y: 130 + Math.floor(i / 2) * 25 + (i % 2) * 4,
    h: 20,
    w: 70,
  }));
  const region = notebook([...rows, { x: 10, y: 0, w: 50, h: 20 }], 400, 300);
  assert.deepEqual(region.boxes, rows);
  assert.equal(region.first, 0.02);
  const pixels = new Uint8ClampedArray(4 * 6 * 20).fill(230);
  pixels.set([214, 214, 214, 255, 40, 44, 160, 255], 0);
  const clean = ink(pixels, 6, 20, 0, 0);
  assert.equal(clean[0], 255);
  assert.ok(clean[4] < 60);
});
test("Quantities vote independently of learned spelling", () => {
  assert.equal(quantity(["omena 3", "omena 2x", "omena 2"]), 2);
  assert.equal(quantity(["päärynä"], "4×"), 4);
  assert.equal(quantity(["omena"]), 1);
  assert.equal(spellingKey("2x PÄÄRYNÄ"), spellingKey("päärynä 3 kpl"));
});

import { resolveRows } from "../companion/reading.mjs";
import {
  readDictionary,
  dictionaryChanges,
  correctedReading,
  scanCount,
} from "../companion/dictionary.mjs";
test("Finnish count marks, raised counts and independent shopping columns", () => {
  for (const sample of [
    "maito x2",
    "maito × 2",
    "maito2x",
    "2× maito",
    "maito 2 kpl",
  ]) {
    assert.equal(quantity([sample]), 2);
    assert.equal(spellingKey(sample), "maito");
  }
  assert.equal(quantity(["maito 1,5"]), 1);
  const box = (x, y, text, w = 120, h = 32) => ({
    x,
    y,
    w,
    h,
    variants: [text],
  });
  const titles = [
    box(30, 0, "HEVI"),
    box(300, 0, "MAITO"),
    box(30, 160, "RUOAT"),
  ];
  const rows = [
    ...titles,
    box(20, 50, "omena"),
    box(20, 90, "kurkku"),
    {
      ...box(150, 50, "4", 30, 80),
      parts: [box(150, 50, "4x", 30), box(150, 90, "3x", 30)],
    },
    box(300, 50, "kerma"),
    box(406, 25, "x2", 36, 19),
    box(25, 210, "keitto"),
    box(300, 212, "maito ?"),
    box(314, 273, "(tai kerma)?"),
  ];
  const products = resolveRows(
    rows,
    titles,
    ["omena", "kerma", "maito", "kurkku", "keitto"],
    600,
  );
  assert.deepEqual(
    products.filter((r) => r.selected).map((r) => [r.name, r.count]),
    [
      ["omena", 4],
      ["kurkku", 3],
      ["kerma", 2],
    ],
  );
  assert.deepEqual(
    products.slice(3).map((r) => r.note),
    ["Ateriamuistio", "Epävarma merkintä", "Vaihtoehto"],
  );
  assert.equal(
    resolveRows([titles[2], rows[8]], [titles[2]], ["keitto", "maito"], 600)[0]
      .selected,
    true,
  );
});
test("Dictionary preview, corrections, conflicts and pack sizes stay local and survive backup", async () => {
  const entry = {
    term: "juoma",
    sokId: milk.sokId,
    corrections: ["juorna"],
    piecesPerPack: 6,
  };
  const source = {
    format: "ostoslista-dictionary-v1",
    matches: [entry, { term: "muu", sokId: "999" }],
  };
  const dict = readDictionary(source, map);
  assert.deepEqual(dict.missing, ["muu"]);
  const s = initial();
  s.preferences["s:juoma"] = "2";
  assert.equal(dictionaryChanges(s, dict).conflicts, 1);
  assert.equal(dictionaryChanges(s, dict).changes.preferences["s:juoma"], "2");
  const next = { ...s, ...dictionaryChanges(s, dict, true).changes };
  assert.equal(s.preferences["s:juoma"], "2");
  const state = merge(
    initial(),
    await readBackup(await backup(next)),
    "incoming",
  );
  const row = correctedReading({ raw: "juorna x12" }, state);
  assert.equal(row.selected, true);
  suggest(row, index, state.preferences, "", { shopping: true });
  assert.equal(row.id, milk.sokId);
  assert.equal(scanCount(12, row.id, state), 2);
  assert.equal(scanCount(13, row.id, state), 3);
  assert.equal(scanCount(12, "2", state), 12);
  assert.equal(scanCount(2, row.id, state), 2);
  assert.equal(
    correctedReading({ raw: "juorna", note: "Vaihtoehto" }, state).selected,
    false,
  );
  for (const invalid of [
    { piecesPerPack: 1 },
    { piecesPerPack: 1.5 },
    { sokId: "bad" },
    { corrections: ["__proto__"] },
  ]) {
    assert.throws(() =>
      readDictionary({ ...source, matches: [{ ...entry, ...invalid }] }, map),
    );
  }
  assert.throws(() => backup({ ...state, pieces: { bad: 2 } }));
});
test("Household goods and shopping synonyms use shopping mode, recipes keep food constraints", () => {
  const items = indexProducts([
    { name: "Shampoo", pack: "200 ml", sokId: "1", details: { food: false } },
    { name: "Juustoraaste", pack: "100 g", sokId: "2" },
  ]);
  const r = { term: "shampoo" };
  suggest(r, items, {});
  assert.equal(r.id, null);
  suggest(r, items, {}, "", { shopping: true });
  assert.equal(r.id, "1");
  const cheese = { term: "pitsajuusto" };
  suggest(cheese, items, {}, "", { shopping: true });
  assert.equal(cheese.id, "2");
});

import {
  aisle,
  sortedMeals,
  sectionOrder,
  recentQueries,
  copyWeek,
  transferMeal,
} from "../companion/views.mjs";
import { analyse } from "../companion/capture.mjs";
import { helpTopic } from "../companion/help.mjs";
import { validate } from "../companion/data.mjs";

test("Contextual instructions cover scans, shopping, recipes and the planner", () => {
  assert.equal(helpTopic("Tarkista tunnistus", 0), 2);
  assert.equal(helpTopic("Kauppatila", 1), 8);
  assert.equal(helpTopic("Tuo resepti linkistä", 3), 5);
  assert.equal(helpTopic("", 2), 6);
});
test("Departments use category paths, Finnish leaf labels and name fallbacks", () => {
  for (const [category, group] of [
    ["Lapset > Puurot", "Lapset"],
    ["Pakasteet / Marjat", "Pakasteet"],
    ["Maustetut rahkat", "Maito, munat ja rasvat"],
    ["Kahvit", "Kahvit, teet ja mehut"],
    ["Tuorepastat", "Valmisruoka"],
    ["Makaronit", "Pastat, riisit ja nuudelit"],
    ["Leivinpaperit", "Keittiö ja kattaus"],
    ["WC-paperi", "Kodinhoito ja taloustarvikkeet"],
    ["Porkkana", "Hedelmät ja vihannekset"],
    ["Mozzarella", "Juustot, tofut ja kasvipohjaiset"],
    ["Tortillat", "Texmex ja maailman makuja"],
    ["Shampoo", "Kosmetiikka ja hygienia"],
  ]) {
    assert.equal(aisle({ category, name: "Tuote" }), group, category);
  }
  assert.equal(aisle(null), "Tarkistettavat");
  assert.equal(
    aisle({ category: "Testi", name: "Banaani" }),
    "Hedelmät ja vihannekset",
  );
  assert.equal(aisle({ name: "Tuntematon" }), "Muut");
  const fish = "Kala ja merenelävät",
    meat = "Liha ja kasviproteiinit",
    fruit = "Hedelmät ja vihannekset";
  assert.deepEqual(sectionOrder([fish, fruit, meat], ["Liha ja kala", fish]), [
    meat,
    fish,
    fruit,
  ]);
  assert.deepEqual(sectionOrder([fish, fruit, meat]), [fruit, fish, meat]);
});
test("Appearance is validated and survives settings backup and merge", async () => {
  const state = { ...initial(), uiMode: "simple", theme: "white" };
  const data = await readBackup(await backup(state));
  assert.deepEqual(data, state);
  const local = { ...initial(), uiMode: "advanced", theme: "dark" };
  assert.equal(merge(local, data, "incoming").uiMode, "simple");
  assert.equal(merge(local, data, "local").uiMode, "advanced");
  assert.throws(() => backup({ ...state, uiMode: "broken" }));
  assert.throws(() => backup({ ...state, theme: "broken" }));
});
test("Aisles and recent queries preserve preferences, deduplicate and limit history", () => {
  assert.equal(aisle(milk), "Maito, munat ja rasvat");
  assert.equal(aisle({ name: "Tomaatti", category: "Pakaste" }), "Pakasteet");
  assert.deepEqual(
    sectionOrder(["Muut", "Tarkistettavat", "Liha"], ["Liha", "X"]),
    ["Tarkistettavat", "Liha", "Muut"],
  );
  assert.deepEqual(recentQueries(["a", "b", "c", "d", "e", "f"], " B "), [
    "B",
    "a",
    "c",
    "d",
    "e",
    "f",
  ]);
  assert.equal(recentQueries(["a", "b", "c", "d", "e", "f"], "g").length, 6);
});
test("Low light, low detail and contrast bounds in synthetic camera input", () => {
  const data = new Uint8ClampedArray(4 * 100 * 80);
  const info = analyse(data, 100, 80);
  assert.ok(info.dim && info.blur);
  assert.deepEqual(info.box, [0, 1, 0, 1]);
  data.fill(255);
  for (let y = 20; y < 60; y++)
    for (let x = 25; x < 75; x += 6) data[4 * (100 * y + x) + 1] = 45;
  const good = analyse(data, 100, 80);
  assert.ok(!good.dim && !good.blur);
  assert.ok(
    good.box[0] > 0 &&
      good.box[0] < 0.25 &&
      good.box[1] > 0.73 &&
      good.box[1] < 1,
  );
});
test("Meal sorting ranks complete values per serving and keeps unknown prices last", () => {
  const meals = [
    { g: { name: "a", timesAdded: 3 } },
    {
      g: {
        name: "b",
        servings: 2,
        protein: 7,
        known: 1,
        foods: 1,
        cents: 150,
        complete: true,
      },
    },
    {
      g: {
        name: "c",
        servings: 1,
        protein: 5,
        known: 1,
        foods: 1,
        cents: 100,
        complete: true,
      },
    },
  ];
  for (const [key, expected] of [
    ["price", "bca"],
    ["protein", "cba"],
    ["popular", "abc"],
  ])
    assert.equal(
      sortedMeals(meals, key, (g) => g)
        .map((r) => r.g.name)
        .join(""),
      expected,
    );
});
test("Meal moves and week copies are independent and preserve meal slots in sharing", () => {
  const days = monday(new Date(2026, 11, 30)),
    next = monday(new Date(2026, 11, 30), 1);
  const week = {
    [days[0]]: [
      {
        name: "Ateria",
        icon: "🍝",
        batches: 1,
        base: 1,
        servings: 1,
        slot: "lunch",
        parts: [productRow(milk, 1)],
      },
    ],
  };
  transferMeal(week, days[0], 0, days[1], true);
  transferMeal(week, days[1], 0, days[2], false);
  assert.equal(week[days[1]].length, 0);
  assert.ok(copyWeek(week, days, next));
  week[next[0]][0].parts[0].count = 2;
  assert.equal(week[days[0]][0].parts[0].count, 1);
  assert.equal(project({ week }, ["week"]).week[next[2]][0].slot, "lunch");
  assert.throws(() =>
    validate({
      ...initial(),
      week: { [days[0]]: [{ ...week[days[0]][0], slot: "x" }] },
    }),
  );
});
test("Shared collection merges per item and drops cleared names and unrelated keys", () => {
  const base = {
    house: {},
    list: { title: "Testi", items: [], groups: [], checked: [] },
  };
  const mine = structuredClone(base),
    other = structuredClone(base);
  mine.list.checked = ["1"];
  mine.list.collectedBy = { 1: "A" };
  other.list.checked = ["2"];
  other.list.collectedBy = { 2: "B" };
  const merged = reconcile(base, mine, other);
  assert.deepEqual(merged.list.collectedBy, { 1: "A", 2: "B" });
  assert.deepEqual(
    portable({ ...mine.list, collectedBy: { 1: "A", 2: "private" } })
      .collectedBy,
    { 1: "A" },
  );
  assert.equal(reconcile(mine, mine, base).list.collectedBy, undefined);
  assert.throws(() =>
    portable({ ...mine.list, collectedBy: { 1: "A".repeat(41) } }),
  );
});
