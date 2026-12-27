import {
  tokens,
  net,
  price,
  lower,
  totals,
  nutrition,
  required,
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
// Only compare sizes for products the user explicitly accepted as substitutes.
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
export function pools(list, map) {
  const pending = new Set(totals(list, map).pending),
    groups = new Map();
  for (const g of list.groups)
    for (const r of g.parts) {
      if (r.status !== "buy" || r.explicit || pending.has(r)) continue;
      const usage = required(r, g);
      if (!usage || !["ml", "g"].includes(usage.unit)) continue;
      const pool = groups.get(r.id) || {
        id: r.id,
        amount: 0,
        unit: usage.unit,
        rows: [],
        term: r.term,
      };
      pool.rows.push(r);
      pool.amount += usage.amount;
      groups.set(r.id, pool);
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
