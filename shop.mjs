import { measure } from "./recipes.mjs";
export const lower = (s) =>
  s.toLocaleLowerCase("fi").trim().replace(/\s+/g, " ");
const aliases = Object.fromEntries(
  Object.entries({
    mandariini: "mandariineja mandariinit klementiini klementiinejä",
    klementiini: "satsuma satsumia",
    paprika: "paprikaa paprikat paprikoita",
    paprikajauhe: "paprikajauhetta",
    curry: "currya",
    maustepippuri: "maustepippuria",
    pippurisekoitus: "pippurisekoitusta",
    salaatti: "salaattia jääsalaatti jääsalaattia",
    kurkku: "kurkkua kurkut kurkkuja",
    banaani: "banaania banaaneja",
    margariini: "margariinia kasvirasvalevite kasvirasvalevitettä",
    valkosipuli: "valkosipulia valkosipulinkynsi valkosipulinkynttä",
    öljy: "öljyä ruokaöljyä",
    juustoraaste: "juustoraastetta emmentalraastetta",
    kerma: "kermaa kuohukermaa",
    persilja: "persiljaa",
    sokeri: "sokeria",
    jauho: "jauhoja",
    mozzarella: "mozzarellaa mozzarellajuusto",
    makaroni:
      "makaronia makaroneja makarooneja makaroonia makarooni sarvimakaronia täysjyvämakaronia",
    jauheliha: "jauhelihaa naudanjauhelihaa naudanjauheliha paistijauhelihaa",
    maito: "maitoa maitojuomaa maitojuoma",
    juustokerma: "juustokermaa",
    cheddar: "cheddaria",
    kevytmaito: "kevytmaitoa",
    kananmuna: "munaa munia munat kananmunia kananmunaa kananmuna kananmunat",
    sipuli: "sipulia sipulit",
    tomaatti: "tomaattia tomaatteja",
    porkkana: "porkkanaa porkkanoita",
    peruna: "perunaa perunoita",
    voi: "voita",
    suola: "suolaa",
    juusto: "juustoa",
    vehnäjauho: "vehnäjauhoja",
    mustapippuri: "mustapippuria",
    valkopippuri: "valkopippuria",
    basilika: "basilikaa",
    timjami: "timjamia",
    maitorahka: "maitorahkaa",
    omena: "omenaa omenoita",
    kaurajuoma: "kauramaito kauramaitoa kaurajuomaa",
    kana: "kanaa broileria broilerin",
    jogurtti: "jugurtti jogurttia",
    lohi: "lohta",
    mustikka: "mustikoita mustikat",
    riisi: "riisiä",
    vesi: "vettä",
    leipä: "leipää",
    sitruuna: "sitruunaa",
    tuorejuusto: "tuorejuustoa",
    rypsiöljy: "rypsiöljyä",
  }).flatMap(([k, v]) => v.split(" ").map((w) => [w, k])),
);
const tokenize = (s) => lower(s).match(/[a-zåäöé]+|\d+(?:[.,]\d+)?%?/g) || [];
const skip = new Set(
  "n iso pieni hienonnettuna hienonnettu pilkottuna tuoretta kuivattua jauhettuna rasvaa ripaus noin tai jauhettua pala hienoa isoa pientä raastettuna mielellään esim g kg ml dl l kpl tl rkl prk ps pkt".split(
    " ",
  ),
);
export function tokens(s) {
  return tokenize(s)
    .filter((w) => !skip.has(w))
    .map((w) => (Object.hasOwn(aliases, w) ? aliases[w] : w));
}
export const available = (p) =>
  p && p.active !== false && (p.unit || "KPL") === "KPL";
