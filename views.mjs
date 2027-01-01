import { departments } from "./departments.mjs";
export { aisle } from "./departments.mjs";

// Keep the relative positions of departments arranged before the split.
const previous = new Map([
  [
    "Koti ja hygienia",
    [
      "Kodinhoito ja taloustarvikkeet",
      "Keittiö ja kattaus",
      "Kosmetiikka ja hygienia",
    ],
  ],
  ["Juomat", ["Alkoholi- ja virvoitusjuomat", "Kahvit, teet ja mehut"]],
  ["Leipä ja leivonnaiset", ["Leivät ja leivonnaiset"]],
  [
    "Maito, munat ja juusto",
    ["Maito, munat ja rasvat", "Juustot, tofut ja kasvipohjaiset"],
  ],
  ["Liha ja kala", ["Liha ja kasviproteiinit", "Kala ja merenelävät"]],
  [
    "Kuivatuotteet",
    [
      "Kuivatuotteet ja leivonta",
      "Pastat, riisit ja nuudelit",
      "Hillot ja säilykkeet",
      "Öljyt, maustaminen ja kastikkeet",
    ],
  ],
]);
export function expandOrder(order = []) {
  return order.flatMap((k) => previous.get(k) || [k]);
}
export const money = (cents) =>
  (cents / 100).toLocaleString("fi", { style: "currency", currency: "EUR" });
export function sectionOrder(keys, order = []) {
  return [
    ...new Set([
      "Tarkistettavat",
      ...expandOrder(order),
      ...departments,
      ...keys.filter((k) => k !== "Ateriat ja ryhmät"),
      "Ateriat ja ryhmät",
    ]),
  ].filter((k) => keys.includes(k));
}
export function recentQueries(old, text) {
  const value = text.trim().slice(0, 80);
  return value
    ? [
        value,
        ...old.filter((t) => t.toLowerCase() !== value.toLowerCase()),
      ].slice(0, 6)
    : old;
}
export function transferMeal(week, day, i, to, copy) {
  const source = week[day][i];
  if (!copy && day === to) return;
  (week[to] ??= []).push(structuredClone(source));
  if (!copy) week[day].splice(i, 1);
}
export function copyWeek(week, from, to) {
  const entries = from.map((d) => structuredClone(week[d] || []));
  if (!entries.some((group) => group.length)) return false;
  to.forEach((d, i) => (week[d] = entries[i]));
  return true;
}
export function sortedMeals(matches, sort, score) {
  if (!sort) return matches;
  function key(g) {
    if (sort === "minutes") return g.minutes || Infinity;
    if (sort === "popular") return -(g.timesAdded || 0);
    if (sort === "recent") return -(g.cookedAt || 0);
    const m = score(g);
    if (sort === "price")
      return m.complete && m.cents ? m.cents / m.servings : Infinity;
    return m.known && m.known === m.foods ? -m.protein / m.servings : Infinity;
  }
  return matches
    .map((r) => [r, key(r.g)])
    .sort((a, b) => a[1] - b[1])
    .map(([r]) => r);
}
