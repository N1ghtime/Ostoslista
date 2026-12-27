import { validate, initial, check } from "./data.mjs";
const endpoint = "https://ostoslista-koti.ostoslista-web.workers.dev/list";
const encoder = new TextEncoder();
const encode = (bytes) => {
  let raw = "";
  for (let i = 0; i < bytes.length; i += 4096)
    raw += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};
const decode = (s) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (x) =>
    x.charCodeAt(0),
  );
export const secret = () => encode(crypto.getRandomValues(new Uint8Array(32)));
export function invitation(key) {
  return "https://n1ghtime.github.io/Ostoslista/#koti=" + key;
}
export function inviteKey(str) {
  const url = new URL(str.trim());
  const key = url.hash.match(/^#koti=([A-Za-z0-9_-]{43})$/)?.[1];
  check(
    url.origin === "https://n1ghtime.github.io" &&
      url.pathname === "/Ostoslista/" &&
      key &&
      encode(decode(key)) === key,
    "Virheellinen kutsulinkki.",
  );
  return key;
}
// Explicit projection keeps thumbnails, photo, recipe URLs and personal settings local.
export function portable(list) {
  const fields = (obj, keys) =>
    Object.fromEntries(
      keys
        .split(" ")
        .filter(
          (k) =>
            Object.hasOwn(obj, k) &&
            obj[k] != null &&
            ["string", "boolean", "number"].includes(typeof obj[k]),
        )
        .map((k) => [k, obj[k]]),
    );
  const item = (r) =>
    fields(
      r,
      "term raw id count status explicit confirmed amount unit decision round conditional section hi optional",
    );
  const clean = {
    title: list.title,
    items: list.items.map(item),
    groups: list.groups.map((g) => ({
      ...fields(g, "name icon servings base batches"),
      parts: g.parts.map(item),
    })),
  };
  validate({ ...initial(), lists: [clean] });
  return clean;
}
export const packList = (list) =>
  JSON.stringify({
    format: "ostoslista-one",
    version: 1,
    list: portable(list),
  });
export function unpackList(text) {
  check(text.length <= 1000000);
  const d = JSON.parse(text);
  check(d?.format === "ostoslista-one" && d.version === 1);
  return portable(d.list);
}
async function keys(secretText) {
  const material = await crypto.subtle.importKey(
    "raw",
    decode(secretText),
    "HKDF",
    false,
    ["deriveBits", "deriveKey"],
  );
  const params = (name) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: encoder.encode("ostoslista-household-v1"),
    info: encoder.encode(name),
  });
  const token = encode(
    new Uint8Array(
      await crypto.subtle.deriveBits(params("access"), material, 256),
    ),
  );
  const key = await crypto.subtle.deriveKey(
    params("content"),
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { token, key };
}
export async function exchange(room, method, list, send = fetch) {
  const { key, token } = await keys(room.key);
  const headers = {
    Authorization: "Bearer " + token,
    "X-Revision": String(room.revision),
  };
  if (room.owner && (method === "DELETE" || !room.revision))
    headers["X-Owner"] = room.owner;
  const nonce = () => crypto.getRandomValues(new Uint8Array(12));
  const alg = (iv, n) => ({
    name: "AES-GCM",
    iv,
    additionalData: encoder.encode("ostoslista-v1-" + n),
  });
  let body;
  if (method === "PUT") {
    const data = encoder.encode(packList(list));
    check(
      data.length <= 119900,
      "Lista on liian suuri yhteiskäyttöön. Voit lähettää sen tiedostona.",
    );
    const iv = nonce();
    const bytes = new Uint8Array(
      await crypto.subtle.encrypt(alg(iv, room.revision + 1), key, data),
    );
    const buffer = new Uint8Array(12 + bytes.length);
    buffer.set(iv);
    buffer.set(bytes, 12);
    body = encode(buffer);
    headers["Content-Type"] = "text/plain";
  }
  const result = await send(endpoint, {
    method,
    headers,
    body,
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(12000),
  });
  if (result.status === 204) return null;
  if (!result.ok)
    throw Object.assign(
      Error(
        {
          404: "Lista on poistettu tai vanhentunut.",
          409: "Listaa muutettiin toisella laitteella.",
          429: "Liian monta päivitystä. Odota hetki.",
        }[result.status] || "Jakaminen epäonnistui.",
      ),
      { status: result.status },
    );
  const { revision, cipher } = await result.json();
  check(Number.isSafeInteger(revision) && revision > room.revision);
  if (method === "PUT") return { revision };
  check(typeof cipher === "string" && cipher.length <= 160000);
  const b = decode(cipher);
  const plain = await crypto.subtle.decrypt(
    alg(b.slice(0, 12), revision),
    key,
    b.slice(12),
  );
  return { revision, list: unpackList(new TextDecoder().decode(plain)) };
}
