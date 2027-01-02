import { check, initial, validate } from "./data.mjs";
import { cleanRows } from "./personal.mjs";
import { portable, reconcile } from "./share.mjs";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const defaults = {
  meals: true,
  pantry: true,
  choices: true,
  catalog: true,
  history: false,
};
const uid = (id) => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
export function identify(s) {
  const used = new Set();
  for (const l of s.lists) {
    if (!uid(l.uid) || used.has(l.uid)) l.uid = crypto.randomUUID();
    used.add(l.uid);
  }
}
const fields = (src, keys) =>
  Object.fromEntries(
    keys
      .split(" ")
      .filter((k) => src[k] != null)
      .map((k) => [k, src[k]]),
  );
function group(g) {
  const copy = portable({ title: "x", groups: [g], items: [] }).groups[0];
  return {
    ...copy,
    ...fields(
      g,
      "category minutes slot draft favorite cookedAt timesAdded yieldText url thumbnail",
    ),
    parts: copy.parts.map((part, i) => ({
      ...part,
      ...fields(g.parts[i], "choices"),
    })),
  };
}
// An archive is a reusable list, independent of receipts and personal history.
// Use the same row allowlist as sharing. Keep quantities even if packs change.
export function archiveCopy(entry) {
  const { id, title, archivedAt, items, groups, lines } = entry;
  const rows = portable({ title, items, groups: [] }).items;
  return structuredClone({
    id,
    title,
    archivedAt,
    items: rows.map((r, i) => ({ ...r, ...fields(items[i], "choices") })),
    groups: groups.map((g) => {
      const copy = group(g);
      delete copy.thumbnail;
      return copy;
    }),
    lines: lines.map(({ name, count }) => ({ name, count })),
  });
}
function list(l) {
  check(uid(l.uid));
  return {
    ...portable(l),
    uid: l.uid,
    ...(uid(l.batchId) ? { batchId: l.batchId } : {}),
    ...(l.checkout && (l.items.length || l.groups.length)
      ? { checkout: l.checkout.map((r) => fields(r, "id name count ean")) }
      : {}),
    groups: l.groups.map(group),
  };
}
const dictionary = (o) =>
  Object.fromEntries(
    Object.entries(o || {}).filter(
      ([k]) => !["__proto__", "prototype", "constructor"].includes(k),
    ),
  );
