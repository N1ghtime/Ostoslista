// Read only the chosen purchase CSV. No file is ever extracted to disk.
import { zipEntries } from "./zip.mjs";
import { check, historyRows } from "./data.mjs";
import { lower } from "./shop.mjs";
const targets = new Map([
  [
    "sok-gdpr-report/e_commerce/s-kaupat-ruoan-verkkokauppa-tilaushistoria.csv",
    "Verkkokauppa",
  ],
  ["sok-gdpr-report/bonus_data/Ostot-raportti.csv", "Ostot ja EAN-koodit"],
]);
export async function zipSources(file) {
  const entries = await zipEntries(file, (name) => targets.has(name));
  check(entries.length, "Ostohistoriaa ei löytynyt.");
  return entries.map(({ name, read }) => ({
    title: targets.get(name),
    read: async () => purchaseHistory(await read()),
  }));
}
// Quoted fields can contain line breaks, delimiters and escaped quotes.
function scan(text, visit) {
  let cell = "",
    cells = [],
    quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === ";" || c === "\n")) {
      cells.push(cell.trim());
      cell = "";
      if (c === "\n") {
        visit(cells);
        cells = [];
      }
    } else cell += c;
  }
  check(!quoted);
}
export function purchaseHistory(text) {
  const head = lower(text.split("\n", 1)[0]);
  if (!/ostoskori|ean-koodi/.test(head)) return historyRows(text);
  const results = new Map();
  let fields, event;
  function add(name, n, ean = "", unit = "") {
    if (
      !name ||
      name.length > 512 ||
      !n ||
      n < 0 ||
      /^(nouto\b|keräily(maksu)?\b|toimitus(maksu)?\b|kuljetus(maksu)?\b|pantti\b|alennus\b)/i.test(
        name,
      )
    )
      return;
    ean = /^(?:\d{8}|\d{12,14})$/.test(ean) ? ean : "";
    const key = ean || lower(name);
    const rec = results.get(key) || {
      name,
      ean,
      count: 1,
      frequency: 0,
      weight: unit === "KG" || !Number.isInteger(n),
    };
    rec.frequency++;
    if (event) (rec.events ||= []).push(event);
    results.set(key, rec);
  }
  scan(text, (cells) => {
    if (!fields) {
      fields = cells.map(lower);
      return;
    }
    const get = (k) => cells[fields.indexOf(k)] || "";
    const date = get("päivämäärä") || get("toimitus pvm").slice(0, 10);
    const cents = (k) => {
      const t = get(k).trim().replace(",", ".");
      return /^-?\d{1,6}(?:\.\d+)?$/.test(t) ? Math.round(+t * 100) : undefined;
    };
    event =
      /^\d{4}-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().startsWith(date)
        ? {
            date,
            paid: cents("ostot €"),
            unit: cents("yksikköhinta € verollinen"),
          }
        : null;
    if (fields.includes("ostoskori")) {
      for (const part of get("ostoskori").split("|")) {
        const m = part
          .trim()
          .match(
            /^(.+?)\s+(\d+(?:[.,]\d+)?)\s+(KPL|KG)\s+\d+(?:[.,]\d+)?\s*€$/i,
          );
        if (m) add(m[1], Number(m[2].replace(",", ".")), "", m[3]);
      }
    } else
      add(
        get("tuotenimi"),
        Number(get("ostetut tuotteet (paino/kpl)").replace(",", ".")),
        get("ean-koodi"),
      );
  });
  return [...results.values()].sort((a, b) => b.frequency - a.frequency);
}
