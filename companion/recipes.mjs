// Shared by the PWA, offline file import and the optional single-user reader.
// Extract only inert text. Never mount, evaluate or fetch anything from HTML.
export const sites = {
  "myllynparas.fi": "reseptit/",
  "yhteishyva.fi": "reseptit/",
  "k-ruoka.fi": "reseptit/",
  "valio.fi": "reseptit/",
  "snellman.fi": "fi/reseptit/",
  "kotikokki.net": "reseptit/nayta/",
  "soppa365.fi": "reseptit/",
  "meillakotona.fi": "reseptit/",
  "martat.fi": "reseptit/",
  "kinuskikissa.fi": "",
  "arla.fi": "reseptit/",
  "jalotofu.fi": "reseptit/",
  "hk.fi": "reseptit/",
  "atria.fi": "reseptit/",
  "hellapoliisi.fi": "reseptit/",
  "kotiliesi.fi": "ruoka/",
  "sydanmerkki.fi": "reseptit/",
  "vegaaniliitto.fi": "reseptit/",
};
export function recipeURL(raw) {
  const u = new URL(raw.trim()),
    host = u.hostname.replace(/^www\./, "");
  const path = decodeURIComponent(u.pathname.slice(1));
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !Object.hasOwn(sites, host) ||
    !path.startsWith(sites[host]) ||
    !/^[-\p{L}0-9_/.]+$/u.test(path) ||
    path.length > 400 ||
    !/^[-\p{L}0-9_]/u.test(path.slice(sites[host].length)) ||
    path.includes("..") ||
    (host === "kinuskikissa.fi" && !/^[\p{L}0-9-]+\/?$/u.test(path))
  )
    throw Error("Käytä tuettua HTTPS-reseptilinkkiä.");
  return u.origin + u.pathname;
}
const spaces = (s) => s.replace(/\s+/g, " ").trim();
const plain = (s) =>
  spaces(
    s
      .replace(/<[^>]*>/g, " ")
      .replace(/&#44;?/g, ",")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)),
  );
const fractions = {
  "¼": "0.25",
  "½": "0.5",
  "¾": "0.75",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅕": "0.2",
  "⅛": "0.125",
  "⅜": "0.375",
  "⅝": "0.625",
  "⅞": "0.875",
};
const number = "(?:\\d+\\/\\d+|\\d+(?:[.,]\\d+)?)";
const units =
  "ruokalusikallista|teelusikallista|kilogrammaa|grammaa|kappaletta|kiloa|rkl|tl|kg|mg|ml|cl|dl|litraa?|l|g|kpl|pss?|pkt|rs|prk|pussia?|pakettia?|rasiaa?|tölkkiä?|purkkia?|tlk|palaa?|viipaletta|kynttä|ripaus";
const amount = new RegExp(
  "^(" +
    number +
    ")(?:\\s*[-–—]\\s*(" +
    number +
    "))?\\s*(" +
    units +
    ")?(?![a-zäöå]|\\d)",
  "i",
);
function numeric(x) {
  if (!x) return null;
  if (x.includes("/")) {
    let [a, b] = x.split("/").map(Number);
    return b ? a / b : null;
  }
  return +x.replace(",", ".");
}
function normalize(s) {
  return spaces(
    s
      .replace(/^[•*·-]\s*/, "")
      .replace(/^(?:noin\b|n\.)\s*/i, "")
      .replace(/−/g, "–"),
  )
    .replace(/^(\d+)\s+([¼½¾⅓⅔⅕⅛⅜⅝⅞])/, "$1$2")
    .replace(/(\d+)\s+(\d+)\/(\d+)/g, (_, n, a, b) =>
      +b ? String(+n + a / b) : _,
    )
    .replace(/(\d+)?\s*([¼½¾⅓⅔⅕⅛⅜⅝⅞])/g, (_, a, b) =>
      a ? String(+a + numeric(fractions[b])) : " " + fractions[b],
    )
    .trim();
}
const factor = {
  kg: 1000,
  mg: 0.001,
  g: 1,
  l: 1000,
  litra: 1000,
  litraa: 1000,
  dl: 100,
  cl: 10,
  ml: 1,
  tl: 5,
  rkl: 15,
};
export function measure(n, u) {
  return {
    amount: n * (factor[u] || 1),
    unit: ["g", "kg", "mg"].includes(u) ? "g" : factor[u] ? "ml" : "kpl",
  };
}
export function ingredient(raw, section = "") {
  const optional =
    /\b(?:halutessasi|haluttaessa|tarvittaessa|valinnainen|maun mukaan|koristeluun)\b/i.test(
      raw + " " + section,
    );
  let s = normalize(
      raw
        .replace(/^\s*[-•·]\s*/, "")
        .replace(
          /\(?(?:halutessasi|haluttaessa|tarvittaessa|valinnainen|maun mukaan)\)?/gi,
          "",
        )
        .trim(),
    ),
    m = s.match(amount),
    n = numeric(m?.[1]),
    hi = numeric(m?.[2]),
    unit = m?.[3]?.toLowerCase() || "kpl";
  unit =
    {
      ruokalusikallista: "rkl",
      teelusikallista: "tl",
      kilogrammaa: "kg",
      grammaa: "g",
      kappaletta: "kpl",
      kiloa: "kg",
    }[unit] || unit;
  let rest = s.slice(m?.[0].length || 0).trim();
  const times = s.match(
    new RegExp(
      "^(" +
        number +
        ")\\s*[x×]\\s*(" +
        number +
        ")\\s*(kg|g|ml|cl|dl|l|kpl)\\b\\s*",
      "i",
    ),
  );
  if (times) {
    n = numeric(times[1]) * numeric(times[2]);
    unit = times[3].toLowerCase();
    rest = s.slice(times[0].length).trim();
  }
  // Responsive layouts sometimes repeat the whole display amount.
  if (!times && m && rest.startsWith(m[0].trim() + " "))
    rest = rest.slice(m[0].trim().length).trim();
  const equiv = rest.match(/^\(([^)]*)\)/);
  if (equiv && m) {
    const prefix = spaces(m[0] + " " + equiv[0]);
    if (rest.startsWith(equiv[0] + " " + prefix + " "))
      rest = rest.slice(equiv[0].length + 1 + m[0].trim().length).trim();
  }
  const pack = equiv?.[1].match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|dl|l)\b/i);
  if (pack && !factor[unit] && n) {
    let w = numeric(pack[1]);
    n *= w;
    if (hi) hi *= w;
    unit = pack[2].toLowerCase();
  }
  if (equiv && /\d/.test(equiv[1])) rest = rest.slice(equiv[0].length).trim();
  const conditional = /jos et keitä.*1 litra/i.test(rest);
  const optionalFat =
    !n &&
    /(?:paistamiseen|voiteluun)/i.test(rest + " " + section) &&
    /^(?:voi(?:ta)?|(?:rypsi|oliivi|ruoka)?öljyä?|margariinia?)(?:\s|$)/iu.test(
      rest,
    );
  if (optionalFat)
    rest = rest.replace(/\s+(paistamiseen|voiteluun).*$/i, "").trim();
  if (
    (n !== null && (!(n > 0) || n > 1e8)) ||
    (hi !== null && (!(hi > 0) || hi > 1e8))
  )
    throw Error("Tarkista ainesmäärä.");
  const choices = rest
    .split(/\(huom/i)[0]
    .split(/\s+tai\s+/i)
    .map(spaces)
    .filter(Boolean);
  return {
    raw,
    section,
    term: choices[0] || raw,
    choices,
    amount: n,
    hi,
    unit,
    conditional,
    optional: optional || optionalFat,
    decision:
      conditional ||
      !!hi ||
      choices.length > 1 ||
      !n ||
      /(\+|\btai\b)/i.test(rest),
    status: optional || optionalFat ? "omit" : "buy",
    id: null,
    count: 1,
  };
}
export function readLines(input) {
  if (!input.trim() || input.length > 60000) throw Error("Tarkista ainesosat.");
  const heading = input.match(
    /^(?:ainekset|ainesosat|raaka-aineet)\s*:?\s*$/im,
  );
  if (heading) input = input.slice(heading.index + heading[0].length);
  let section = "",
    pending = "",
    rows = [];
  for (let line of input.split(/\r?\n/).map(spaces).filter(Boolean)) {
    if (
      /^(ohje(et)?|valmistus(ohje(et)?)?|työvaiheet|valmistaminen|ohjeet|ajastimet|lisää ainekset ostoskoriin|ravintosisältö|kommentit)\b/i.test(
        line,
      )
    )
      break;
    if (
      /^(ainekset|ainesosat|annosmäärä|\d+\s*(?:[–-]\s*\d+\s*)?annosta|palauta|n\. .*€)/i.test(
        line,
      )
    )
      continue;
    if (
      /^(munamaito|pinnalle|pohja|täyte|kastike|vuoan voiteluun|voiteluun|taikina|koristeluun|kuorrutus|lisäksi|tarjoiluun|liemi|[^\d]{1,60}:)$/i.test(
        line,
      )
    ) {
      section = line.replace(/:$/, "");
      continue;
    }
    if (/^tai\s/i.test(line) && rows.length) {
      rows.at(-1).raw += " " + line;
      continue;
    }
    if (/^pinnalle:\s+/i.test(line)) {
      section = "Pinnalle";
      line = line.replace(/^pinnalle:\s+/i, "");
    }
    line = spaces(pending + " " + line);
    pending = "";
    const m = normalize(line).match(amount);
    if (m && normalize(line) === m[0].trim()) {
      pending = line;
      continue;
    }
    rows.push({ raw: line, section });
  }
  if (pending) rows.push({ raw: pending, section });
  if (
    !rows.length ||
    rows.length > 180 ||
    rows.some((r) => r.raw.length > 1000)
  )
    throw Error("Tarkista ainesrivien määrä.");
  return rows.map(({ raw, section }) => ingredient(raw, section));
}
export function extract(html, url = "") {
  if (html.length > 4_000_000) throw Error("Liian suuri sivu.");
  const found = [];
  function visit(obj) {
    if (Array.isArray(obj)) return obj.forEach(visit);
    if (!obj || typeof obj !== "object") return;
    if (
      [obj["@type"]].flat().includes("Recipe") &&
      Array.isArray(obj.recipeIngredient) &&
      obj.recipeIngredient.length
    )
      found.push(obj);
    visit(obj["@graph"]);
    visit(obj.mainEntity);
  }
  for (const match of html.matchAll(
    /<script\b[^>]*ld(?:\+|&#x2b;|&#43;)json[^>]*>([\s\S]*?)<\/script\s*>/gi,
  )) {
    try {
      visit(JSON.parse(match[1]));
    } catch {}
  }
  const title = plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "");
  const score = (r) =>
    Number(
      !!url &&
        [r.url, r["@id"]].some(
          (v) => typeof v === "string" && v.split("#")[0] === url,
        ),
    ) *
      4 +
    Number(!!title && title.toLowerCase() === String(r.name).toLowerCase());
  found.sort((a, b) => score(b) - score(a));
  if (
    found.length > 1 &&
    score(found[0]) === score(found[1]) &&
    JSON.stringify(found[0].recipeIngredient) !==
      JSON.stringify(found[1].recipeIngredient)
  )
    throw Error("Sivulla on useita reseptejä. Liitä ainekset.");
  const r = found[0];
  let lines =
    r?.recipeIngredient
      .map((v) => plain(typeof v === "string" ? v : v.name || ""))
      .filter(Boolean) || [];
  let yieldText = String(r?.recipeYield || "").slice(0, 80);
  if (!lines.length) {
    const block = html
      .split(/class=["']e-instructions["']/i)[1]
      ?.split(/<h[12]|<\/section>/i)[0];
    if (block) {
      for (const p of block.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
        if (/^\d+[.)]/.test(plain(p[1]))) break;
        lines.push(
          ...p[1]
            .split(/<br\s*\/?>/gi)
            .map(plain)
            .filter(Boolean),
        );
      }
      yieldText = html.match(/\d+\s+annosta/i)?.[0] || "";
    } else {
      const area =
        html
          .split(/<h[2-4][^>]*>\s*(?:ainekset|ainesosat)[^<]*<\/h[2-4]>/i)[1]
          ?.split(/<h2|<button|<\/section>/i)[0] || "";
      lines = Array.from(
        area.matchAll(/<(li|tr|h[34])\b[^>]*>([\s\S]*?)<\/\1>/gi),
        (m) => plain(m[2]) + (m[1].startsWith("h") ? ":" : ""),
      );
    }
  }
  if (!lines.length) {
    lines = Array.from(
      html.matchAll(
        /<([a-z0-9]+)\b[^>]*itemprop=["']recipeIngredient["'][^>]*>([\s\S]*?)<\/\1>/gi,
      ),
      (m) => plain(m[2]),
    ).filter(Boolean);
  }
  if (!lines.length || lines.length > 200)
    throw Error("Ainesosia ei löytynyt. Liitä ainekset.");
  const sections = [];
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    let group = "",
      groups = [];
    for (const row of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      if (/<th[^>]*rowgroup/i.test(row[1])) group = plain(row[1]);
      else if (/<td/i.test(row[1])) groups.push(group);
    }
    if (groups.length === lines.length && groups.some(Boolean)) {
      sections.push(...groups);
      break;
    }
  }
  if (!sections.length)
    for (const m of html.matchAll(
      /<h5[^>]*>([^<]*)<\/h5>\s*<ul[^>]*recipe-ingredients[^>]*>([\s\S]*?)<\/ul>/gi,
    ))
      for (const _ of m[2].matchAll(/<li\b/g)) sections.push(plain(m[1]));
  if (sections.length === lines.length)
    lines = lines.map((l, i) =>
      sections[i] && sections[i] !== sections[i - 1]
        ? sections[i] + ":\n" + l
        : l,
    );
  const text = lines.join("\n");
  readLines(text);
  const duration = String(r?.totalTime || "").match(
    /^PT(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?$/i,
  );
  const minutes =
    duration && Number(duration[1] || 0) * 60 + Number(duration[2] || 0);
  return {
    ...(minutes > 0 && minutes <= 10080 ? { minutes } : {}),
    name: plain(String(r?.name || title || "Resepti")).slice(0, 160),
    yieldText,
    text,
  };
}
export const baseServings = (s) =>
  /(\d)\s*[-–]\s*\d/.test(s) ? null : Number(s.match(/\d+/)?.[0]) || null;
