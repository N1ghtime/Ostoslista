import { available, lower, price, net } from "./shop.mjs";
import { check } from "./data.mjs";
export const historyKey = (row) => row.ean || lower(row.name);
export function personal(history, products, mappings = {}) {
  const byCode = new Map(),
    byId = new Map(),
    frequency = new Map();
  for (const p of products) {
    if (!available(p)) continue;
    byId.set(p.sokId, p);
    if (p.ean) byCode.set(p.ean, byCode.has(p.ean) ? null : p);
  }
  const rows = history
    .map((row) => {
      const linked = byId.get(mappings[historyKey(row)]);
      const product = linked || byCode.get(row.ean);
      if (product)
        frequency.set(
          product.sokId,
          (frequency.get(product.sokId) || 0) + (row.frequency || 1),
        );
      return {
        row,
        product,
        manual: !!linked,
        conflict: byCode.get(row.ean) === null && !linked,
      };
    })
    .sort((a, b) => (b.row.frequency || 1) - (a.row.frequency || 1));
  return { rows, frequency, matched: rows.filter((r) => r.product).length };
}
// Treat saved HTML as inert data. Never load scripts, images or links from it.
export function savedProduct(html, expected) {
  check(html.length <= 8000000);
  const json = html.match(
    /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script\s*>/i,
  )?.[1];
  check(json, "Tuotetietoja ei löytynyt. Tallenna tuotesivu HTML-muodossa.");
  const tree = JSON.parse(json),
    found = new Map(),
    todo = [tree];
  while (todo.length) {
    const o = todo.pop();
    if (!o || typeof o !== "object") continue;
    if (
      o.__typename === "Product" &&
      /^\d{1,18}$/.test(o.sokId) &&
      /^(?:\d{8}|\d{12,14})$/.test(o.ean) &&
      o.name &&
      (!expected || expected === o.ean)
    )
      found.set(o.sokId + "-" + o.ean, o);
    else
      for (const child of Object.values(o))
        if (child && typeof child === "object") todo.push(child);
  }
  check(
    found.size === 1,
    "Tarkista viivakoodi. Sivulta ei löytynyt yhtä yksiselitteistä tuotetta.",
  );
  const o = [...found.values()][0];
  check(
    o.basicQuantityUnit === "KPL" && (!o.priceUnit || o.priceUnit === "KPL"),
    "Vain kappaleittain myytäviä tuotteita voi lisätä.",
  );
  const result = {
    name: o.name,
    sokId: String(o.sokId),
    ean: String(o.ean),
    pack: o.name.match(/\d+(?:[,.]\d+)?\s*(kg|g|l|ml|kpl)\b/i)?.[0] || "1 kpl",
  };
  if (o.brandName) result.brand = o.brandName;
  if (o.pricing?.currentPrice > 0 && o.storeId)
    result.observation = {
      store: String(o.storeId),
      cents: Math.round(o.pricing.currentPrice * 100),
    };
  return result;
}
export function activity(s, index) {
  const stats = personal(
    s.history,
    index.map((e) => e.p),
    s.links,
  );
  for (const entry of index) {
    const id = entry.p.sokId;
    entry.frequency = stats.frequency.get(id) || 0;
    entry.favorite = (s.favorites || []).includes(id);
  }
  return stats;
}
export function cost(cart, map, store) {
  let cents = 0,
    known = 0;
  for (const v of cart.lines) {
    const a = price(map.get(v.id), store);
    if (a && a.available !== false) {
      known++;
      cents += a.cents * v.count;
    }
  }
  return {
    cents,
    known,
    complete: known === cart.lines.length && !cart.pending.length,
  };
}
export function inspectProducts(products, store, now = Date.now()) {
  const counts = new Map();
  for (const p of products)
    if (p.ean) counts.set(p.ean, (counts.get(p.ean) || 0) + 1);
  return {
    all: () => true,
    missing: (p) => !p.ean,
    duplicates: (p) => counts.get(p.ean) > 1,
    stale: (p) =>
      !price(p, store) ||
      now - Date.parse(price(p, store).observed) > 30 * 86400000,
    incomplete: (p) => !p.imageRef || !p.details?.nutrition || !net(p),
    inactive: (p) => !available(p),
  };
}
