import { recipeURL } from "./recipes.mjs";
import { lower, productRow } from "./shop.mjs";
export function check(ok, msg = "Tarkista tiedoston sisältö ja versio.") {
  if (!ok) throw Error(msg);
}
const label = (s) => typeof s === "string" && s.trim() && s.length <= 4096;
const id = (v) => typeof v === "string" && /^\d{1,18}$/.test(v);
const integer = (v) => Number.isSafeInteger(v) && v > 0;
const qty = (v) => integer(v) && v <= 999;
// Use local calendar days, then UTC arithmetic to avoid DST offsets.
// The Thursday of an ISO week always belongs to its ISO week-year.
export function weekTitle(today = new Date()) {
  const d = new Date(
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()),
  );
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  const week = 1 + Math.floor((d - Date.UTC(year, 0, 1)) / 604800000);
  return "Lista - " + week + "/" + String(year).slice(-2);
}
const titleKey = (name) => name.trim().normalize().toLocaleLowerCase("fi");
export const archivedName = (state, name) =>
  state.archives?.some((e) => titleKey(e.title) === titleKey(name)) ?? false;

export function suggestedTitle(state, skip, today = new Date()) {
  const base = weekTitle(today);
  const taken = new Set(
    [...(state.archives || []), ...state.lists.filter((l) => l !== skip)].map(
      (l) => titleKey(l.title),
    ),
  );
  let name = base;
  for (let n = 2; taken.has(titleKey(name)); n++) name = base + " (" + n + ")";
  return name;
}
export function refreshTitles(state, today = new Date()) {
  const base = weekTitle(today);
  let changed = false;
  for (const list of state.lists) {
    if (list.customTitle || list.items.length || list.groups.length) continue;
    const auto = /^(Lista - \d{1,2}\/\d{2})(?: \(\d+\))?$/.exec(list.title);
    if (list.title !== "Ostoslista" && (!auto || auto[1] === base)) continue;
    list.title = suggestedTitle(state, list, today);
    changed = true;
  }
  return changed;
}

export const blankList = (title = weekTitle()) => ({
  title,
  items: [],
  groups: [],
});
export const initial = () => ({
  version: 2,
  lists: [blankList()],
  current: 0,
  templates: [],
  preferences: {},
  spellings: {},
  store: "",
  packs: "1",
  history: [],
});
export const database = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open("ostoslista-browser", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      resolve({
        get: (k) =>
          new Promise((ok, fail) => {
            const a = db.transaction("files").objectStore("files").get(k);
            a.onsuccess = () => ok(a.result);
            a.onerror = () => fail(a.error);
          }),
        pruneParts: (keep) =>
          new Promise((ok, fail) => {
            const tx = db.transaction("files", "readwrite"),
              store = tx.objectStore("files");
            const cursor = store.openKeyCursor(
              IDBKeyRange.bound("familyPart:", "familyPart;"),
            );
            cursor.onsuccess = () => {
              const r = cursor.result;
              if (r) {
                if (!keep.has(r.key.slice("familyPart:".length)))
                  store.delete(r.key);
                r.continue();
              }
            };
            tx.oncomplete = () => ok();
            tx.onabort = () => fail(tx.error);
          }),
        put: (values) =>
          new Promise((ok, fail) => {
            const tx = db.transaction("files", "readwrite");
            tx.oncomplete = () => ok();
            tx.onabort = () => fail(tx.error || Error("Tallennus keskeytyi"));
            try {
              if (values.catalogue && !Object.hasOwn(values, "familyCatalog"))
                tx.objectStore("files").put(true, "familyCatalogDirty");
              for (const [k, v] of Object.entries(values))
                tx.objectStore("files").put(v, k);
            } catch (error) {
              // Synchronous cloning errors must roll back earlier writes too.
              tx.abort();
              fail(error);
            }
          }),
      });
    };
  });
