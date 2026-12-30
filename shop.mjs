import { measure } from "./recipes.mjs";
export const lower = (s) =>
  s.toLocaleLowerCase("fi").trim().replace(/\s+/g, " ");
const aliases = Object.fromEntries(
  Object.entries({
    mandariini: "mandariineja mandariinit klementiini klementiinejä",
    klementiini: "satsuma satsumia",
    paprikajauhe: "paprikajauhetta",
    curry: "currya",
    mantelijauhe: "mantelijauhetta",
    leivinjauhe: "leivinjauhetta",
    kaakaojauhe: "kaakaojauhetta",
    tomusokeri: "tomusokeria",
    nonparelli: "nonparelleja nonparellit",
    lihaliemikuutio: "lihaliemikuutiot lihaliemikuutiota",
    kasvisliemikuutio: "kasvisliemikuutiot kasvisliemikuutiota",
    soijakastike: "soijakastiketta",
    mustapippurirouhe: "mustapippurirouhetta",
    pippurirouhe: "pippurirouhetta",
    porkkanaraaste: "porkkanaraastetta",
    kaurakerma: "kaurakermaa",
    öljyseos: "öljyseosta",
    salaatti: "salaattia jääsalaatti jääsalaattia",
    banaani: "banaania banaaneja",
    margariini: "margariinia kasvirasvalevite kasvirasvalevitettä",
    sokeri: "sokeria",
    jauho: "jauhoja",
    mozzarella: "mozzarellaa mozzarellajuusto",
    makaroni:
      "makaronia makaroneja makarooneja makaroonia makarooni sarvimakaronia täysjyvämakaronia",
    jauheliha: "jauhelihaa naudanjauhelihaa naudanjauheliha paistijauhelihaa",
    maito: "maitoa maitojuomaa maitojuoma maidon",
    juustokerma: "juustokermaa",
    cheddar: "cheddaria",
    kevytmaito: "kevytmaitoa",
    kananmuna:
      "munaa muna munia munat kananmunia kananmunaa kananmuna kananmunat",
    sipuli: "sipulia sipulit sipulin sipuleita",
    tomaatti: "tomaattia tomaatteja",
    porkkana: "porkkanaa porkkanoita",
    peruna: "perunaa perunoita",
    voi: "voita",
    suola: "suolaa",
    juusto: "juustoa",
    mustapippuri: "mustapippuria",
    valkopippuri: "valkopippuria",
    basilika: "basilikaa",
    timjami: "timjamia",
    maitorahka: "maitorahkaa rahka rahkaa",
    ikaffe: "ikafe i-kaffe",
    vaippa: "vaipat vaippoja",
    teippivaippa: "teippivaipat teippivaippoja",
    housuvaippa: "housuvaipat housuvaippoja",
    konetiskitabletti:
      "konetiskitbl konetiskitabletit astianpesutabletit astianpesutabletti koneastianpesutabletti koneastianpesutabletit konetiskitabletteja",
    maissinaksu: "naksuja naksut maissinaksut maissinaksuja",
    lastenateria:
      "suolaset purkkisuolaset lastenaterioita lastenruoka lastenruokaa",
    puuro: "pussipuuro pussipuurot puuroa puurot",
    viinirypäle: "viinirypäleet rypäleet viinirypäleitä",
    tomaattimurska: "tomaattimurskaa",
    tomaattipyree: "tomaattipyreetä tomaattisosetta",
    valkosipuli:
      "valkosipulin valkosipulinkynsi valkosipulinkynnet valkosipulia valkosipulinkynttä",
    ruokakerma: "ruokakermaa",
    pastakastike: "pastakastiketta",
    kesäkurpitsa: "kesäkurpitsaa",
    paprika: "paprikat paprikaa paprikoita paprikan",
    kurkku: "kurkkua kurkut kurkkuja",
    ranskankerma: "ranskankermaa",
    vehnäjauho: "vehnäjauhot vehnäjauhoja vehnäjauhoa",
    kaurahiutale: "kaurahiutaleita kaurahiutaleet",
    hunaja: "hunajaa",
    öljy: "öljyä ruokaöljyä ruokaöljy",
    kerma: "kermaa kuohukermaa kuohukerma",
    persilja: "persiljaa",
    mauste: "maustetta",
    maustepippuri: "maustepippuria maustepippurit",
    suolainen: "suolaista",
    juustoraaste: "juustoraastetta emmentalraastetta",
    emmental: "emmentalia",
    oregano: "oreganoa",
    pippurisekoitus: "pippurisekoitusta",

    omena: "omenaa omenoita",
    kaurajuoma: "kauramaito kauramaitoa kaurajuomaa",
    kana: "kanaa kanan broileria broileri broilerin",
    jogurtti: "jugurtti jogurttia jugurttia",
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
  "n iso pieni hienonnettuna hienonnettu hienonnettua paloiteltuna paistamiseen voiteluun silputtuna silputtua rouhittua murskattuna kuutioituna hienonnettua pilkottuna tuoretta kuivattua jauhettuna rasvaa ripaus noin tai jauhettua pala hienoa isoa pientä raastettuna mielellään esim g kg ml dl l kpl tl rkl prk ps pkt".split(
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
  // Cart quantities for eggs use the carton count. Keep the weight for nutrition.
  if (p && /\b(?:kananmunat?|munat)\b/i.test(p.name)) {
    const count = p.name.match(/\b(?:XS|S|M|L|XL)\s?(\d{1,2})\b/i);
    if (count && +count[1] > 1) return measure(+count[1], "kpl");
  }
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
    titleTokens: tokenize(p.name),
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
  maitorahka: /^(?:maito)?rahka$/,
  vaippa: /vaippa$/,
  teippivaippa: /^teippivaippa$/,
  housuvaippa: /^housuvaippa$/,
  tomaattimurska: /^tomaattimurska$/,
  maito: /^(?:(?:täys|kevyt|rasvaton|uht)?maito|maitojuoma)$/,
  kevytmaito: /^kevytmaito$/,
  öljy: /^(?:kasvi|ruoka|rypsi|rapsi|oliivi|auringonkukka|avokado|maissi|kookos|seesami|pähkinä|pellava)?öljy$/,
  sokeri: /^(?:hieno|kide|ruoko|talous)?sokeri$/,
  vesi: /^(?:lähde|juoma)?vesi$/,
  sipuli: /^(?:puna|kelta|salotti)?sipuli$/,
  valkosipuli: /^valkosipuli$/,
  kananmuna: /^(?:luomu)?kananmun(a|at|ia)$/,
  tomaatti: /^(?:kirsikka|luumu|terttu)?tomaatti$/,
  juusto: /juusto$/,
  jauheliha: /jauheliha$/,
  juustokerma: /juustokerma$/,
  juustoraaste: /^(?:[a-zäöå]*juusto|emmental)?raaste$/,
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
  return (words, text, p) => {
    if (p.details?.food === false) return false;
    const cat = lower(p.category || "");
    // A flavour or a claim on a prepared food is not the ingredient itself.
    if (cat && terms.length) {
      if (terms.includes("öljy") && !cat.includes("öljy")) return false;
      if (terms.includes("sokeri") && !cat.includes("soker")) return false;
      if (terms.includes("suola") && !/suola|mauste/.test(cat)) return false;
      if (terms.includes("kananmuna") && !/munat|kananmun/.test(cat))
        return false;
      if (
        terms.some((t) =>
          [
            "basilika",
            "persilja",
            "timjami",
            "oregano",
            "tilli",
            "korianteri",
            "ruohosipuli",
            "rosmariini",
          ].includes(t),
        ) &&
        !/yrti|yrt|mauste|vihanne/.test(cat)
      )
        return false;
    }
    if (
      terms.includes("öljy") &&
      /kasvo|parta|ihoöljy|hius|hoitoöljy|margariini|levite|juusto/.test(text)
    )
      return false;
    if (
      terms.includes("sokeri") &&
      /vähemmän|ilman lisättyä|ketsuppi/.test(text)
    )
      return false;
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
// Restrict typo recovery to a single long word. It can suggest, never confirm.
function near(a, b) {
  if (
    a === b ||
    a.length < 5 ||
    b.length < 5 ||
    Math.abs(a.length - b.length) > 1
  )
    return false;
  if (b.length > a.length) return near(b, a);
  let i = 0;
  while (a[i] === b[i] && i < b.length) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}
const ambiguous = new Set([
  "kana",
  "liha",
  "kala",
  "juusto",
  "kerma",
  "öljy",
  "mauste",
  "puuro",
  "vaippa",
  "lastenateria",
  "suolainen",
]);
const byName = new Intl.Collator("fi").compare;
const rankOrder = (a, b) => b.score - a.score || byName(a.p.name, b.p.name);
// Keep a sorted prefix for short result pages. Most later candidates need
// only one comparison, even when a blank query matches the entire catalogue.
function keepBest(rows, p, score, limit) {
  if (limit <= 0) return;
  const item = { p, score };
  if (limit > 128) {
    rows.push(item);
    return;
  }
  if (rows.length === limit && rankOrder(rows[limit - 1], item) <= 0) return;
  let low = 0,
    high = rows.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (rankOrder(rows[mid], item) <= 0) low = mid + 1;
    else high = mid;
  }
  rows.splice(low, 0, item);
  if (rows.length > limit) rows.pop();
}
export function rank(
  index,
  query,
  { pref, filter = {}, store, recipe = false, row, limit = 60 } = {},
) {
  const q = lower(query),
    terms = [...new Set(recipe ? tokens(q) : q.split(" ").filter(Boolean))];
  const canonical = tokens(q);
  const allowTypo =
    terms.length === 1 &&
    /^[a-zåäö]{5,32}$/.test(terms[0]) &&
    !/^(?:maido|laktoo|glute|vegaan)/.test(terms[0]);
  const fuzzy = [],
    ranked = [],
    compatible = constraints(q, terms);
  for (const {
    p,
    title,
    titleTokens,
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
    if (!available(p) || price(p, store)?.available === false) continue;
    let score = preferred ? 10000 : 0,
      matched = false;
    if (q && title === q) score += 150;
    for (const word of terms) {
      const exact = words.includes(word),
        suffix =
          recipe && word.length >= 4 && words.some((w) => w.endsWith(word)),
        partial =
          text.includes(word) || (!recipe && purchaseTerms.includes(word));
      const equivalent =
        !recipe &&
        Object.hasOwn(aliases, word) &&
        (words.includes(aliases[word]) ||
          (aliases[word] === "vaippa" &&
            words.some((w) => w.endsWith("vaippa"))));
      if (!recipe && !partial && !equivalent && !preferred) {
        score = -1;
        break;
      }
      if (!recipe || word.length < 3 || /^\d/.test(word)) {
        score += exact ? 10 : equivalent ? 8 : partial ? 3 : 0;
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
    if (recipe && !preferred && !compatible(words, text, p)) continue;
    const typo = score < 0 || (recipe && !preferred && !matched);
    if (
      typo &&
      (ranked.length || !allowTypo || !words.some((w) => near(terms[0], w)))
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
    if (
      recipe &&
      p.category &&
      /kuivat/.test(q) &&
      /yrtit/i.test(p.category) &&
      !preferred
    )
      score -= 12;
    if (q && title === q) score += 40;
    // A close text match takes priority over an incidental brand or flavour.
    if (
      canonical.length === 1 &&
      (titleTokens ?? tokenize(title)).includes(canonical[0])
    )
      score += 9;
    if (recipe && row?.amount) {
      const size = net(p),
        need = measure(row.amount, row.unit);
      if (size?.unit === need.unit && size.amount === need.amount) score += 9;
    }
    keepBest(typo ? fuzzy : ranked, p, score, limit);
  }
  return (ranked.length ? ranked : fuzzy)
    .sort(rankOrder)
    .slice(0, limit)
    .map((r) => r.p);
}
export const prefKey = (s) => "s:" + keyTerm(s);
export function rememberChoice(s, term, p) {
  if (!term?.trim()) return;
  const key = prefKey(term);
  s.preferences[key] = p.sokId;
  const words = tokens(term);
  if (words.length) s.preferences["fi:" + words.join(" ")] = p.sokId;
  if (s.learning) delete s.learning[key];
}
// Only deliberate, repeated choices count. A refusal suppresses prompts for that pair.
export function observeChoice(s, term, p) {
  if (
    s.learnEnabled === false ||
    !term ||
    !p ||
    term.length > 160 ||
    lower(term) === lower(p.name) ||
    !/[a-zäöå]{3}/i.test(term)
  )
    return false;
  const k = prefKey(term);
  if (
    s.preferences[k] === p.sokId ||
    s.preferences["fi:" + tokens(term).join(" ")] === p.sokId
  )
    return false;
  s.learning ||= {};
  const old = s.learning[k];
  if (old?.id === p.sokId && old.times === 2) return false;
  const times = old?.id === p.sokId ? 2 : 1;
  if (!old && Object.keys(s.learning).length >= 256)
    delete s.learning[Object.keys(s.learning)[0]];
  s.learning[k] = { id: p.sokId, times };
  return times === 2;
}
// Handwritten shorthand often differs from the name on the packaging.
const shoppingTerms = new Map(
  Object.entries({
    cremefraiche: "creme fraiche",
    pitsajuusto: "juustoraaste",
    pizzajuusto: "juustoraaste",
    pitsajauho: "pizzajauho",
    possupötkö: "possun sisäfilee",
    kanafilee: "kanan fileeleike",
    juustodippi: "juustokastike",
    paprikamauste: "paprika jauhettu",
    currymauste: "curry",
    fajitamauste: "fajitamausteseos",
    pennepasta: "penne pasta",
    leivinpaperi: "leivinarkki",
    tomaattipyre: "tomaattipyree",
    "turkkilainen jugu": "turkkilainen jogurtti",
    purkka: "purukumi",
    "lasten purukumi": "purukumi",
    housuvaipat: "housuvaippa",
  }),
);
export function suggest(row, index, prefs, store, { shopping = false } = {}) {
  const pref =
    prefs[prefKey(row.term)] ||
    prefs[lower(row.term)] ||
    prefs["fi:" + tokens(row.term).join(" ")];
  const query = (shopping && shoppingTerms.get(lower(row.term))) || row.term;
  const options = {
    recipe: !shopping,
    row,
    pref,
    store,
    limit: 2,
  };
  // Large scans can have dozens of already-known products.
  const saved =
    shopping &&
    pref &&
    index.find(
      ({ p }) =>
        p.sokId === pref &&
        available(p) &&
        price(p, store)?.available !== false,
    );
  let list = saved ? [saved.p] : rank(index, query, options);
  if (!list.length && query !== row.term) list = rank(index, row.term, options);
  const p = list[0];
  row.id = p?.sokId || null;
  row.confidence = !p
    ? "none"
    : p.sokId === pref
      ? "saved"
      : list.length > 1
        ? "choices"
        : "possible";
  const keys = tokens(row.term);
  const named =
    p && keyTerm(row.term) === keyTerm(p.name) && !ambiguous.has(keys[0]);
  const single =
    keys.length === 1 &&
    !ambiguous.has(keys[0]) &&
    tokenize(p?.name || "").includes(keys[0]);
  row.confirmed = !!p && (p.sokId === pref || (!list[1] && (single || named)));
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
  let carbohydrate = 0,
    fat = 0,
    carbKnown = 0,
    fatKnown = 0,
    foods = 0,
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
    if (n.carbohydrate != null) {
      carbKnown++;
      carbohydrate += (amount * n.carbohydrate) / 100;
    }
    if (n.fat != null) {
      fatKnown++;
      fat += (amount * n.fat) / 100;
    }
    if (n.protein != null) {
      known++;
      protein += (amount * n.protein) / 100;
    }
    if (n.kcal != null) {
      energy++;
      kcal += (amount * n.kcal) / 100;
    }
  }
  return {
    protein,
    known,
    foods,
    kcal,
    energy,
    carbohydrate,
    fat,
    carbKnown,
    fatKnown,
  };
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
