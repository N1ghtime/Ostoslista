import { check } from "./data.mjs";
import { lower, prefKey, tokens, available } from "./shop.mjs";
import { spellingKey } from "./handwriting.mjs";

// A dictionary can only point to existing products. Never accept product data,
// shopping lists, scripts or settings through this import.
export function readDictionary(data, map) {
  check(
    data?.format === "ostoslista-dictionary-v1" &&
      Array.isArray(data.matches) &&
      data.matches.length > 0 &&
      data.matches.length <= 2000,
  );
  const preferences = {},
    spellings = {},
    pieces = {},
    missing = [];
  const valid = (s) =>
    typeof s === "string" &&
    s.length <= 100 &&
    /[\p{L}]/u.test(s) &&
    !Object.hasOwn(Object.prototype, s);
  for (const entry of data.matches) {
    check(
      entry &&
        valid(entry.term) &&
        typeof entry.sokId === "string" &&
        /^\d{1,18}$/.test(entry.sokId),
    );
    const { term, sokId, piecesPerPack: n, corrections = [] } = entry;
    check(Array.isArray(corrections) && corrections.length <= 32);
    check(n === undefined || (Number.isInteger(n) && n >= 2 && n <= 999));
    const key = prefKey(term);
    check(key !== "s:" && !Object.hasOwn(preferences, key));
    if (!map.has(sokId) || !available(map.get(sokId))) {
      missing.push(term);
      continue;
    }
    preferences[key] = sokId;
    if (n !== undefined) {
      check(!pieces[sokId] || pieces[sokId] === n);
      pieces[sokId] = n;
    }
    for (const text of corrections) {
      check(valid(text));
      const k = spellingKey(lower(text));
      check(
        valid(k) && (!Object.hasOwn(spellings, k) || spellings[k] === term),
      );
      spellings[k] = term;
    }
  }
  return { preferences, spellings, pieces, missing };
}

export function dictionaryChanges(state, dict, overwrite = false) {
  const preferences = { ...state.preferences },
    spellings = { ...state.spellings },
    pieces = { ...state.pieces };
  let conflicts = 0;
  for (const [k, id] of Object.entries(dict.preferences)) {
    const term = k.slice(2);
    const saved =
      preferences[k] ||
      preferences[term] ||
      preferences["fi:" + tokens(term).join(" ")];
    if (saved && saved !== id) {
      conflicts++;
      if (!overwrite) continue;
    }
    preferences[k] = id;
  }
  for (const [k, n] of Object.entries(dict.pieces)) {
    if (!Object.values(preferences).includes(k)) continue;
    if (pieces[k] && pieces[k] !== n) {
      conflicts++;
      if (!overwrite) continue;
    }
    pieces[k] = n;
  }
  for (const [k, v] of Object.entries(dict.spellings)) {
    if (spellings[k] && spellings[k] !== v) {
      conflicts++;
      if (!overwrite) continue;
    }
    spellings[k] = v;
  }
  return { conflicts, changes: { preferences, spellings, pieces } };
}

export function correctedReading(row, state) {
  const key = lower(row.raw);
  const correction = state.spellings[key] || state.spellings[spellingKey(key)];
  return {
    term: typeof correction === "string" ? correction : row.name,
    selected: !row.note && (row.selected || typeof correction === "string"),
  };
}

// A short shopping count normally denotes packs. A full pack or more in
// pieces uses the explicit conversion for the chosen SKU only.
export function scanCount(count, id, state) {
  const size = state.pieces?.[id];
  return size && count >= size ? Math.ceil(count / size) : count;
}
