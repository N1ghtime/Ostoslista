// Coarse aisles for imports with a mixture of leaf categories and bare names.
const aisles = [
  ["Pakasteet", /pakast|jäätelö/],
  ["Lapset", /vaippa|lastenruo|lastenater|vauva/],
  [
    "Koti ja hygienia",
    /pesuaine|paperi|shampoo|saippua|hammastahna|siivous|talouspussi/,
  ],
  ["Juomat", /mehu|limsa|kivennäis|virvoitus|olut|juomat/],
  ["Leipä ja leivonnaiset", /leivonnais|leipä|rieska|sämpyl|pulla/],
  [
    "Maito, munat ja juusto",
    /maito|kerma|juusto|jogurt|rahka|piimä|kaurajuoma|kananmun|voi$|margariini/,
  ],
  [
    "Liha ja kala",
    /kala|lohi|liha|kana[n ]|broileri|leikkel|kinkku|makkara|nakki|possun/,
  ],
  [
    "Kuivatuotteet",
    /riisi|makaron|mauste|jauho|tortilla|säilyke|pasta|kastike|kahvi|murska|pyree/,
  ],
  [
    "Hedelmät ja vihannekset",
    /hedelm|vihanne|juure|marja|tomaatti|kurkku|avokado|porkkana|sipuli|salaatti|omena|banaani|kiivi|paprika|chili|sieni|peruna|rypäle|klementiini/,
  ],
];
export function aisle(p) {
  if (!p) return "Tarkistettavat";
  for (const field of [p.category, p.name]) {
    const hit = field && aisles.find(([, re]) => re.test(field.toLowerCase()));
    if (hit) return hit[0];
  }
  return p.category || "Muut";
}
export const money = (cents) =>
  (cents / 100).toLocaleString("fi", { style: "currency", currency: "EUR" });
export function sectionOrder(keys, order = []) {
  return [
    ...new Set(["Tarkistettavat", ...order, ...keys, "Ateriat ja ryhmät"]),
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
