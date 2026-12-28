import {
  tokens,
  suggest,
  productRow,
  purchase,
  net,
  price,
  lower,
  totals,
  nutrition,
  available,
} from "./shop.mjs";
import { cost } from "./personal.mjs";
import { check, blankList } from "./data.mjs";

export const strategies = {
  waste: "Vähiten hävikkiä",
  price: "Halvin hinta",
  favorite: "Suosi omia valintoja",
  few: "Vähiten pakkauksia",
};
// Unbounded knapsack over whole package sizes, compressed by their GCD.
// Compare confirmed products, equivalent sizes and explicit substitutions only.
export function optimize(need, choices, mode, store, preferred = []) {
  const options = choices
    .map((p) => ({ p, size: net(p), quote: price(p, store) }))
    .filter(
      ({ p, size, quote }) =>
        available(p) &&
        size?.unit === need.unit &&
        Number.isSafeInteger(size.amount) &&
        size.amount > 0 &&
        quote?.available !== false &&
        (mode !== "price" || quote?.cents),
    );
  if (!options.length || !Number.isFinite(need.amount) || need.amount <= 0)
    return null;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const unit = options.reduce((n, x) => gcd(n, x.size.amount), 0);
  const target = Math.ceil(need.amount / unit - 1e-10);
  const stop = target + Math.max(...options.map((x) => x.size.amount / unit));
  check(
    stop <= 100000 && stop * options.length <= 1000000,
    "Valitse vähemmän vaihtoehtoja tai pienempi määrä.",
  );
  const best = [{ n: 0, cents: 0, other: 0, units: 0 }];
  function better(a, b) {
    if (!b) return true;
    const keys = {
      waste: ["units", "n", "cents"],
      price: ["cents", "units", "n"],
      favorite: ["other", "units", "n", "cents"],
      few: ["n", "units", "cents"],
    }[mode];
    for (const k of keys) if (a[k] !== b[k]) return a[k] < b[k];
    return false;
  }
  let win;
  for (let i = 0; i < target; i++) {
    const prev = best[i];
    if (!prev) continue;
    for (const { p, size, quote } of options) {
      const units = i + size.amount / unit;
      const next = {
        units,
        p,
        prev,
        n: prev.n + 1,
        cents: prev.cents + (quote?.cents ?? Infinity),
        other: prev.other + (preferred.includes(p.sokId) ? 0 : size.amount),
      };
      if (units >= target) {
        if (better(next, win)) win = next;
      } else if (better(next, best[units])) best[units] = next;
    }
  }
  if (!win) return null;
  const result = new Map();
  for (let it = win; it.p; it = it.prev) {
    const id = it.p.sokId;
    result.set(id, (result.get(id) || 0) + 1);
  }
  return {
    packs: Array.from(result, ([id, count]) => ({ id, count })),
    extra: win.units * unit - need.amount,
    cents: win.cents,
  };
}
// An exact product identity apart from the printed size is much stricter
// than a shopping category. Never infer substitutes just from a brand.
export function sizeFamily(p) {
  const size = net(p);
  if (!size || !p.brand || !p.name) return "id:" + p.sokId;
  const name = lower(p.name)
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|g|ml|dl|l|kpl)\b/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const flags = [...(p.details?.claims || [])].sort();
  return JSON.stringify([
    lower(p.brand),
    name,
    size.unit,
    p.category || "",
    flags,
    !!p.details?.organic,
  ]);
}
export function pools(list, map, combineBrands = false) {
  const pending = new Set(totals(list, map).pending),
    groups = new Map();
  for (const g of list.groups)
    for (const r of g.parts) {
      if (r.status !== "buy" || r.explicit || pending.has(r)) continue;
      const usage = purchase(r, g, map.get(r.id))?.usage;
      if (
        !usage ||
        !["ml", "g", "kpl"].includes(usage.unit) ||
        net(map.get(r.id))?.unit !== usage.unit
      )
        continue;
      const term = normalized(r.term);
      const key =
        combineBrands && term
          ? JSON.stringify(["ingredient", term, usage.unit])
          : sizeFamily(map.get(r.id));
      const pool = groups.get(key) || {
        key,
        sources: new Set(),
        ids: new Set(),
        families: new Set(),
        id: r.id,
        amount: 0,
        unit: usage.unit,
        rows: [],
        term: r.term,
      };
      pool.rows.push(r);
      pool.sources.add(g.name);
      pool.ids.add(r.id);
      pool.families.add(sizeFamily(map.get(r.id)));
      pool.amount += usage.amount;
      groups.set(key, pool);
    }
  return [...groups.values()];
}
export function monday(date = new Date(), shift = 0) {
  const d = new Date(date);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7 * shift);
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(d);
    day.setDate(d.getDate() + i);
    return [
      day.getFullYear(),
      String(day.getMonth() + 1).padStart(2, "0"),
      String(day.getDate()).padStart(2, "0"),
    ].join("-");
  });
}
export function planList(week, days, pantry = [], label = "Viikon ostokset") {
  const out = blankList(label);
  out.groups = days.flatMap((day) => structuredClone(week[day] || []));
  const stocked = new Set(
    pantry.filter((r) => r.have > 0 && r.home).map((r) => r.id),
  );
  for (const g of out.groups)
    for (const row of g.parts)
      if (row.status === "buy" && stocked.has(row.id)) row.status = "home";
  return out;
}
export function summary(list, map, store) {
  const cart = totals(list, map),
    budget = cost(cart, map, store);
  const info = {
    ...budget,
    pending: cart.pending.length,
    servings: 0,
    kcal: 0,
    energy: 0,
    protein: 0,
    known: 0,
    foods: 0,
  };
  for (const g of list.groups) {
    info.servings += g.servings * g.batches;
    const n = nutrition(g, map);
    for (const k of ["protein", "known", "kcal", "energy", "foods"])
      info[k] += n[k];
  }
  return info;
}
export function mealCopy(group, servings) {
  const g = structuredClone(group);
  g.batches = 1;
  if (servings !== g.servings) {
    for (const r of g.parts)
      if (r.explicit) {
        const count = Math.ceil((r.count * servings) / g.servings);
        check(count <= 999, "Tarkista annosmäärä.");
        r.count = count;
      }
    g.servings = servings;
  }
  return g;
}

