import { check } from "./data.mjs";
import { secret } from "./share.mjs";
const endpoint = "https://ostoslista-koti.ostoslista-web.workers.dev/family";
const text = new TextEncoder();
const encode = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};
const decode = (s) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (x) =>
    x.charCodeAt(0),
  );
export const validKey = (k) =>
  typeof k === "string" && /^[\w-]{43}$/.test(k) && encode(decode(k)) === k;
export function parseInvitation(value) {
  const code = value
    .trim()
    .replace(/^https:\/\/n1ghtime\.github\.io\/Ostoslista\/#perhe=/, "");
  const [family, key, ticket, ...extra] = code.split(".");
  check(
    !extra.length && [family, key, ticket].every(validKey),
    "Tarkista kutsulinkki tai -koodi.",
  );
  return { family, key, ticket };
}
export const newDevice = (name, invite) => ({
  family: invite?.family || secret(),
  key: invite?.key || secret(),
  token: secret(),
  device: secret(),
  name,
  admin: !invite,
});
export const grantHash = async (ticket) =>
  encode(new Uint8Array(await crypto.subtle.digest("SHA-256", decode(ticket))));
export const inviteUrl = (config, ticket) =>
  "https://n1ghtime.github.io/Ostoslista/#perhe=" +
  [config.family, config.key, ticket].join(".");
async function unpack(input, max) {
  const reader = new Blob([input])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > max) {
      await reader.cancel();
      throw Error("Perheen tietopaketti on liian suuri.");
    }
    chunks.push(value);
  }
  return JSON.parse(await new Blob(chunks).text());
}
export async function connectFamily(config, send = fetch) {
  const { family, device, token } = config;
  const raw = await crypto.subtle.importKey(
    "raw",
    decode(config.key),
    "HKDF",
    false,
    ["deriveKey"],
  );
  const derive = (name, alg, usage) =>
    crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: decode(family),
        info: text.encode("ostoslista-family-v1/" + name),
      },
      raw,
      alg,
      false,
      usage,
    );
  const key = await derive("content", { name: "AES-GCM", length: 256 }, [
    "encrypt",
    "decrypt",
  ]);
  const tag = await derive("parts", { name: "HMAC", hash: "SHA-256" }, [
    "sign",
  ]);
  const alg = (iv, name) => ({
    name: "AES-GCM",
    iv,
    additionalData: text.encode(name),
  });
  async function seal(name, value) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const stream = new Blob([JSON.stringify(value)])
      .stream()
      .pipeThrough(new CompressionStream("gzip"));
    const packed = await new Response(stream).arrayBuffer();
    const data = await crypto.subtle.encrypt(alg(iv, name), key, packed);
    const buf = new Uint8Array(12 + data.byteLength);
    buf.set(iv);
    buf.set(new Uint8Array(data), 12);
    const cipher = encode(buf);
    check(
      cipher.length <= 1500000,
      "Perheen tiedot ovat liian suuret. Tarkista historia ja tallennetut ateriat.",
    );
    return cipher;
  }
  async function open(name, cipher, max = 16 * 1024 * 1024) {
    const bytes = decode(cipher);
    return unpack(
      await crypto.subtle.decrypt(
        alg(bytes.slice(0, 12), name),
        key,
        bytes.slice(12),
      ),
      max,
    );
  }
  async function api(action, fields = {}) {
    const res = await send(endpoint, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ family, action, ...fields }),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok)
      throw Object.assign(
        Error(
          {
            403: "Kutsu on vanhentunut tai yhteys on poistettu.",
            409: "Muutoksia toisella laitteella. Yhdistetään…",
            413: "Perhetilan kokoraja ylittyi.",
            422: "Perheessä on jo kahdeksan laitetta.",
            429: "Synkronointi jatkuu hetken kuluttua.",
          }[res.status] || "Yhteys ei onnistunut. Yritetään uudelleen.",
        ),
        { status: res.status },
      );
    return res.json();
  }
  return {
    api,
    seal,
    open,
    partId: async (value) =>
      encode(
        new Uint8Array(
          await crypto.subtle.sign(
            "HMAC",
            tag,
            text.encode(JSON.stringify(value)),
          ),
        ),
      ),
    label: (name) => seal("name/" + device, name),
    async read(channel) {
      const { revision, cipher } = await api("read", { channel });
      check(Number.isSafeInteger(revision) && revision > 0);
      return {
        rev: revision,
        value: await open(channel + "/" + revision, cipher),
      };
    },
    async commit(channel, rev, value, parts) {
      const cipher = await seal(channel + "/" + (rev + 1), value);
      const response = await api("commit", { channel, rev, cipher, parts });
      check(response.revision === rev + 1);
      return response.revision;
    },
  };
}