export const price = (p, store) => p?.prices?.find((a) => a.store === store);
export function sale(a, now = Date.now()) {
  return (
    a &&
    a.available !== false &&
    Date.parse(a.from) <= now &&
    now < Date.parse(a.until) &&
    now - Date.parse(a.observed) >= 0 &&
    now - Date.parse(a.observed) <= 172800000
  );
}
export function net(p) {
  const d = p?.details;
  if (d?.net) return { unit: d.measure, amount: d.net };
  if (!p || /\/|\d\s*[x×]|n\.\s*\d/i.test(p.pack)) return null;
  const all = Array.from(
    p.pack.toLowerCase().matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|dl|kpl)\b/g),
  );
  if (all.length === 1)
    return measure(Number(all[0][1].replace(",", ".")), all[0][2]);
  if (/kappaleittain/i.test(p.pack)) return measure(1, "kpl");
  return null;
}
export function indexProducts(products) {
  return products.filter(available).map((p) => ({
    p,
    title: lower(p.name),
    words: tokenize(
      p.name +
        " " +
        (p.brand || "") +
        " " +
        p.pack +
        (/paprika.*jauhett/i.test(p.name) ? " paprikajauhe" : ""),
    ).flatMap((w) => (Object.hasOwn(aliases, w) ? [w, aliases[w]] : [w])),
    text: lower(
      [p.name, p.brand, p.category, p.pack, p.ean, p.sokId].join(" "),
    ),
  }));
}
// Do not match by a brand, fat percentage, or the prefix of a different food.
const families = {
  maito: /^(?:(?:täys|kevyt|rasvaton|uht)?maito|maitojuoma)$/,
  kevytmaito: /^kevytmaito$/,
  sipuli: /^(?:puna|kelta|salotti)?sipuli$/,
  valkosipuli: /^valkosipuli$/,
  kananmuna: /^(?:luomu)?kananmun(a|at|ia)$/,
  tomaatti: /^(?:kirsikka|luumu|terttu)?tomaatti$/,
  juusto: /juusto$/,
  jauheliha: /jauheliha$/,
  juustokerma: /juustokerma$/,
  juustoraaste: /raaste$/,
  makaroni: /makaroni$/,
  paprika: /paprika$/,
  voi: /^(?:meijeri)?voi$/,
  kana: /^(?:broileri|kana|kanan|broilerin)$/,
  suola: /^(?:meri|ruoka|hieno)?suola$/,
};
function constraints(q, terms) {
  const rules = terms
    .filter((t) => Object.hasOwn(families, t))
    .map((t) => families[t]);
  const fat = q.match(/(\d+(?:[.,]\d+)?)\s*%/)?.[1]?.replace(",", ".");
  return (words, text) => {
    if (rules.length && !rules.every((rule) => words.some((w) => rule.test(w))))
      return false;
    if (
      fat &&
      text.match(/(\d+(?:[.,]\d+)?)\s*%/)?.[1]?.replace(",", ".") !== fat
    )
      return false;
    if (/kasvipohj|vegaan/.test(q) && !/vegaan|kasvipohj/.test(text))
      return false;
    if (terms.includes("paprika") && words.includes("paprikajauhe"))
      return false;
    if (terms.includes("cheddar") && !text.includes("cheddar")) return false;
    return true;
  };
}
const keyTerm = (s) =>
  lower(s)
    .replace(/[^\p{L}0-9%]+/gu, " ")
    .trim();