export function applyPlans(list, entries, map) {
  const counts = new Map(),
    rows = new Set();
  const actual = new Set(pools(list, map).flatMap((p) => p.rows));
  for (const { pool, plan } of entries) {
    check(plan?.packs?.length, "Valitse pakkaukset ensin.");
    let supplied = 0;
    for (const row of pool.rows) {
      check(actual.has(row) && !rows.has(row), "Avaa optimointi uudelleen.");
      rows.add(row);
    }
    for (const { id, count } of plan.packs) {
      const size = net(map.get(id));
      check(
        available(map.get(id)) &&
          size?.unit === pool.unit &&
          Number.isInteger(count) &&
          count > 0,
      );
      supplied += size.amount * count;
      counts.set(id, (counts.get(id) || 0) + count);
    }
    check(supplied + 1e-8 >= pool.amount, "Pakkausten määrä ei riitä.");
  }
  for (const [id, count] of counts) {
    const existing = list.items
      .filter((r) => r.id === id && r.status === "buy")
      .reduce((n, r) => n + r.count, 0);
    check(existing + count <= 999, "Tarkista pakkausmäärä.");
  }
  for (const row of rows) row.status = "omit";
  for (const [id, count] of counts)
    list.items.push(productRow(map.get(id), count));
  list.groups = list.groups.filter(
    (g) =>
      !g.parts.some((r) => rows.has(r)) ||
      g.parts.some((r) => r.status !== "omit"),
  );
}

export const commonStaples = [
  "Vesi",
  "Suola",
  "Mustapippuri",
  "Valkopippuri",
  "Sokeri",
  "Vehnäjauho",
  "Öljy",
  "Rypsiöljy",
  "Oliiviöljy",
  "Voi",
  "Paprikajauhe",
  "Curry",
  "Basilika",
  "Timjami",
  "Oregano",
  "Maustepippuri",
];
const normalized = (t) => tokens(t).join(" ");
export function stocked(r, state) {
  const term = normalized(r.term);
  return (
    !!term &&
    ((state.staples || []).some((t) => normalized(t) === term) ||
      !!(
        r.id &&
        r.confirmed &&
        state.pantry?.some((p) => p.id === r.id && p.home && p.have > 0)
      ))
  );
}
export function prepareIngredient(r, index, state) {
  if (
    r.hi &&
    r.hi >= r.amount &&
    r.unit === "kpl" &&
    Number.isInteger(r.hi) &&
    r.choices?.length === 1 &&
    !r.conditional &&
    !/[+]/.test(r.raw)
  ) {
    r.amount = r.hi;
    r.round = true;
    r.decision = false;
    r.usedUpper = true;
  }
  suggest(r, index, state.preferences, state.store);
  if (r.status === "buy" && stocked(r, state)) r.status = "home";
  return r;
}

export function duplicateMeal(group, templates) {
  const signature = (g) =>
    g.parts
      .map((r) => lower(r.raw))
      .sort()
      .join("|");
  const signatureOfNew = signature(group);
  return templates.find(
    (g) =>
      (group.url && g.url === group.url) ||
      lower(g.name) === lower(group.name) ||
      (group.parts.length > 1 && signature(g) === signatureOfNew),
  );
}
export function meals(
  templates,
  state,
  {
    query = "",
    category = "",
    mode = "",
    today = Date.now(),
    map = new Map(),
  } = {},
) {
  const words = lower(query)
    .split(/[\s,]+/)
    .filter(Boolean);
  const result = [];
  for (const g of templates) {
    if (
      (category && category !== g.category) ||
      (mode === "favorite" && !g.favorite) ||
      (mode === "recent" && !g.cookedAt) ||
      (mode === "ideas" && g.draft)
    )
      continue;
    const rows = g.parts.filter((r) => r.status !== "omit");
    const have = rows.filter(
      (r) =>
        r.status === "home" ||
        stocked(r, state) ||
        state.pantry?.some((p) => p.id === r.id && p.have > 0),
    ).length;
    if (mode === "pantry" && !have) continue;
    const terms = [
      g.name,
      g.category || "",
      ...rows.flatMap((r) => [r.term, map.get(r.id)?.name || ""]),
    ].join(" ");
    const hay = lower(terms) + " " + normalized(terms);
    if (
      !words.every(
        (w) =>
          hay.includes(w) || (normalized(w) && hay.includes(normalized(w))),
      )
    )
      continue;
    const recent = g.cookedAt
      ? Math.max(0, 1 - (today - g.cookedAt) / 604800000)
      : 0;
    result.push({
      g,
      have,
      total: rows.length,
      score: have / (rows.length || 1) + (g.favorite ? 0.15 : 0) - recent,
    });
  }
  if (mode === "recent") result.sort((a, b) => b.g.cookedAt - a.g.cookedAt);
  if (mode === "ideas" || mode === "pantry")
    result.sort((a, b) => b.score - a.score);
  return result;
}
