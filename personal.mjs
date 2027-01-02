import { events } from "./data.mjs";
import { available, lower, price, net } from "./shop.mjs";
import { catalogue, check, exportCatalogue, sha } from "./data.mjs";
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
      const key = historyKey(row);
      const linked = Object.hasOwn(mappings, key) && byId.get(mappings[key]);
      const purchased = row.events?.findLast((e) => e.productId)?.productId;
      const product = linked || byId.get(purchased) || byCode.get(row.ean);
      if (product)
        frequency.set(
          product.sokId,
          (frequency.get(product.sokId) || 0) + (row.frequency || 1),
        );
      return {
        row,
        product,
        family: familyOf(row.name, product?.brand),
        text: lower([row.name, row.ean, product?.name].join(" ")),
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
  const aliases = new Map();
  for (const { product, row } of stats.rows) {
    if (!product) continue;
    if (!aliases.has(product.sokId)) aliases.set(product.sokId, []);
    aliases.get(product.sokId).push(row.name, row.ean);
  }
  for (const entry of index) {
    const id = entry.p.sokId;
    entry.purchaseTerms = aliases.has(id)
      ? lower(aliases.get(id).join(" "))
      : "";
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

// Families help browsing only. Never infer identity from a family or a name.
const families = [
  ["Kaurajuomat", /kaura(?:juoma|maito)|ikaffe/],
  ["Maitorahkat", /maitorahka/],
  [
    "Maidot",
    /(?:^|\s)(?:kevyt|täys|rasvaton |ykkös|luomu)?maito(?:juoma)?(?:\s|$)/,
  ],
  ["Jogurtit", /j[ou]gurtti/],
  ["Leivät", /leipä|sämpylä|rieska/],
  ["Juustot", /juusto|mozzarella|emmental/],
  ["Jauhelihat", /jauheliha/],
  ["Kanatuotteet", /broileri|kanan? (?:file|suikale|paisti)/],
  ["Kananmunat", /kananmuna/],
  ["Vaipat", /vaippa|vaipat/],
  ["Kahvit", /kahvi(?:\s|$)/],
  ["Mehut", /mehu(?:\s|$)/],
  ["Pastat", /makaroni|spagetti|fusilli|penne\b/],
  ["Talouspaperit", /talouspaperi/],
  ["WC-paperit", /wc[- ]?paperi/],
];
const brands =
  /^(?:kotimaista|coop|xtra|valio|arla|rainbow|fazer|pirkka|atria|snellman|libero|pampers|oatly|paulig|saarioinen|hk)\s+/;
export function familyOf(name, brand) {
  let t = lower(name)
    .replace(/\b\d+(?:[,.]\d+)?\s*(?:x|×)\s*(?=\d)/g, " ")
    .replace(
      /\b\d+(?:[,.]\d+)?\s*(?:kg|g|ml|cl|dl|l|kpl|pkt|rll|%)(?!\p{L})/gu,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (brand && t.startsWith(lower(brand) + " "))
    t = t.slice(brand.length).trim();
  t = t.replace(brands, "");
  return (
    families.find(([, pattern]) => pattern.test(t))?.[0] || t || lower(name)
  );
}
export function historyMatches(stats, query, unresolved = false) {
  const terms = lower(query).split(" ").filter(Boolean);
  return stats.rows.filter(
    (entry) =>
      (!unresolved || !entry.product) &&
      terms.every((t) => entry.text.includes(t)),
  );
}
export function groupedHistory(entries) {
  const groups = new Map();
  for (const entry of entries) {
    if (!groups.has(entry.family))
      groups.set(entry.family, {
        name: entry.family,
        entries: [],
        frequency: 0,
      });
    const group = groups.get(entry.family);
    group.entries.push(entry);
    group.frequency += entry.row.frequency || 1;
  }
  return [...groups.values()].sort((a, b) => b.frequency - a.frequency);
}
// Reports are cumulative snapshots. Never sum overlapping reports.
export function updateHistory(previous, incoming) {
  const records = new Map(previous.map((r) => [historyKey(r), r]));
  let added = 0,
    updated = 0;
  for (const row of incoming) {
    const key = historyKey(row),
      old = records.get(key);
    const item = { ...old, ...row };
    if (old?.frequency || row.frequency)
      item.frequency = Math.max(old?.frequency || 0, row.frequency || 0);
    if (row.events || old?.events) {
      const seen = new Map(),
        seq = new Map();
      item.events = [];
      for (const batch of [old?.events || [], row.events || []]) {
        seq.clear();
        for (const e of batch) {
          const key = e.orderId || JSON.stringify([e.date, e.paid, e.unit]);
          const n = (seq.get(key) || 0) + 1;
          seq.set(key, n);
          if (n > (seen.get(key) || 0)) {
            item.events.push(e);
            seen.set(key, n);
          }
        }
      }
    }
    if (!old) added++;
    else if (JSON.stringify(old) !== JSON.stringify(item)) updated++;
    records.set(key, item);
  }
  return {
    rows: [...records.values()].sort(
      (a, b) => (b.frequency || 1) - (a.frequency || 1),
    ),
    added,
    updated,
  };
}
export function productLink(row) {
  if (
    !/^(?:\d{8}|\d{12,14})$/.test(row.ean) ||
    !row.slug ||
    !/^[a-z0-9-]{1,300}$/.test(row.slug)
  )
    return null;
  return "https://www.s-kaupat.fi/tuote/" + row.slug + "/" + row.ean;
}
export function cleanRows(rows) {
  check(Array.isArray(rows) && rows.length <= 100000);
  return rows.map(
    ({ name, ean, frequency, weight, slug, events: historyEvents }) => {
      check(typeof name === "string");
      name = name.replace(/\s+/g, " ").trim();
      check(name && name.length <= 512 && !/[\x00-\x1f]/.test(name));
      check(
        ean == null ||
          (typeof ean === "string" && /^(?:|\d{8}|\d{12,14})$/.test(ean)),
      );
      check(
        frequency == null || (Number.isSafeInteger(frequency) && frequency > 0),
      );
      const row = {
        name,
        ean: ean || "",
        count: 1,
        frequency: frequency ?? 1,
        weight: weight === true,
      };
      if (historyEvents) row.events = events(historyEvents);
      if (typeof slug === "string" && productLink({ slug, ean }))
        row.slug = slug;
      return row;
    },
  );
}
export async function exportPersonal(c, rows, pickup) {
  const text = JSON.stringify({
    pickup,
    history: cleanRows(rows),
    catalogue: await exportCatalogue(c),
  });
  const hash = await sha(text);
  return JSON.stringify({
    format: "ostoslista-personal-v1",
    payload: text,
    hash,
  });
}
export async function personalPart(file, progress) {
  check(
    file?.format === "ostoslista-personal-v1" &&
      typeof file.payload === "string" &&
      (await sha(file.payload)) === file.hash,
    "Tiedosto on puutteellinen tai vioittunut.",
  );
  const content = JSON.parse(file.payload);
  check(typeof content.catalogue === "string");
  check(
    content.pickup == null ||
      (typeof content.pickup === "string" &&
        content.pickup.trim() &&
        content.pickup.length <= 120),
  );
  const { products } = await catalogue(content.catalogue, undefined, {
    fullOnly: true,
    progress,
  });
  return {
    products,
    history: cleanRows(content.history),
    pickup: content.pickup,
  };
}

// A single staging index for the entire import. Products already on the
// device are shared by reference until a matching entry needs enrichment.
export function stagePersonal(c, s) {
  const products = new Map(),
    codes = new Map();
  const remember = (p) => {
    if (p.ean)
      codes.set(
        p.ean,
        codes.has(p.ean) && codes.get(p.ean) !== p.sokId ? null : p.sokId,
      );
  };
  for (const p of c.products) {
    products.set(p.sokId, p);
    remember(p);
  }
  let conflicts = 0,
    pickup,
    rows = [];
  function add(part) {
    if (part.pickup) {
      check(!pickup || pickup === part.pickup, "Osissa on eri noutomyymälät.");
      pickup = part.pickup;
    }
    if (part.history?.length) {
      rows = rows.length
        ? updateHistory(rows, part.history).rows
        : part.history;
      check(rows.length <= 100000);
    }
    for (const p of part.products) remember(p);
    for (const p of part.products) {
      const old = products.get(p.sokId);
      if (
        p.ean === p.sokId ||
        (codes.has(p.ean) && codes.get(p.ean) !== p.sokId) ||
        (old?.ean && p.ean && old.ean !== p.ean)
      ) {
        conflicts++;
        continue;
      }
      products.set(
        p.sokId,
        old
          ? {
              ...p,
              ...old,
              details: { ...p.details, ...old.details },
              prices: old.prices?.length ? old.prices : p.prices,
            }
          : p,
      );
    }
    check(products.size <= 100000);
  }
  function finish() {
    // A conflicting barcode can arrive several parts after its first use.
    // Restore any affected local record and discard ambiguous new ones.
    if (conflicts) {
      for (const p of c.products) {
        const merged = products.get(p.sokId);
        if (merged !== p && codes.get(merged.ean) === null) {
          products.set(p.sokId, p);
          conflicts++;
        }
      }
      const localIds = new Set(c.products.map((p) => p.sokId));
      for (const p of products.values()) {
        if (!localIds.has(p.sokId) && codes.get(p.ean) === null) {
          products.delete(p.sokId);
          conflicts++;
        }
      }
    }
    const history = updateHistory(s.history, rows);
    check(history.rows.length <= 100000);
    return {
      next: { products: [...products.values()] },
      history,
      pickup,
      conflicts,
      added: products.size - c.products.length,
    };
  }
  return { add, finish };
}

export async function readPersonal(file, c, s) {
  const staged = stagePersonal(c, s);
  staged.add(await personalPart(file));
  return staged.finish();
}
