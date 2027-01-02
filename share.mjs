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
    ...(list.customTitle === true ? { customTitle: true } : {}),
    ...(list.checked ? { checked: [...list.checked] } : {}),
    items: list.items.map(item),
    groups: list.groups.map((g) => ({
      ...fields(g, "name icon servings base batches"),
      parts: g.parts.map(item),
    })),
  };
  if (list.collectedBy) {
    const pairs = (clean.checked || [])
      .filter((k) => list.collectedBy[k])
      .map((k) => [k, list.collectedBy[k]]);
    if (pairs.length) clean.collectedBy = Object.fromEntries(pairs);
  }
  validate({ ...initial(), lists: [clean] });
  return clean;
}
export const packList = (list, house, device) =>
  JSON.stringify({
    format: "ostoslista-one",
    version: 1,
    list: portable(list),
    ...(house ? { house: project(house, Object.keys(house)) } : {}),
    ...(device ? { device } : {}),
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
    const data = encoder.encode(packList(list, room.payload, room.device));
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
  const text = new TextDecoder().decode(plain),
    data = JSON.parse(text);
  const house = project(data.house || {}, Object.keys(data.house || {}));
  return {
    revision,
    list: unpackList(text),
    house,
    device: typeof data.device === "string" ? data.device.slice(0, 40) : "",
  };
}

export const scopes = {
  templates: "Kaikki tallennetut ryhmät",
  week: "Kaikkien viikkojen ateriat",
  pantry: "Kotivaraston määrät",
  preferences: "Muistetut tuotevalinnat",
};
export function project(s, scope) {
  const out = {};
  const meals = (groups) =>
    groups.map((g) => ({
      ...portable({ title: "x", groups: [g], items: [] }).groups[0],
      ...(g.category ? { category: g.category } : {}),
      ...(g.minutes ? { minutes: g.minutes } : {}),
      ...(g.slot ? { slot: g.slot } : {}),
      ...(g.draft ? { draft: true } : {}),
    }));
  for (const k of scope) {
    check(Object.hasOwn(scopes, k));
    if (k === "templates") out.templates = meals(s.templates || []);
    if (k === "week")
      out.week = Object.fromEntries(
        Object.entries(s.week || {}).map(([d, m]) => [d, meals(m)]),
      );
    if (k === "pantry")
      out.pantry = (s.pantry || []).map(({ id, have, target, home }) => ({
        id,
        have,
        target,
        home,
      }));
    if (k === "preferences")
      out.preferences = Object.fromEntries(
        Object.entries(s.preferences || {}).filter(
          ([term]) => !["__proto__", "constructor", "prototype"].includes(term),
        ),
      );
  }
  validate({ ...initial(), ...out });
  return out;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function reconcile(base, mine, remote) {
  let conflict = false;
  function take(a, b, c) {
    if (same(b, c) || same(c, a)) return b;
    if (!same(b, a)) conflict = true;
    return c;
  }
  function entries(a, b, c, key) {
    const by = (rows) => {
      const m = new Map();
      for (const r of rows || []) {
        const k = key(r);
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(r);
      }
      return m;
    };
    const x = by(a),
      y = by(b),
      z = by(c);
    return [...new Set([...z.keys(), ...y.keys()])].flatMap(
      (k) => take(x.get(k), y.get(k), z.get(k)) || [],
    );
  }
  const item = (r) => r.id || r.term,
    group = (g) => g.name;
  const a = base.list,
    b = mine.list,
    c = remote.list;
  const list = {
    title: take(a.title, b.title, c.title),
    items: entries(a.items, b.items, c.items, item),
    groups: entries(a.groups, b.groups, c.groups, group),
  };
  const named = list.title === c.title ? c : b;
  if (named.customTitle) list.customTitle = true;
  if (a.checked || b.checked || c.checked)
    list.checked = entries(a.checked, b.checked, c.checked, (x) => x);
  for (const id of list.checked || []) {
    const name = take(
      a.collectedBy?.[id],
      b.collectedBy?.[id],
      c.collectedBy?.[id],
    );
    if (name) (list.collectedBy ??= {})[id] = name;
  }
  const house = {};
  for (const k of Object.keys(remote.house)) {
    const [x, y, z] = [base, mine, remote].map((o) => o.house[k]);
    if (k === "templates" || k === "pantry")
      house[k] = entries(x, y, z, k === "templates" ? group : item);
    else if (k === "week")
      house.week = Object.fromEntries(
        [...new Set([...Object.keys(z), ...Object.keys(y || {})])].map((d) => [
          d,
          entries(x?.[d], y?.[d], z[d], group),
        ]),
      );
    else
      house[k] = Object.fromEntries(
        entries(
          Object.entries(x || {}),
          Object.entries(y || {}),
          Object.entries(z),
          (p) => p[0],
        ),
      );
  }
  return {
    list: portable(list),
    house: project(house, Object.keys(house)),
    conflict,
  };
}
// Retain device-only fields without copying them into the encrypted transport.
export function receive(state, list, next) {
  const groups = (arr, old = []) =>
    arr.map((g, i) => {
      const prior =
        old[i]?.name === g.name ? old[i] : old.find((p) => p.name === g.name);
      if (!prior) return g;
      const local = {};
      for (const k of [
        "thumbnail",
        "url",
        "favorite",
        "cookedAt",
        "timesAdded",
        "yieldText",
      ])
        if (prior[k] != null) local[k] = prior[k];
      return { ...g, ...local };
    });
  const house = next.house;
  if (house.templates)
    state.templates = groups(house.templates, state.templates);
  if (house.week)
    state.week = Object.fromEntries(
      Object.entries(house.week).map(([d, arr]) => [
        d,
        groups(arr, state.week?.[d]),
      ]),
    );
  for (const k of ["pantry", "preferences"]) if (house[k]) state[k] = house[k];
  Object.assign(list, next.list, {
    groups: groups(next.list.groups, list.groups),
  });
  if (!list.items.length && !list.groups.length) delete list.checkout;
  if (!next.list.customTitle) delete list.customTitle;
  if (!next.list.checked) delete list.checked;
  if (!next.list.collectedBy) delete list.collectedBy;
}
