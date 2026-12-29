// Read only the chosen purchase CSV. No file is ever extracted to disk.
import { check, historyRows } from "./data.mjs";
import { lower } from "./shop.mjs";
const targets = new Map([
  [
    "sok-gdpr-report/e_commerce/s-kaupat-ruoan-verkkokauppa-tilaushistoria.csv",
    "Verkkokauppa",
  ],
  ["sok-gdpr-report/bonus_data/Ostot-raportti.csv", "Ostot ja EAN-koodit"],
]);
async function bytes(blob, offset, length) {
  check(offset >= 0 && length >= 0 && offset + length <= blob.size);
  return new DataView(await blob.slice(offset, offset + length).arrayBuffer());
}
const decoder = new TextDecoder("utf-8", { fatal: true });
function checksum(data) {
  let crc = -1;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}
async function readEntry(file, start, method, size, compressed, crc, name) {
  check(
    [0, 8].includes(method) &&
      size <= 32 * 1024 * 1024 &&
      compressed <= 32 * 1024 * 1024,
  );
  const head = await bytes(file, start, 30);
  check(
    head.getUint32(0, true) === 0x04034b50 &&
      head.getUint16(8, true) === method,
  );
  const length = head.getUint16(26, true);
  check(decoder.decode(await bytes(file, start + 30, length)) === name);
  const offset = start + 30 + length + head.getUint16(28, true);
  let stream = file.slice(offset, offset + compressed).stream();
  if (method === 8)
    stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader(),
    out = new Uint8Array(size);
  let n = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (n + value.length > size) {
      await reader.cancel();
      throw Error("Virheellinen koko.");
    }
    out.set(value, n);
    n += value.length;
  }
  check(n === size && checksum(out) === crc, "Virheellinen ZIP-tiedosto.");
  return decoder.decode(out);
}
export async function zipSources(file) {
  const offset = Math.max(0, file.size - 65557),
    tail = await bytes(file, offset, file.size - offset);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  check(
    end >= 0 && tail.getUint16(end + 4, true) === 0,
    "ZIP-muotoa ei tueta.",
  );
  const count = tail.getUint16(end + 10, true),
    length = tail.getUint32(end + 12, true);
  check(count < 5000 && length < 4000000);
  const dir = await bytes(file, tail.getUint32(end + 16, true), length),
    found = [];
  let i = 0;
  for (let j = 0; j < count; j++) {
    check(dir.getUint32(i, true) === 0x02014b50);
    const n = dir.getUint16(i + 28, true),
      name = new TextDecoder().decode(new Uint8Array(dir.buffer, i + 46, n));
    if (targets.has(name)) {
      check(!(dir.getUint16(i + 8, true) & 1));
      const args = [
        dir.getUint32(i + 42, true),
        dir.getUint16(i + 10, true),
        dir.getUint32(i + 24, true),
        dir.getUint32(i + 20, true),
        dir.getUint32(i + 16, true),
      ];
      found.push({
        title: targets.get(name),
        read: async () => purchaseHistory(await readEntry(file, ...args, name)),
      });
    }
    i += 46 + n + dir.getUint16(i + 30, true) + dir.getUint16(i + 32, true);
  }
  check(found.length, "Ostohistoriaa ei löytynyt.");
  return found;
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
