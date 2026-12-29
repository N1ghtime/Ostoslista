import { indexProducts, rank } from "../companion/shop.mjs";
import assert from "node:assert/strict";
const names = [
  "Vadelmajogurtti",
  "Rasvaton maito",
  "Omena",
  "Juusto",
  "Kevytmaito",
  "Kaurajuoma",
  "Kurkku",
  "Banaani",
  "Rahka",
  "Jauheliha",
];
for (const size of [10000, 100000]) {
  const products = Array.from({ length: size }, (_, i) => ({
    name: names[i % 10] + " " + i,
    brand: "Kauppa",
    pack: "500 g",
    sokId: String(i),
    prices: [{ store: "Testi", cents: 100 + (i % 300) }],
  }));
  const start = performance.now(),
    index = indexProducts(products),
    ms = performance.now() - start;
  // Compare bounded pages to full stable sorting outside the timed samples.
  if (size === 10000)
    for (const query of ["", "a", "maito", "banaami"]) {
      const all = rank(index, query, { store: "Testi", limit: Infinity });
      for (const limit of [1, 41, 128])
        assert.deepEqual(
          rank(index, query, { store: "Testi", limit }),
          all.slice(0, limit),
        );
    }
  const times = [];
  for (let i = 0; i < 4; i++)
    for (const query of [
      "",
      "a",
      "maito",
      "rasvaton maito",
      "juusto",
      "banaani",
      "jauhelih",
      "banaami",
      "ei_osumaa",
      "kaurajuoma",
    ]) {
      const t = performance.now(),
        items = rank(index, query, { store: "Testi", limit: 41 });
      if (i) times.push(performance.now() - t);
      assert.equal(items.length, query === "ei_osumaa" ? 0 : 41);
      if (query === "banaami")
        assert.ok(items.every((p) => p.name.startsWith("Banaani")));
    }
  times.sort((a, b) => a - b);
  console.log(
    size,
    "index",
    Math.round(ms),
    "ms, search p50/p95/max ms",
    ...[0.5, 0.95, 1].map((p) =>
      Math.round(times[Math.ceil(p * times.length) - 1]),
    ),
  );
}