export function rank(
  index,
  query,
  { pref, filter = {}, store, recipe = false, row, limit = 60 } = {},
) {
  const q = lower(query),
    terms = [...new Set(recipe ? tokens(q) : q.split(" ").filter(Boolean))];
  const ranked = [],
    compatible = constraints(q, terms);
  for (const {
    p,
    title,
    words,
    text,
    purchaseTerms = "",
    frequency = 0,
    favorite = false,
  } of index) {
    const d = p.details || {},
      origin =
        d.variable || d.origins?.length > 1
          ? "mixed"
          : d.origins?.length
            ? d.origins[0] === "FI"
              ? "fi"
              : "foreign"
            : "unknown";
    if (
      (filter.origin && filter.origin !== origin) ||
      (filter.organic && !d.organic) ||
      (filter.sale && !sale(price(p, store))) ||
      filter.claims?.some((k) => !d.claims?.includes(k))
    )
      continue;
    const preferred = p.sokId === pref;
    if (price(p, store)?.available === false) continue;
    let score = preferred ? 10000 : 0,
      matched = false;
    if (q && title === q) score += 150;
    for (const word of terms) {
      const exact = words.includes(word),
        suffix = word.length >= 4 && words.some((w) => w.endsWith(word)),
        partial =
          text.includes(word) || (!recipe && purchaseTerms.includes(word));
      if (!recipe && !partial && !preferred) {
        score = -1;
        break;
      }
      if (!recipe || word.length < 3 || /^\d/.test(word)) {
        score += exact ? 10 : partial ? 3 : 0;
        continue;
      }
      if (
        exact ||
        suffix ||
        (word.length >= 5 && words.some((w) => w.startsWith(word)))
      ) {
        score += exact ? 45 : suffix ? 27 : 18;
        if (
          !/^(valio|pirkka|coop|kotimaista|snellman|myllyn|paras|arla|xtra|kunnon|naud(an)?|rasvaton|laktoosito[nm].*|gluteenito.*|tumma|vaalea|luomu|tuore|maidoton|maidotonta|iso|suomalainen|marinoitu|vegaaninen)$/.test(
            word,
          )
        )
          matched = true;
      } else if (
        word.length >= 6 &&
        words.some(
          (w) =>
            w === word.slice(0, -1) || w === word.replace(/(ja|jä|ta|tä)$/, ""),
        )
      ) {
        score += 32;
        matched = true;
      }
    }
    if (
      score < 0 ||
      (recipe && !preferred && (!matched || !compatible(words, text)))
    )
      continue;
    if (terms.length && title.startsWith(terms[0])) score += 6;
    {
      if (
        /laktoosit/i.test(q) &&
        !d.claims?.includes("L") &&
        !/laktoositon/.test(text)
      )
        continue;
      if (
        /gluteenit/i.test(q) &&
        !d.claims?.includes("G") &&
        !/gluteeniton/.test(text)
      )
        continue;
      if (
        /maidoto|maidont/i.test(q) &&
        !d.claims?.includes("M") &&
        !/maidoton/.test(text)
      )
        continue;
      if (/vegaan/i.test(q) && !d.claims?.includes("V") && !/vegaan/.test(text))
        continue;
      if (row?.amount) {
        const a = measure(row.amount, row.unit),
          n = net(p);
        if (n && a.unit === n.unit) score += a.amount === n.amount ? 14 : 4;
      }
    }
    // Text gates the candidate set. Past choices can never create an unrelated match.
    const a = price(p, store);
    let fit = 0;
    if (row?.amount) {
      const need = measure(row.amount, row.unit),
        size = net(p);
      if (size?.unit === need.unit)
        fit =
          need.amount / (Math.ceil(need.amount / size.amount) * size.amount);
    }
    const affinity = Math.min(1, Math.log2(1 + frequency) / 6);
    const relevance = Math.min(
      1,
      score /
        (recipe
          ? Math.max(45, terms.length * 45)
          : Math.max(10, terms.length * 10)),
    );
    const value = a ? 1 / (1 + (a.unitCents || a.cents) / 400) : 0;
    score = preferred
      ? 10000
      : 40 * relevance +
        30 * Number(favorite) +
        15 * affinity +
        10 * fit +
        5 * value;
    if (q && title === q) score += 40;
    ranked.push({ p, score });
  }
  return ranked
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name, "fi"))
    .slice(0, limit)
    .map((r) => r.p);
}
export const prefKey = (s) => "s:" + keyTerm(s);
export function suggest(row, index, prefs, store) {
  const pref =
    prefs[prefKey(row.term)] ||
    prefs[lower(row.term)] ||
    prefs["fi:" + tokens(row.term).join(" ")];
  const list = rank(index, row.term, {
    recipe: true,
    row,
    pref,
    store,
    limit: 2,
  });
  const p = list[0];
  row.id = p?.sokId || null;
  row.confidence = !p
    ? "none"
    : p.sokId === pref
      ? "saved"
      : list.length > 1
        ? "choices"
        : "possible";
  row.confirmed =
    !!p &&
    (p.sokId === pref ||
      (!list[1] &&
        tokens(row.term).length === 1 &&
        tokenize(p.name).includes(tokens(row.term)[0])));
  if (row.confirmed && p.sokId !== pref) row.confidence = "exact";
}
export const productRow = (p, count = 1) => ({
  term: p.name,
  raw: p.name,
  id: p.sokId,
  count,
  status: "buy",
  confirmed: true,
  explicit: true,
});
export function required(r, g) {
  if (r.explicit) return { amount: r.count * (g.batches || 1), unit: "pkt" };
  if (!r.amount || r.decision || !g.base || !g.servings) return null;
  return measure((r.amount * g.servings * (g.batches || 1)) / g.base, r.unit);
}
export function purchase(r, g, p) {
  const usage = required(r, g);
  if (!available(p) || !r.confirmed || !usage) return null;
  if (usage.unit === "pkt") return { count: usage.amount };
  const n = net(p);
  if (usage.unit === "kpl" && !Number.isInteger(usage.amount) && !r.round)
    return null;
  if (usage.unit === "kpl" && r.round) usage.amount = Math.ceil(usage.amount);
  if (
    usage.unit === "kpl" &&
    /^(pkt|pss?|prk|rs|pussia?|pakettia?|rasiaa?|tölkkiä?|purkkia?|tlk)$/.test(
      r.unit,
    )
  )
    return { count: Math.ceil(usage.amount) };
  if (!n || n.unit !== usage.unit || (usage.unit === "kpl" && r.unit !== "kpl"))
    return null;
  return { usage, count: Math.ceil(usage.amount / n.amount - 1e-10) };
}
export function totals(list, map) {
  const cart = new Map(),
    pending = [];
  for (const g of [{ parts: list.items, batches: 1 }, ...list.groups])
    for (const r of g.parts) {
      if (r.status !== "buy") continue;
      const p = map.get(r.id),
        value = purchase(r, g, p);
      if (!value) {
        pending.push(r);
        continue;
      }
      const line = cart.get(r.id) || {
        id: r.id,
        name: p.name,
        count: 0,
        usage: 0,
      };
      if (value.usage) line.usage += value.usage.amount;
      else line.count += value.count;
      cart.set(r.id, line);
    }
  for (const v of cart.values())
    if (v.usage)
      v.count += Math.ceil(v.usage / net(map.get(v.id)).amount - 1e-10);
  return { lines: [...cart.values()], pending };
}
// A checkout line can combine several ingredients, rounded together by totals.
// Only touch rows that actually contributed to the displayed quantity.
export function reviewSources(list, map, id) {
  const sources = [];
  for (const group of [null, ...list.groups]) {
    for (const row of group ? group.parts : list.items) {
      if (
        row.id === id &&
        row.status === "buy" &&
        purchase(row, group || { batches: 1 }, map.get(id))
      )
        sources.push({ group, row });
    }
  }
  return sources;
}
export function updateReviewed(list, sources, product, count) {
  if (
    !sources.length ||
    (product && (!Number.isInteger(count) || count < 1 || count > 999))
  )
    throw Error("Tarkista pakkausmäärä (1–999).");
  const { group, row } = sources[0];
  if (product && sources.length === 1) {
    if (!group) {
      list.items[list.items.indexOf(row)] = productRow(product, count);
      return;
    }
    if (count % group.batches === 0) {
      if (row.explicit)
        Object.assign(row, productRow(product, count / group.batches));
      else
        Object.assign(row, {
          id: product.sokId,
          count: count / group.batches,
          explicit: true,
          confirmed: true,
        });
      return;
    }
  }
  // An aggregate override belongs to the shopping list, never the saved recipe.
  for (const source of sources) {
    if (source.group) source.row.status = "omit";
    else list.items.splice(list.items.indexOf(source.row), 1);
  }
  // A fully removed group must not remain as an empty item on the list.
  list.groups = list.groups.filter(
    (g) =>
      !sources.some((s) => s.group === g) ||
      g.parts.some((r) => r.status !== "omit"),
  );
  if (product) list.items.push(productRow(product, count));
}
export function nutrition(g, map) {
  let foods = 0,
    protein = 0,
    known = 0,
    kcal = 0,
    energy = 0;
  for (const r of g.parts) {
    const p = map.get(r.id),
      d = p?.details,
      n = d?.nutrition;
    if (r.status === "omit" || d?.food === false) continue;
    foods++;
    if (!n || n.state !== "asSold" || !r.confirmed) continue;
    const value = required(r, g);
    if (!value || n.basis !== d.measure) continue;
    const amount =
      value.unit === n.basis
        ? value.amount
        : value.unit === "pkt"
          ? value.amount * d.net
          : null;
    if (!amount) continue;
    if (n.protein != null) {
      known++;
      protein += (amount * n.protein) / 100;
    }
    if (n.kcal != null) {
      energy++;
      kcal += (amount * n.kcal) / 100;
    }
  }
  return { protein, known, foods, kcal, energy };
}
export async function basket({ lines, pending }, map) {
  if (
    pending.length ||
    !lines.length ||
    lines.some(
      (r) =>
        !/^\d{1,18}$/.test(r.id) ||
        !available(map.get(r.id)) ||
        !Number.isInteger(r.count) ||
        r.count < 1 ||
        r.count > 999,
    )
  )
    throw Error("Tarkista tuotteet ja määrät ennen siirtoa.");
  const data = lines
    .map((r) => "id=" + r.id + "_" + r.count + "_KPL")
    .join("&");
  const stream = new Blob([data])
    .stream()
    .pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (bytes.length > 6000) throw Error("Jaa pitkä lista pienempiin osiin.");
  return (
    "https://www.s-kaupat.fi/ostoskoriin/" +
    encodeURIComponent(btoa(String.fromCharCode(...bytes))) +
    "?title=Ostoslista"
  );
}