export async function sha(s) {
  const bytes = new TextEncoder().encode(s);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  // Release large temporary byte buffers between parts on supporting browsers.
  if (bytes.length >= 1024 * 1024) bytes.buffer.transfer?.(0);
  return Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
export async function catalogue(text, previous, { fullOnly, progress } = {}) {
  check(text.length <= 134217728);
  const h = JSON.parse(text),
    full = h.version === 2 && h.mode === "full";
  if (fullOnly)
    check(full, "Luettelo-osan pitää olla täydellinen v2-tiedosto.");
  check(
    [1, 2].includes(h.version) &&
      Array.isArray(h.products) &&
      h.products.length &&
      h.products.length <= 100000,
  );
  if (h.version === 2) {
    const cut = text.lastIndexOf('],"sha256":');
    check(
      cut >= 0 &&
        (await sha(text.slice(0, cut).replaceAll("\r\n", "\n"))) === h.sha256 &&
        h.products.length === h.count &&
        label(h.snapshot) &&
        label(h.scope) &&
        label(h.source) &&
        Number.isFinite(Date.parse(h.date)),
      "Tarkistussumma tai tuotemäärä ei täsmää.",
    );
    check(
      full ||
        (h.mode === "delta" &&
          previous?.snapshot === h.base &&
          previous.source === h.source &&
          previous.scope === h.scope &&
          h.snapshot !== h.base &&
          Date.parse(h.date) >= Date.parse(previous.date)),
      "Väärä pohjaversio.",
    );
  }
  return validateProducts(h, previous, progress);
}
// The family transport already authenticates each part. Apply the same product,
// image, dietary and price checks without serialising the whole file again.
export async function familyProducts(products, meta) {
  check(
    Array.isArray(products) && products.length && products.length <= 100000,
  );
  for (const k of ["snapshot", "date", "source", "scope"])
    if (meta[k] != null) check(label(meta[k]));
  return validateProducts(
    { ...meta, products, version: 2, mode: "full" },
    null,
    null,
    true,
  );
}
async function validateProducts(h, previous, progress, family = false) {
  const full = h.version === 2 && h.mode === "full";
  const ids = new Set(),
    pictures = new Map(),
    products = new Map(full ? [] : previous?.products.map((p) => [p.sokId, p]));
  for (const p of h.products) {
    if (progress && !(ids.size % 512))
      await progress(ids.size, h.products.length);
    check(
      id(p.sokId) &&
        !ids.has(p.sokId) &&
        label(p.name) &&
        label(p.pack) &&
        ["KPL", "KG", "KGM"].includes(p.unit ?? "KPL") &&
        (p.active === undefined || typeof p.active === "boolean"),
    );
    const fields = [
      "name",
      "pack",
      "sokId",
      "unit",
      "active",
      "category",
      "imageRef",
      "ean",
      "brand",
    ];
    if (h.version === 2) fields.push("picture", "prices", "details");
    check(Object.keys(p).every((k) => fields.includes(k)));
    for (const k of ["name", "pack", "category", "brand", "ean"])
      if (k in p)
        check(label(p[k]) && p[k].length <= 512 && !/[\x00-\x1f]/.test(p[k]));
    ids.add(p.sokId);
    if (p.ean != null) check(/^(?:\d{8}|\d{12,14})$/.test(p.ean));
    if (p.imageRef) {
      check(
        /^data:image\/(?:jpeg|png|webp);base64,[\w+/=]+$/.test(p.imageRef) &&
          p.imageRef.length <= 131072,
      );
      if (h.version === 2 && !family) {
        check(p.picture === (await sha(p.imageRef)));
        pictures.set(p.picture, p.imageRef);
      }
    }
    if (family) check(!p.picture);
    if (p.picture) {
      check(pictures.has(p.picture));
      p.imageRef = pictures.get(p.picture);
    }
    const d = p.details || {};
    check(typeof d === "object" && !Array.isArray(d));
    for (const k of ["food", "variable", "organic"])
      if (k in d) check(typeof d[k] === "boolean");
    if (d.net != null || d.measure != null)
      check(
        Number.isFinite(d.net) && d.net > 0 && ["ml", "g"].includes(d.measure),
      );
    if (d.claims || d.organic != null)
      check(
        label(d.declarationSource) &&
          (!d.claims ||
            (Array.isArray(d.claims) &&
              d.claims.every((k) => ["G", "L", "M", "V"].includes(k)))),
      );
    if (d.origins)
      check(
        Array.isArray(d.origins) &&
          d.origins.every((k) => /^[A-Z]{2}$/.test(k)),
      );
    if (d.nutrition)
      for (const [k, v] of Object.entries(d.nutrition))
        check(
          k === "state"
            ? ["asSold", "prepared"].includes(v)
            : k === "basis"
              ? ["g", "ml"].includes(v)
              : Number.isFinite(v) &&
                v >= 0 &&
                v <= (k.startsWith("k") ? 10000 : 100),
        );
    const offers = new Map(
      h.mode === "delta"
        ? products.get(p.sokId)?.prices?.map((a) => [a.store, a])
        : [],
    );
    const visited = new Set();
    for (const a of p.prices || []) {
      check(
        !visited.has(a.store) &&
          typeof a.observed === "string" &&
          (a.available === undefined || typeof a.available === "boolean"),
      );
      visited.add(a.store);
      check(
        label(a.store) &&
          a.currency === "EUR" &&
          integer(a.cents) &&
          Number.isFinite(Date.parse(a.observed)),
      );
      if (a.from || a.until)
        check(Date.parse(a.from) < Date.parse(a.until) && label(a.terms));
      check(
        !offers.has(a.store) ||
          Date.parse(a.observed) >= Date.parse(offers.get(a.store).observed),
      );
      offers.set(a.store, a);
    }
    p.prices = [...offers.values()];
    products.set(p.sokId, p);
  }
  return {
    products: [...products.values()],
    snapshot: h.snapshot,
    scope: h.scope,
    source: h.source,
    date: h.date,
  };
}
export async function exportCatalogue(c) {
  const products = c.products,
    seen = new Set();
  const h = {
    version: 2,
    snapshot: c.snapshot || crypto.randomUUID(),
    source: c.source || "Ostoslista",
    scope: c.scope || "local",
    date: c.date || new Date().toISOString(),
    mode: "full",
    count: products.length,
  };
  let out = JSON.stringify(h).slice(0, -1) + ',"products":[\n';
  let i = 0;
  for (const p of products) {
    const row = { ...p };
    if (p.imageRef) {
      row.picture = await sha(p.imageRef);
      if (seen.has(row.picture)) delete row.imageRef;
      seen.add(row.picture);
    }
    out += (i++ ? "," : "") + JSON.stringify(row) + "\n";
  }
  return out + '],"sha256":"' + (await sha(out)) + '"}\n';
}
export function validateCheckout(lines) {
  check(
    Array.isArray(lines) &&
      lines.length > 0 &&
      lines.every(
        (r) =>
          id(r.id) &&
          qty(r.count) &&
          label(r.name) &&
          typeof r.ean === "string" &&
          /^(?:|\d{8}|\d{12,14})$/.test(r.ean),
      ) &&
      new Set(lines.map((r) => r.id)).size === lines.length,
  );
}
export function validate(state) {
  check(
    state.version === 2 &&
      Array.isArray(state.lists) &&
      state.lists.length &&
      Number.isInteger(state.current) &&
      state.lists[state.current] &&
      Array.isArray(state.templates),
  );
  function row(r) {
    check(
      label(r.term) &&
        label(r.raw) &&
        (!r.id || id(r.id)) &&
        qty(r.count) &&
        ["buy", "omit", "home"].includes(r.status),
    );
    check(
      r.amount == null ||
        (Number.isFinite(r.amount) && r.amount > 0 && r.amount <= 1e8),
    );
    for (const k of [
      "confirmed",
      "decision",
      "explicit",
      "conditional",
      "round",
    ])
      if (k in r) check(typeof r[k] === "boolean");
    if (r.unit !== undefined)
      check(label(r.unit) && /^[a-zäöå]+$/.test(r.unit));
    if (r.section) check(label(r.section));
    check(!r.choices || (Array.isArray(r.choices) && r.choices.every(label)));
  }
  function group(g) {
    if (g.timesAdded != null)
      check(Number.isSafeInteger(g.timesAdded) && g.timesAdded >= 0);
    if (g.slot != null) check(["lunch", "dinner"].includes(g.slot));
    if (g.category !== undefined)
      check(typeof g.category === "string" && g.category.length <= 60);
    if (g.favorite !== undefined) check(typeof g.favorite === "boolean");
    if (g.cookedAt != null)
      check(integer(g.cookedAt) && g.cookedAt < 8640000000000000);
    if (g.thumbnail)
      check(
        typeof g.thumbnail === "string" &&
          g.thumbnail.length < 131072 &&
          /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(g.thumbnail),
      );
    if (g.minutes != null) check(integer(g.minutes) && g.minutes <= 10080);
    check(
      label(g.name) &&
        label(g.icon) &&
        Array.isArray(g.parts) &&
        g.parts.length > 0 &&
        qty(g.batches) &&
        qty(g.servings) &&
        qty(g.base),
    );
    if (g.url) g.url = recipeURL(g.url);
    g.parts.forEach(row);
  }
  state.templates.forEach(group);
  if (state.week)
    for (const [date, meals] of Object.entries(state.week)) {
      check(/^\d{4}-\d{2}-\d{2}$/.test(date) && Array.isArray(meals));
      meals.forEach(group);
    }
  if (state.pickup != null)
    check(label(state.pickup) && state.pickup.length <= 120);
  if (state.strategy != null)
    check(["waste", "price", "favorite", "few"].includes(state.strategy));
  if (state.staples != null)
    check(
      Array.isArray(state.staples) &&
        state.staples.length <= 100 &&
        state.staples.every((x) => label(x) && x.length <= 80),
    );
  if (state.learning != null)
    check(
      typeof state.learning === "object" &&
        !Array.isArray(state.learning) &&
        Object.entries(state.learning).every(
          ([k, v]) =>
            k.startsWith("s:") && id(v?.id) && [1, 2].includes(v.times),
        ),
    );
  if (state.learnEnabled != null)
    check(typeof state.learnEnabled === "boolean");
  if (state.pantry)
    check(
      Array.isArray(state.pantry) &&
        state.pantry.every(
          (p) =>
            id(p.id) &&
            Number.isInteger(p.have) &&
            p.have >= 0 &&
            p.have <= 999 &&
            qty(p.target) &&
            typeof p.home === "boolean",
        ),
    );
  if (state.favorites)
    check(Array.isArray(state.favorites) && state.favorites.every(id));
  if (state.diet)
    check(
      Array.isArray(state.diet) &&
        state.diet.every((k) => ["L", "V", "M", "G"].includes(k)),
    );
  if (state.recent)
    check(Array.isArray(state.recent) && state.recent.every(label));
  if (state.links)
    check(
      !Array.isArray(state.links) &&
        typeof state.links === "object" &&
        Object.values(state.links).every(id),
    );
  if (state.queries != null)
    check(
      Array.isArray(state.queries) &&
        state.queries.length <= 6 &&
        state.queries.every((v) => label(v) && v.length <= 80),
    );
  if (state.uiMode != null)
    check(["advanced", "simple"].includes(state.uiMode));
  if (state.textSize != null)
    check(["normal", "large", "xl"].includes(state.textSize));
  for (const k of ["compact", "mealGrid"])
    if (state[k] != null) check(typeof state[k] === "boolean");
  if (state.theme)
    check(["auto", "dark", "light", "white"].includes(state.theme));
  function validateList(l) {
    if (l.customTitle != null) check(typeof l.customTitle === "boolean");
    check(label(l.title) && Array.isArray(l.items) && Array.isArray(l.groups));
    l.groups.forEach(group);
    l.items.forEach(row);
    if (l.checkout !== undefined) validateCheckout(l.checkout);
    if (l.photo)
      check(typeof l.photo === "string" && /^[\w+/=]+$/.test(l.photo));
  }
  state.lists.forEach(validateList);
  if (state.archives !== undefined) {
    check(Array.isArray(state.archives));
    const seen = new Set();
    for (const entry of state.archives) {
      validateList(entry);
      check(
        typeof entry.id === "string" &&
          /^[a-f0-9-]{36}$/.test(entry.id) &&
          !seen.has(entry.id),
      );
      seen.add(entry.id);
      check(
        integer(entry.archivedAt) &&
          entry.archivedAt < 8640000000000000 &&
          (entry.items.length || entry.groups.length),
      );
      check(
        Array.isArray(entry.lines) &&
          entry.lines.every((r) => label(r.name) && integer(r.count)),
      );
    }
  }
  for (const k of ["preferences", "spellings"])
    check(state[k] && typeof state[k] === "object" && !Array.isArray(state[k]));
  if (state.pieces !== undefined) {
    check(
      state.pieces &&
        typeof state.pieces === "object" &&
        !Array.isArray(state.pieces),
    );
    for (const [k, n] of Object.entries(state.pieces))
      check(id(k) && integer(n) && n >= 2 && n <= 999);
  }
  for (const [k, v] of Object.entries(state.preferences))
    check(label(k) && id(v));
  for (const [k, v] of Object.entries(state.spellings))
    check(label(k) && label(v));
  check(
    typeof state.store === "string" &&
      ["0", "1"].includes(state.packs) &&
      Array.isArray(state.history),
  );
  for (const x of state.history)
    check(
      label(x.name) &&
        qty(x.count) &&
        (!x.frequency || integer(x.frequency)) &&
        (!x.ean || /^\d{8,14}$/.test(x.ean)),
    );
  checkDaily(state);
  return state;
}
function fromEntry(e) {
  check(label(e.name) && qty(e.count) && (e.id == null || id(e.id)));
  const r = productRow({ name: e.name, sokId: e.id }, e.count);
  if (e.used != null) {
    check(integer(e.used) && ["g", "ml"].includes(e.measure));
    Object.assign(r, { explicit: false, amount: e.used, unit: e.measure });
  }
  return r;
}
function fromGroup(g) {
  check(g.parts.length > 0 && qty(g.batches));
  if (g.recipeV1) {
    check(typeof g.recipeV1 === "string" && g.recipeV1.length <= 1048576);
    const original = JSON.parse(g.recipeV1);
    check(original.name === g.name);
    return { ...original, batches: g.batches };
  }
  return {
    icon: g.icon,
    name: g.name,
    parts: g.parts.map(fromEntry),
    batches: g.batches,
    servings: g.servings || 1,
    base: g.servings || 1,
  };
}
export async function readBackup(file) {
  check(file.size <= 128 * 1024 * 1024);
  const reader = file
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  let total = 0,
    text = "",
    decoder = new TextDecoder("utf-8", { fatal: true });
  while (true) {
    let { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > 192 * 1024 * 1024) {
      await reader.cancel();
      throw Error("Liian suuri tiedosto.");
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  const records = text
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s));
  const head = records.shift();
  if (head.format === "ostoslista-web" && records.length === 0)
    return validate(head.data);
  check(
    head.version === 1 &&
      head.format === "ostoslista" &&
      records.pop()?.type === "end" &&
      Number.isFinite(Date.parse(head.createdUtc)),
  );
  check(typeof head.history === "boolean" && typeof head.photos === "boolean");
  const templateIds = new Set();
  const s = initial(),
    lists = new Map(),
    seen = new Set(),
    photos = new Map();
  for (const r of records) {
    check(!seen.has(r.type));
    if (["settings", "preferences", "spellings"].includes(r.type))
      seen.add(r.type);
    switch (r.type) {
      case "settings":
        s.store = r.values.store || "";
        s.packs = r.values.packs;
        s.current = r.values.current;
        break;
      case "spellings":
      case "preferences":
        s[r.type] = r.values;
        break;
      case "template":
        check(integer(r.id) && !templateIds.has(r.id) && r.group.batches === 1);
        templateIds.add(r.id);
        s.templates.push(fromGroup(r.group));
        break;
      case "list":
        check(head.history && integer(r.id) && !lists.has(r.id));
        lists.set(r.id, {
          title: r.title,
          groups: r.groups.map(fromGroup),
          items: r.items.map(fromEntry),
        });
        break;
      case "photo":
        check(head.photos && !photos.has(r.listId));
        photos.set(r.listId, r.base64);
        break;
      default:
        throw Error("Tuntematon tietue.");
    }
  }
  const c = head.counts;
  check(
    seen.size === 3 &&
      c.preferences === Object.keys(s.preferences).length &&
      c.spellings === Object.keys(s.spellings).length &&
      s.templates.length === c.templates &&
      c.lists === lists.size &&
      photos.size === c.photos,
  );
  if (head.history) {
    s.lists = [...lists.values()];
    s.current = [...lists.keys()].indexOf(s.current);
  } else {
    s.current = 0;
    s.withoutLists = true;
  }
  for (const [id, photo] of photos) {
    if (!lists.has(id)) {
      check(!head.history);
      const l = blankList("Tuotu kuva");
      s.lists.push(l);
      lists.set(id, l);
    }
    lists.get(id).photo = photo;
  }
  return validate(s);
}
export function merge(local, incoming, mode) {
  const replace = mode === "replace",
    prefer = mode === "incoming",
    s = structuredClone(replace ? incoming : local);
  if (!replace) {
    for (const k of ["preferences", "spellings"])
      s[k] = prefer
        ? { ...local[k], ...incoming[k] }
        : { ...incoming[k], ...local[k] };
    const m = new Map(local.templates.map((g) => [lower(g.name), g]));
    for (const g of incoming.templates)
      if (prefer || !m.has(lower(g.name))) m.set(lower(g.name), g);
    s.templates = [...m.values()];
    if (prefer || !s.store) s.store = incoming.store;
    if (prefer) s.packs = incoming.packs;
    const combine = (a, b, key) => [
      ...new Map(
        (prefer
          ? [...(a || []), ...(b || [])]
          : [...(b || []), ...(a || [])]
        ).map((x) => [key(x), x]),
      ).values(),
    ];
    s.history = combine(
      local.history,
      incoming.history,
      (x) => x.ean || lower(x.name),
    );
    if (local.archives || incoming.archives)
      s.archives = combine(local.archives, incoming.archives, (x) => x.id);
    s.pantry = combine(local.pantry, incoming.pantry, (x) => x.id);
    for (const k of ["week", "links", "learning", "pieces", "aisleOrders"])
      s[k] = prefer
        ? { ...local[k], ...incoming[k] }
        : { ...incoming[k], ...local[k] };
    for (const k of ["favorites", "diet", "recent"])
      s[k] = [...new Set([...(local[k] || []), ...(incoming[k] || [])])];
    for (const k of [
      "pickup",
      "strategy",
      "compact",
      "mealGrid",
      "textSize",
      "uiMode",
      "queries",
      "staples",
      "learnEnabled",
      "aisles",
      "regulars",
      "targets",
      "dismissed",
      "receipts",
      "quotes",
    ])
      if (incoming[k] != null && (prefer || s[k] == null)) s[k] = incoming[k];
    if (prefer && incoming.theme) s.theme = incoming.theme;
    s.lists.push(...incoming.lists.slice(incoming.withoutLists ? 1 : 0));
  } else if (incoming.withoutLists) {
    if (local.archives) s.archives = local.archives;
    s.lists = [...local.lists, ...incoming.lists.slice(1)];
    s.current = local.current;
  }
  delete s.withoutLists;
  return validate(s);
}
export function backup(s) {
  return gzip(JSON.stringify({ format: "ostoslista-web", data: validate(s) }));
}
function gzip(text) {
  return new Response(
    new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")),
  ).blob();
}
export function historyRows(s) {
  const rows = s
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const sep = rows[0].includes(";") ? ";" : rows[0].includes("\t") ? "\t" : ",";
  function split(l) {
    const out = [""];
    let quote = false;
    for (let i = 0; i < l.length; i++) {
      if (l[i] === '"') {
        if (quote && l[i + 1] === '"') {
          out[out.length - 1] += '"';
          i++;
        } else quote = !quote;
      } else if (!quote && l[i] === sep) out.push("");
      else out[out.length - 1] += l[i];
    }
    check(!quote);
    return out.map((x) => x.trim());
  }
  const keys = split(rows.shift()).map(lower);
  const n = keys.findIndex((x) =>
    ["tuote", "tuotenimi", "tuotteen nimi", "name", "product"].includes(x),
  );
  const count = keys.findIndex((x) =>
    ["määrä", "kpl", "count", "quantity"].includes(x),
  );
  const code = keys.indexOf("ean");
  check(
    n >= 0 && rows.length <= 10000,
    "Tarvitaan CSV-sarake Tuote tai Tuotenimi.",
  );
  return rows
    .map(split)
    .filter((r) => label(r[n]))
    .map((r) => ({
      name: r[n],
      count: qty(Number(r[count])) ? Number(r[count]) : 1,
      ean: /^\d{8,14}$/.test(r[code]) ? r[code] : "",
    }));
}

export const macros = {
  kcal: "Energia",
  protein: "Proteiini",
  carbohydrate: "Hiilihydraatit",
  fat: "Rasva",
};

export const dateOK = (t) =>
  typeof t === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(t) &&
  Number.isFinite(Date.parse(t)) &&
  new Date(t).toISOString().slice(0, 10) === t;
export function events(data) {
  check(Array.isArray(data) && data.length <= 50000);
  return data.map(({ date, paid, unit, orderId, productId, quantity }) => {
    if (orderId != null)
      check(
        typeof orderId === "string" &&
          /^[a-f0-9-]{36}$/.test(orderId) &&
          id(productId) &&
          integer(quantity),
      );
    check(
      dateOK(date) &&
        [paid, unit].every(
          (x) => x == null || (Number.isSafeInteger(x) && Math.abs(x) < 1e9),
        ),
    );
    return {
      date,
      ...(orderId != null ? { orderId, productId, quantity } : {}),
      ...(paid != null ? { paid } : {}),
      ...(unit != null ? { unit } : {}),
    };
  });
}
function checkDaily(s) {
  if (s.quotes)
    check(
      Array.isArray(s.quotes) &&
        s.quotes.length <= 30000 &&
        s.quotes.every(
          (q) =>
            id(q.id) &&
            typeof q.store === "string" &&
            dateOK(q.date) &&
            Number.isSafeInteger(q.cents) &&
            q.cents > 0,
        ),
    );
  if (s.aisleOrders != null)
    check(
      typeof s.aisleOrders === "object" &&
        !Array.isArray(s.aisleOrders) &&
        Object.entries(s.aisleOrders).every(
          ([store, arr]) =>
            label(store) &&
            Array.isArray(arr) &&
            arr.every((v) => label(v) && v.length <= 512),
        ),
    );
  for (const l of s.lists) {
    if (l.checked) check(Array.isArray(l.checked) && l.checked.every(id));
    if (l.collectedBy != null)
      check(
        typeof l.collectedBy === "object" &&
          !Array.isArray(l.collectedBy) &&
          Object.entries(l.collectedBy).every(
            ([k, v]) =>
              id(k) && label(v) && v.length <= 40 && l.checked?.includes(k),
          ),
      );
  }
  for (const k of ["aisles", "regulars"])
    if (s[k] != null)
      check(
        Array.isArray(s[k]) &&
          s[k].every((t) =>
            k === "regulars" ? id(t) : typeof t === "string" && t.length <= 512,
          ),
      );
  if (s.dismissed)
    check(Object.entries(s.dismissed).every(([k, v]) => id(k) && dateOK(v)));
  if (s.receipts) {
    check(Array.isArray(s.receipts));
    for (const r of s.receipts)
      check(
        dateOK(r.date) &&
          Array.isArray(r.ids) &&
          r.ids.every(id) &&
          (r.paid == null ||
            (Number.isSafeInteger(r.paid) && r.paid >= 0 && r.paid < 1e9)),
      );
  }
  if (s.targets)
    check(
      Object.entries(s.targets).every(
        ([k, v]) =>
          Object.hasOwn(macros, k) &&
          Number.isFinite(v) &&
          v > 0 &&
          v <= 100000,
      ),
    );
  for (const row of s.history) if (row.events) events(row.events);
}
