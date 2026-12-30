import { quantity, spellingKey } from "./handwriting.mjs";
export const fold = (s) => s.toLowerCase().replace(/[^a-zäöå]/g, "");
export function similarity(a, b) {
  const row = new Array(b.length + 1).fill(0);
  for (const x of a) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = x === b[j - 1] ? prev + 1 : Math.max(row[j], row[j - 1]);
      prev = old;
    }
  }
  return (2 * row[b.length]) / (a.length + b.length);
}
export const headers = [
  "MAITO",
  "HEVI",
  "LIHA",
  "TEOLLINEN",
  "LAPSET",
  "PAKASTE",
  "RUOAT",
  "RYHMÄT",
  "ATERIAT",
  "PAKASTEET",
  "KUIVAT",
  "JUOMAT",
  "KALA JA LIHA",
  "LEIPÄTUOTTEET",
  "KODINHOITO",
  "HYGIENIA",
  "HERKUT",
  "MAUSTEET",
  "PAKASTIMET",
  "MUUT",
];

// Headings bias uncertain readings without excluding products in other columns.
const departments = {
  HEVI: "avokado banaani chili herkkusieni jääsalaatti kiivi kirsikkatomaatti kurkku mandariini omena paprika persimon peruna porkkana päärynä salaatti sipuli tomaatti valkosipuli viinirypäle",
  MAITO:
    "cremefraiche jogurtti jugurtti juusto kauramaito kerma koskenlaskija maito maitorahka margariini mozzarella piimä pitsajuusto voi",
  LIHA: "broileri jauheliha kana kanafilee kinkku lohi makkara nakit possupötkö",
  TEOLLINEN:
    "ananas currymauste fajitamauste hilseshampoo ikaffe juustodippi kurkuma leipä leivinjauhe leivinpaperi makaroni paprikamauste pennepasta pesto pitsajauho riisi salsa suola talouspaperi tomaattipyree tortilla wc-paperi öljy",
  LAPSET:
    "hedelmäsose housuvaipat lastenateria maissinaksut naksut purkka purkkisuolaset purukumi pussipuurot suolaset teippivaipat vaipat",
  PAKASTE: "jäätelö kalapuikot kebab mustikat pakastemarjat",
};
const normalize = (s) => fold(s.normalize("NFD").replace(/\p{M}/gu, ""));
const aliases = new Map([
  ["turkkilainen jugu", "turkkilainen jogurtti"],
  ["turkkilainen jugurtti", "turkkilainen jogurtti"],
  ["housuvaippa", "housuvaipat"],
  ["konetiskitbl", "konetiskitabletit"],
]);
function candidates(b, words, section) {
  const local = new Set(departments[section]?.split(" "));
  const readings = [
    ...new Set(
      b.variants
        .map((s) => normalize(spellingKey(s).replace(/[x×]$/i, "")))
        .filter((t) => t.length >= 2),
    ),
  ];
  const best = new Map();
  for (const w of [...words, ...aliases.keys()]) {
    const target = normalize(w),
      name = aliases.get(w) || w;
    let score = 0;
    for (const text of readings) {
      const value = similarity(target, text);
      score = Math.max(score, value);
      if (target.includes("ff") && text.includes("tt"))
        score = Math.max(
          score,
          similarity(target, text.replace("tt", "ff")) - 0.04,
        );
    }
    const boost = local.has(name) && score < 1 ? 0.085 : 0;
    best.set(name, Math.max(best.get(name) || 0, score + boost));
  }
  return [...best].sort((a, b) => b[1] - a[1]);
}
function heading(t) {
  const score = (h) =>
    Math.max(
      ...t.variants.map(
        (v) =>
          similarity(fold(v), fold(h)) -
          0.03 * Math.abs(fold(v).length - fold(h).length),
      ),
    );
  return headers
    .slice()
    .sort((x, y) => score(y) - score(x) || x.length - y.length)[0];
}
function column(b, titles) {
  const distance = (t) => Math.abs(t.x - b.x);
  return titles
    .filter((t) => t.y <= b.y && t.x <= b.x + Math.max(b.h * 2.35, b.w * 0.45))
    .sort((a, c) => distance(a) - distance(c) || c.y - a.y)[0]?.section;
}
const digit = /^[x×]?\s*\d{1,3}\s*[x×]?$/i;
function quantities(rows) {
  const result = new Map();
  for (const t of rows.flatMap((t) => t.parts || [t])) {
    if (t.w > 2.4 * t.h) continue;
    const padded = (t.digits || []).map((s) =>
      s.replace(/^[|ilI](?=\d[x×]$)/i, "1").replace(/\.$/, ""),
    );
    const marks = [...t.variants.slice(0, 2), ...padded].filter((v) =>
      digit.test(v),
    );
    if (!marks.length) continue;
    const mark =
      padded.length === 2 && padded[0] === padded[1] && digit.test(padded[0])
        ? padded[0]
        : marks[0];
    const distance = (b) =>
      Math.abs(t.y + t.h / 2 - b.y - b.h / 2) / b.h +
      (Math.abs(t.x - b.x - b.w) / b.h) * 0.19;
    const parent = rows
      .filter((b) => {
        const dx = (t.x - b.x - b.w) / b.h,
          dy = (t.y + t.h / 2 - b.y - b.h / 2) / b.h;
        return (
          b !== t &&
          !b.parts &&
          b.variants.some((v) => fold(v).length >= 2) &&
          t.h >= b.h * 0.45 &&
          dx >= -1 &&
          dx <= 2.1 &&
          dy >= (/^x/i.test(mark) ? -1.08 : -0.6) &&
          dy <= 0.58
        );
      })
      .sort((a, b) => distance(a) - distance(b))[0];
    if (parent) result.set(parent, mark);
  }
  return result;
}
export function resolveRows(rows, titles, words, width) {
  const sections = titles.map((t) => ({ ...t, section: heading(t) })),
    numbers = quantities(rows.filter((b) => !titles.includes(b)));
  const mixed = sections.some((t) => departments[t.section]);
  const out = [],
    medianHeight = rows.map((b) => b.h).sort((a, b) => a - b)[
      Math.floor(rows.length / 2)
    ];
  for (const b of rows) {
    if (
      titles.includes(b) ||
      b.parts ||
      b.h < 12 ||
      (titles.length >= 2 && b.y + b.h < titles[0].y)
    )
      continue;
    const raw = b.variants.find((t) => fold(t).length >= 2);
    if (
      !raw ||
      (b.w <= 2.4 * b.h && b.variants.slice(0, 2).some((v) => digit.test(v)))
    )
      continue;
    const section = column(b, sections);
    const note =
      mixed && ["RUOAT", "ATERIAT"].includes(section)
        ? "Ateriamuistio"
        : b.variants.some(
              (v) =>
                /^\s*\(?tai\b/i.test(v) ||
                /^t.{0,3}miniluumu/i.test(normalize(v)),
            )
          ? "Vaihtoehto"
          : "";
    const [[word, score], [, second]] = candidates(b, words, section);
    const neighbor =
      numbers.get(b) ||
      b.raised?.find((v) => /^x\d+$/i.test(v)) ||
      b.suffix?.map((v) => v.replace(/\$/g, "")).find((v) => /^x\d+$/i.test(v));
    const count = quantity(
      b.variants.filter((v) => fold(v).length >= fold(raw).length * 0.55),
      neighbor,
    );

    const long = normalize(word).length >= 8;
    const prefix =
      long && normalize(raw).startsWith(normalize(word).slice(0, 6));
    let confident =
      (score >= 0.73 && score - second >= 0.05) ||
      (long && score >= 0.71 && score - second >= 0.12) ||
      (long && score >= 0.77 && score - second >= 0.025) ||
      (prefix && score > 0.78 && score > second);
    if (
      (b.h < medianHeight * 0.65 ||
        b.w > b.h * 1.65 * normalize(word).length) &&
      score < 0.9
    )
      confident = false;

    let name = confident ? word : spellingKey(raw) || raw;
    if (
      section === "LAPSET" &&
      b.variants.some((v) => /^\S+n\s+pur[kt]{1,3}[ae]?$/i.test(v))
    ) {
      name = "lasten purukumi";
      confident = true;
    }
    const uncertain =
      count === 1 &&
      (b.variants.some(
        (v) =>
          /[^?]\?\s*\.?$/.test(v) && fold(v).length >= fold(raw).length * 0.8,
      ) ||
        b.variants.filter((v) => /['"]\.$/.test(v)).length >= 2);
    out.push({
      box: { x: b.x, y: b.y, w: b.w, h: b.h },
      section,
      raw,
      name: note ? raw : name,
      count,
      selected: !note && !uncertain && confident && b.x + b.w < width - 2,
      note: note || (uncertain ? "Epävarma merkintä" : ""),
    });
  }
  // A detector may split one word into overlapping fragments. Keep the
  // longer reading only when both fragments independently resolve to it.
  return out.filter(
    (r) =>
      !r.selected ||
      !out.some(
        (other) =>
          other.selected &&
          other.name === r.name &&
          other.box.w > r.box.w &&
          Math.abs(other.box.y - r.box.y) < 0.6 * r.box.h &&
          other.box.x < r.box.x + r.box.w &&
          r.box.x < other.box.x + other.box.w,
      ),
  );
}