export function projectFamily(s, scope) {
  const out = {
    lists: s.lists.map(list),
    archives: (s.archives || []).map(archiveCopy),
    pickup: s.pickup || null,
    store: s.store || "",
  };
  check(
    new Set(out.lists.map((l) => l.uid)).size === s.lists.length &&
      s.lists.length > 0,
  );
  if (scope.meals) {
    out.templates = s.templates.map(group);
    out.week = Object.fromEntries(
      Object.entries(s.week || {}).map(([k, arr]) => [k, arr.map(group)]),
    );
  }
  if (scope.pantry)
    out.pantry = (s.pantry || []).map((r) => fields(r, "id have target home"));
  if (scope.choices) {
    for (const k of ["preferences", "spellings", "pieces"])
      out[k] = dictionary(s[k]);
    out.favorites = [...new Set(s.favorites || [])];
  }
  if (scope.history) {
    out.history = cleanRows(s.history);
    out.links = dictionary(s.links);
  }
  validate({ ...initial(), ...out });
  return structuredClone(out);
}
export function normalize(doc) {
  check(
    [1, 2].includes(doc?.v) &&
      typeof doc.name === "string" &&
      doc.name.trim() &&
      doc.name.length <= 60,
  );
  const scope = Object.fromEntries(
    Object.keys(defaults).map((k) => [k, doc.scope?.[k] === true]),
  );
  return {
    v: doc.v,
    name: doc.name,
    scope,
    data: projectFamily(doc.data, scope),
    author: String(doc.author || "").slice(0, 40),
  };
}
// Three-way merge against the last acknowledged version, never against a clock.
// On a true conflict the remote version wins and the previous local snapshot
// remains recoverable. Concurrent identical product additions converge once.
export function combine(base, local, remote, scope) {
  let conflict = false;
  function take(a, b, c, merge) {
    if (same(b, c) || same(c, a)) return b;
    if (same(b, a)) return c;
    if (merge && b !== undefined && c !== undefined) return merge(a, b, c);
    conflict = true;
    return c;
  }
  function rows(a = [], b = [], c = [], key, merge) {
    const table = (arr) => {
      const m = new Map();
      for (const r of arr) {
        const k = key(r);
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(r);
      }
      return m;
    };
    const x = table(a),
      y = table(b),
      z = table(c);
    return [...new Set([...z.keys(), ...y.keys()])].flatMap(
      (k) =>
        take(
          x.get(k),
          y.get(k),
          z.get(k),
          merge &&
            ((a, b, c) => {
              if ((a?.length || 0) > 1 || b.length !== 1 || c.length !== 1) {
                conflict = true;
                return c;
              }
              return [merge(a?.[0], b[0], c[0])];
            }),
        ) || [],
    );
  }
  const dict = (a, b, c) =>
    Object.fromEntries(
      rows(
        Object.entries(a || {}),
        Object.entries(b || {}),
        Object.entries(c || {}),
        (x) => x[0],
      ),
    );
  function mergeList(a, b, c) {
    const wrap = (l) => ({ list: { ...l, groups: [] }, house: {} });
    const next = reconcile(wrap(a || { items: [] }), wrap(b), wrap(c));
    conflict ||= next.conflict;
    const batchId = take(a?.batchId, b.batchId, c.batchId);
    // A completed or discarded round must never re-arm a later list.
    const checkout =
      b.batchId !== batchId
        ? c.checkout
        : c.batchId !== batchId
          ? b.checkout
          : take(a?.checkout, b.checkout, c.checkout);
    return {
      ...next.list,
      uid: c.uid,
      batchId,
      ...(checkout ? { checkout } : {}),
      groups: rows(a?.groups, b.groups, c.groups, (g) => g.name),
    };
  }
  const out = {
    lists: rows(base.lists, local.lists, remote.lists, (l) => l.uid, mergeList),
    archives: rows(base.archives, local.archives, remote.archives, (e) => e.id),
  };
  if (!out.lists.length) {
    out.lists = remote.lists;
    conflict = true;
  }
  for (const key of ["store", "pickup"])
    out[key] = take(base[key], local[key], remote[key]);
  if (scope.meals) {
    out.templates = rows(
      base.templates,
      local.templates,
      remote.templates,
      (g) => g.name,
    );
    out.week = {};
    for (const date of new Set([
      ...Object.keys(remote.week),
      ...Object.keys(local.week),
    ])) {
      const entries = rows(
        base.week?.[date],
        local.week[date],
        remote.week[date],
        (g) => (g.slot || "dinner") + "/" + g.name,
      );
      if (entries.length) out.week[date] = entries;
    }
  }
  if (scope.pantry)
    out.pantry = rows(base.pantry, local.pantry, remote.pantry, (p) => p.id);
  if (scope.choices) {
    for (const k of ["preferences", "spellings", "pieces"])
      out[k] = dict(base[k], local[k], remote[k]);
    out.favorites = rows(
      base.favorites,
      local.favorites,
      remote.favorites,
      (x) => x,
    );
  }
  if (scope.history) {
    // Two devices may complete different lists containing the same product.
    // Merge append-only purchases by round. Leave other conflicts recoverable.
    function mergeOrders(original, mine, theirs) {
      const start = original?.events?.length || 0;
      const appended = (row) => {
        const extra = row.events?.slice(start);
        return (
          extra?.length &&
          extra.every((e) => e.orderId) &&
          same(row.events.slice(0, start), original?.events || []) &&
          row.frequency === (original?.frequency || 0) + extra.length
        );
      };
      if (!appended(mine) || !appended(theirs)) {
        conflict = true;
        return theirs;
      }
      const seen = new Map(theirs.events.map((e) => [e.orderId, e]));
      const additions = mine.events.slice(start).filter((e) => {
        if (!seen.has(e.orderId)) return true;
        if (!same(seen.get(e.orderId), e)) conflict = true;
        return false;
      });
      return {
        ...theirs,
        events: [...theirs.events, ...additions],
        frequency: theirs.frequency + additions.length,
      };
    }
    out.history = rows(
      base.history,
      local.history,
      remote.history,
      (r) => r.ean || r.name,
      mergeOrders,
    );
    out.links = dict(base.links, local.links, remote.links);
  }
  return { data: projectFamily(out, scope), conflict };
}
export function applyFamily(s, data) {
  const active = s.lists[s.current].uid;
  const photos = new Map(s.lists.map((l) => [l.uid, l]));
  const next = { ...s, ...structuredClone(data) };
  for (const l of next.lists) {
    const old = photos.get(l.uid);
    if (old?.photo && old.batchId === l.batchId) l.photo = old.photo;
  }
  next.current = Math.max(
    0,
    next.lists.findIndex((l) => l.uid === active),
  );
  return validate(next);
}
