import { check, familyProducts, sha } from "./data.mjs";
import { validKey } from "./family-wire.mjs";

// Stable product buckets keep a small edit from shifting every subsequent part.
// Image bytes occur once per unique picture, independently of price updates.
async function blocks(c) {
  const products = Array.from({ length: 32 }, () => []),
    images = Array.from({ length: 32 }, () => []);
  const pictures = new Map();
  for (const product of c.products) {
    const { imageRef, picture, ...p } = product;
    if (imageRef) {
      if (!pictures.has(imageRef)) {
        const hash = await sha(imageRef);
        pictures.set(imageRef, hash);
        images[parseInt(hash.slice(0, 2), 16) % images.length].push([
          hash,
          imageRef,
        ]);
      }
      p.picture = pictures.get(imageRef);
    }
    p.prices ??= [];
    products[Number(p.sokId.slice(-6)) % products.length].push(p);
  }
  const chunks = [];
  const enc = new TextEncoder();
  let bytes = 0;
  for (const [type, buckets] of [
    ["p", products],
    ["i", images],
  ]) {
    const key = (r) => (type === "p" ? r.sokId : r[0]);
    for (const bucket of buckets) {
      bucket.sort((a, b) => (key(a) < key(b) ? -1 : 1));
      let rows = [],
        n = 0;
      for (const value of bucket) {
        const size = enc.encode(JSON.stringify(value)).length + 1;
        check(size < 490000, "Tuoterivi on liian suuri.");
        if (n + size > 490000) {
          chunks.push([type, rows]);
          rows = [];
          n = 0;
        }
        rows.push(value);
        n += size;
        bytes += size;
      }
      if (rows.length) chunks.push([type, rows]);
    }
  }
  check(
    chunks.length > 0 && chunks.length <= 1500 && bytes <= 134217728,
    "Luettelo ylittää perhejaon 128 Mt:n rajan.",
  );
  return chunks;
}
async function stage(db, wire, c, progress) {
  const chunks = await blocks(c),
    parts = [];
  for (const chunk of chunks) {
    const id = await wire.partId(chunk);
    if (!(await db.get("familyPart:" + id)))
      await db.put({
        ["familyPart:" + id]: await wire.seal("part/" + id, chunk),
      });
    parts.push(id);
    progress("Valmistellaan", parts.length, chunks.length);
  }
  const { source, date, scope, snapshot } = c;
  return {
    parts,
    count: c.products.length,
    meta: { source, date, scope, snapshot },
  };
}
export async function publishCatalog(db, wire, c, rev, progress) {
  const manifest = await stage(db, wire, c, progress);
  const { parts } = manifest;
  const { missing } = await wire.api("missing", { parts });
  const pending = new Set(missing);
  let sent = parts.length - pending.size;
  for (const part of parts) {
    if (!pending.has(part)) continue;
    const cipher = await db.get("familyPart:" + part);
    check(cipher);
    await wire.api("put", { part, cipher });
    progress("Lähetetään", ++sent, parts.length);
  }
  const revision = await wire.commit("catalog", rev, manifest, parts);
  return { rev: revision, manifest };
}
export async function pullCatalog(
  db,
  wire,
  manifest,
  progress,
  localOnly = false,
) {
  const { parts, count, meta } = manifest;
  check(
    Array.isArray(parts) &&
      parts.length > 0 &&
      parts.length <= 1500 &&
      parts.every(validKey) &&
      new Set(parts).size === parts.length,
  );
  check(Number.isSafeInteger(count) && count > 0 && count <= 100000);
  const photos = new Map(),
    products = [];
  let bytes = 0;
  for (const [n, id] of parts.entries()) {
    const key = "familyPart:" + id;
    const cached = await db.get(key);
    check(!localOnly || cached, "Luettelon vertailukopio puuttuu.");
    const cipher = cached || (await wire.api("get", { part: id })).cipher;
    const chunk = await wire.open("part/" + id, cipher, 500000);
    check(id === (await wire.partId(chunk)));
    bytes += new TextEncoder().encode(JSON.stringify(chunk)).length;
    check(bytes <= 134217728 + 20000);
    if (!cached) await db.put({ [key]: cipher });
    const [type, rows] = chunk;
    check(Array.isArray(rows));
    if (type === "p") products.push(...rows);
    else {
      check(type === "i");
      for (const [hash, image] of rows) {
        check(
          typeof image === "string" &&
            image.length <= 131072 &&
            hash === (await sha(image)),
        );
        photos.set(hash, image);
      }
    }
    progress("Vastaanotetaan", n + 1, parts.length);
  }
  check(count === products.length);
  for (const p of products) {
    check(!p.imageRef);
    if (p.picture) {
      check(photos.has(p.picture));
      p.imageRef = photos.get(p.picture);
      delete p.picture;
    }
  }
  return familyProducts(products, meta);
}
// Compare only the product fields and actual image data, not derived image IDs.
function equal(a, b) {
  if (!a || !b) return a === b;
  const clean = ({ picture, imageRef, prices = [], ...p }) =>
    JSON.stringify({ ...p, prices });
  return a.imageRef === b.imageRef && clean(a) === clean(b);
}
export function mergeCatalog(base, local, remote) {
  const index = (c) => new Map(c.products.map((p) => [p.sokId, p]));
  const orig = index(base),
    mine = index(local),
    theirs = index(remote);
  let conflict = false,
    dirty = false;
  for (const id of new Set([...orig.keys(), ...mine.keys()])) {
    const a = orig.get(id),
      b = mine.get(id),
      c = theirs.get(id);
    if (equal(a, b) || equal(b, c)) continue;
    if (!equal(a, c)) {
      conflict = true;
      continue;
    }
    if (b) theirs.set(id, b);
    else theirs.delete(id);
    dirty = true;
  }
  check(theirs.size && theirs.size <= 100000);
  return {
    catalog: dirty ? { products: [...theirs.values()] } : remote,
    dirty,
    conflict,
  };
}
