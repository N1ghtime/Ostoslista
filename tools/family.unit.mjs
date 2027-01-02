import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./family-fixture.mjs";
import {
  connectFamily,
  parseInvitation,
  inviteUrl,
  grantHash,
  newDevice,
} from "../companion/family-wire.mjs";
import {
  initial,
  blankList,
  weekTitle,
  suggestedTitle,
  refreshTitles,
  archivedName,
} from "../companion/data.mjs";
import { secret } from "../companion/share.mjs";
import { personal, updateHistory } from "../companion/personal.mjs";
import { productRow, totals } from "../companion/shop.mjs";
import {
  identify,
  projectFamily,
  applyFamily,
  defaults,
  combine,
  normalize,
} from "../companion/family-data.mjs";
import {
  publishCatalog,
  pullCatalog,
  mergeCatalog,
} from "../companion/family-catalog.mjs";
const product = { sokId: "999999991", pack: "1 l", name: "Synkkatesti" };
async function start() {
  const f = fixture(),
    cfg = newDevice("Puhelin A"),
    wire = await connectFamily(cfg, f.send);
  const cipher = await wire.seal("state/1", { name: product.name });
  await wire.api("create", {
    device: cfg.device,
    label: await wire.label(cfg.name),
    cipher,
  });
  return { ...f, cfg, wire, cipher };
}
test("Single use, expiring family links, authenticated channels, role checks and stale writes", async () => {
  const { sql, send, cfg, wire, cipher } = await start();
  const ticket = secret(),
    url = inviteUrl(cfg, ticket),
    invite = parseInvitation(url);
  assert.throws(() => parseInvitation(url + "x"));
  assert.throws(() => parseInvitation(url.replace("github.io", "example.org")));
  await assert.rejects(wire.open("catalog/1", cipher));
  assert.equal((await wire.read("state")).value.name, product.name);
  const add = async () => {
    const guest = newDevice("Puhelin", invite),
      other = await connectFamily(guest, send);
    await other.api("join", {
      device: guest.device,
      label: await other.label(guest.name),
      grant: await grantHash(ticket),
    });
    return { other, guest };
  };
  const grant = await grantHash(ticket);
  await wire.api("invite", { grant });
  sql("UPDATE ticket SET expires=1");
  await assert.rejects(add(), { status: 403 });
  await wire.api("invite", { grant });
  const { other, guest } = await add();
  await assert.rejects(add(), { status: 403 });
  await assert.rejects(other.api("invite", { grant }), { status: 403 });
  await assert.rejects(other.api("remove", { device: cfg.device }), {
    status: 403,
  });
  await other.commit("state", 1, { name: "Banaani" });
  await assert.rejects(wire.commit("state", 1, {}), { status: 409 });
  await wire.api("remove", { device: guest.device });
  await assert.rejects(other.api("poll"), { status: 403 });
});
test("Scope and device-only fields survive independent edits, additions and conflicts", () => {
  const s = initial();
  identify(s);
  s.lists[0].photo = "abcd";
  s.theme = "dark";
  const item = productRow(product);
  s.templates = [
    {
      name: "Ateria",
      icon: "🍜",
      servings: 1,
      batches: 1,
      base: 1,
      parts: [item],
    },
  ];
  s.week = { "2026-12-30": s.templates };
  s.history = [{ name: "Yksityinen", count: 1 }];
  s.pantry = [{ id: product.sokId, have: 0, target: 1, home: true }];
  s.preferences = { test: product.sokId };
  const base = projectFamily(s, defaults);
  assert.equal(base.history, undefined);
  assert.equal(base.theme, undefined);
  assert.equal(base.lists[0].photo, undefined);
  assert.equal(
    projectFamily(s, { history: true }).history[0].name,
    "Yksityinen",
  );
  assert.equal(projectFamily(s, {}).preferences, undefined);
  assert.deepEqual(
    normalize({ scope: defaults, v: 1, name: "Koti", data: base }).data,
    base,
  );
  const left = structuredClone(base),
    right = structuredClone(base);
  left.lists[0].items.push(item);
  right.lists[0].items.push(item);
  left.week["2026-12-30"][0].servings = 3;
  right.pantry[0].have = 1;
  const { data, conflict } = combine(base, left, right, defaults);
  assert.equal(conflict, false);
  assert.equal(data.lists[0].items.length, 1);
  assert.equal(data.week["2026-12-30"][0].servings, 3);
  assert.equal(data.pantry[0].have, 1);
  const result = applyFamily(s, data);
  assert.equal(result.theme, "dark");
  assert.equal(result.history.length, 1);
  assert.equal(result.lists[0].photo, "abcd");
  const x = structuredClone(data),
    y = structuredClone(data);
  x.lists[0].items[0].count = 3;
  y.lists[0].items[0].count = 4;
  const merged = combine(data, x, y, defaults);
  assert.equal(merged.conflict, true);
  assert.equal(merged.data.lists[0].items[0].count, 4);
  s.lists.push(blankList());
  identify(s);
  assert.notEqual(s.lists[0].uid, s.lists[1].uid);
});
test("Encrypted catalogue resumes an interrupted upload and download and reuses pictures", async () => {
  const { wire, calls } = await start();
  const db = () => {
    let rows = {};
    return { get: (k) => rows[k], put: (r) => Object.assign(rows, r) };
  };
  const a = db(),
    b = db(),
    noop = () => {};
  const cat = {
    products: [
      { ...product, imageRef: "data:image/png;base64,QUJD" },
      { ...product, sokId: "999999992" },
    ],
  };
  const stop = (op) => {
    if (op === "Lähetetään" || op === "Vastaanotetaan") throw Error("offline");
  };
  await assert.rejects(publishCatalog(a, wire, cat, 0, stop), /offline/);
  assert.equal((await wire.api("poll")).catalog, 0);
  const { manifest } = await publishCatalog(a, wire, cat, 0, noop);
  assert.equal(calls.filter((k) => k === "put").length, 3);
  await assert.rejects(pullCatalog(b, wire, manifest, stop), /offline/);
  const copy = await pullCatalog(b, wire, manifest, noop);
  assert.equal(calls.filter((k) => k === "get").length, 3);
  assert.equal(
    copy.products.find((p) => p.sokId === product.sokId).imageRef,
    cat.products[0].imageRef,
  );
  const edit = structuredClone(cat);
  edit.products[1].pack = "2 l";
  await publishCatalog(a, wire, edit, 1, noop);
  assert.equal(calls.filter((k) => k === "put").length, 4);
  const edit2 = structuredClone(cat);
  edit2.products[0].pack = "3 l";
  assert.equal(mergeCatalog(cat, edit, edit2).conflict, false);
  edit2.products[1].pack = "4 l";
  assert.equal(mergeCatalog(cat, edit, edit2).conflict, true);
  await assert.rejects(pullCatalog(a, wire, { ...manifest, count: 5 }, noop));
});

import {
  archiveList,
  archiveChoices,
  clearList,
  putPurchase,
  useArchive,
  checkoutLines,
  deleteList,
} from "../companion/archive.mjs";
import { merge, readBackup, backup, validate } from "../companion/data.mjs";

test("Archive preserves the order and groups, and reusing a template never mutates the saved copy", async () => {
  const state = initial();
  identify(state);
  const item = productRow(product, 2),
    map = new Map([[product.sokId, product]]);
  const list = state.lists[0];
  list.items.push(item);
  list.groups.push({
    name: "Ateria",
    icon: "🍜",
    servings: 1,
    batches: 3,
    base: 1,
    parts: [productRow(product, 1)],
  });
  list.checked = [item.id];
  list.collectedBy = { [item.id]: "Phone" };
  list.photo = "abcd";
  state.lists.push(blankList("Other"));
  identify(state);
  const archived = archiveList(state, map, "First order");
  assert.equal(list.items.length, 1);
  assert.equal(archived.lists[0].items.length, 0);
  assert.equal(archived.lists[1].title, "Other");
  assert.equal(archived.lists[0].uid, list.uid);
  assert.throws(() => archiveList(archived, map, "Empty"));
  const [entry] = archived.archives;
  assert.deepEqual(entry.lines, [{ name: product.name, count: 5 }]);
  for (const key of ["checked", "collectedBy", "photo"])
    assert.equal(entry[key], undefined);
  const copy = useArchive(archived, entry.id);
  assert.equal(copy.lists.length, 2);
  copy.lists[0].items[0].count = 6;
  copy.lists[0].groups[0].parts[0].count = 7;
  assert.equal(entry.items[0].count, 2);
  assert.equal(entry.groups[0].parts[0].count, 1);
  const next = useArchive(copy, entry.id);
  assert.equal(next.lists.length, 3);
  assert.equal(next.current, 2);
  assert.equal(next.lists[2].items[0].count, 2);
  assert.equal(next.lists[0].items[0].count, 6);
  assert.equal(archiveList(copy, map, "Second order").archives.length, 2);
  const restored = await readBackup(await backup(archived));
  assert.deepEqual(restored.archives, archived.archives);
  assert.equal(merge(archived, restored, "local").archives.length, 1);
  assert.throws(() =>
    validate({
      ...archived,
      archives: [{ ...entry, lines: [{ name: "x", count: -1 }] }],
    }),
  );
});
test("A family archive clears only the completed rows and retains concurrent additions", () => {
  const s = initial();
  identify(s);
  s.lists[0].items.push(productRow(product));
  const map = new Map([[product.sokId, product]]);
  const base = projectFamily(s, defaults),
    mine = projectFamily(archiveList(s, map, "First"), defaults);
  assert.equal(
    normalize({ v: 2, name: "Family", data: mine, scope: defaults }).data
      .archives.length,
    1,
  );
  const remote = structuredClone(base);
  remote.lists[0].items.push(productRow({ ...product, sokId: "999999992" }));
  const { data } = combine(base, mine, remote, defaults);
  assert.equal(data.lists[0].items.length, 1);
  assert.equal(data.lists[0].items[0].id, "999999992");
  assert.equal(data.archives.length, 1);
  const other = projectFamily(archiveList(s, map, "Other"), defaults);
  assert.equal(combine(base, mine, other, defaults).data.archives.length, 1);
  const deleted = { ...mine, archives: [] };
  assert.equal(combine(mine, mine, deleted, defaults).data.archives.length, 0);
});

test("Only a handed-off basket enters purchase history, once per product, without guessed prices", async () => {
  const state = initial(),
    list = state.lists[0];
  const withCode = { ...product, ean: "12345678" },
    other = { name: "Omena", pack: "kpl", sokId: "999999992" };
  const map = new Map([
    [product.sokId, withCode],
    [other.sokId, other],
  ]);
  const previous = {
    name: "Vanha nimi",
    ean: withCode.ean,
    count: 1,
    frequency: 4,
    events: [{ date: "2025-01-03", paid: 125 }],
  };
  state.history = [previous];
  list.items.push(productRow(withCode, 2), productRow(other, 3));
  list.groups.push({
    name: "Ateria",
    icon: "🍜",
    servings: 1,
    batches: 3,
    base: 1,
    parts: [productRow(withCode, 1)],
  });
  assert.deepEqual(archiveList(state, map, "In-store").history, [previous]);
  list.checkout = checkoutLines(totals(list, map), map);
  list.items[0].count = 9;
  const saved = await readBackup(await backup(state));
  const next = archiveList(saved, map, "Order");
  assert.equal(next.lists[0].checkout, undefined);
  assert.equal(next.archives[0].checkout, undefined);
  assert.equal(next.archives[0].lines[0].count, 5);
  assert.deepEqual(next.archives[0].groups, []);
  assert.deepEqual(next.archives[0].items, [
    productRow(withCode, 5),
    productRow(other, 3),
  ]);
  const [first, second] = next.history;
  assert.equal(first.frequency, 5);
  assert.equal(first.events[0].paid, 125);
  assert.equal(first.events[1].quantity, 5);
  assert.equal(first.events[1].paid, undefined);
  assert.equal(second.frequency, 1);
  assert.equal(second.events[0].quantity, 3);
  assert.equal(personal(next.history, [withCode, other]).matched, 2);
  assert.deepEqual(saved.history, [previous]);
  const copy = useArchive(next, next.archives[0].id);
  assert.deepEqual(
    checkoutLines(totals(copy.lists[0], map), map),
    list.checkout,
  );
  assert.deepEqual(archiveList(copy, map, "Copy").history, next.history);
  copy.lists[0].checkout = checkoutLines(totals(copy.lists[0], map), map);
  const repeat = archiveList(copy, map, "Repeat");
  assert.equal(repeat.history[0].frequency, 6);
  assert.equal(repeat.history[0].events.length, 3);
  assert.deepEqual(
    updateHistory(repeat.history, repeat.history).rows,
    repeat.history,
  );
  assert.throws(() =>
    validate({
      ...saved,
      lists: [{ ...list, checkout: [{ ...list.checkout[0], count: 0 }] }],
    }),
  );
});
test("Delete discards the basket and never adds templates or purchases", () => {
  const s = initial(),
    map = new Map([[product.sokId, product]]);
  identify(s);
  const l = s.lists[0];
  l.items.push(productRow(product));
  l.checkout = checkoutLines(totals(l, map), map);
  const empty = deleteList(s);
  assert.equal(empty.lists.length, 1);
  assert.equal(empty.lists[0].uid, l.uid);
  assert.equal(empty.lists[0].items.length, 0);
  assert.equal(empty.lists[0].checkout, undefined);
  assert.deepEqual(empty.history, []);
  assert.equal(empty.archives, undefined);
  s.lists.push(blankList("Other"));
  const removed = deleteList(s);
  assert.deepEqual(removed.lists, [blankList("Other")]);
  assert.equal(removed.archives, undefined);
  assert.deepEqual(removed.history, []);
  assert.equal(deleteList(s, true).lists.length, 2);
  assert.equal(s.lists[0].items.length, 1);
});
test("Family handoff survives a device change and completion respects history sharing", () => {
  const s = initial(),
    map = new Map([[product.sokId, product]]);
  identify(s);
  const l = s.lists[0];
  l.items.push(productRow(product, 3));
  const scope = { ...defaults, history: true };
  const base = projectFamily(s, scope);
  l.checkout = checkoutLines(totals(l, map), map);
  const sent = projectFamily(s, scope);
  const phone = applyFamily(initial(), combine(base, base, sent, scope).data);
  assert.equal(phone.lists[0].checkout[0].count, 3);
  const finished = archiveList(phone, map, "Phone");
  assert.equal(projectFamily(finished, defaults).history, undefined);
  const done = projectFamily(finished, scope);
  assert.equal(done.history[0].events[0].quantity, 3);
  const both = combine(
    sent,
    done,
    projectFamily(archiveList(s, map, "PC"), scope),
    scope,
  ).data;
  assert.equal(both.history[0].frequency, 1);
  const two = structuredClone(s);
  two.lists.push({ ...structuredClone(l), uid: crypto.randomUUID() });
  const shared = projectFamily(two, scope);
  const first = projectFamily(archiveList(two, map, "One"), scope);
  two.current = 1;
  const second = projectFamily(archiveList(two, map, "Two"), scope);
  const combined = combine(shared, first, second, scope);
  assert.equal(combined.data.history[0].frequency, 2);
  assert.equal(combined.data.history[0].events.length, 2);
  assert.equal(combined.conflict, false);
  assert.equal(both.lists[0].checkout, undefined);
  assert.equal(
    combine(base, sent, projectFamily(deleteList(s), scope), scope).data
      .lists[0].checkout,
    undefined,
  );
});

test("Corrected purchase becomes the reusable archive and shares independently of history", async () => {
  const s = initial(),
    list = s.lists[0];
  const apple = {
    sokId: "999999993",
    name: "Omena",
    ean: "12345678",
    pack: "1 kpl",
  };
  const milk = { sokId: "999999994", name: "Maito", pack: "1 l" };
  const map = new Map([product, apple, milk].map((p) => [p.sokId, p]));
  identify(s);
  list.items.push(productRow(product, 2), productRow(milk, 1));
  const original = checkoutLines(totals(list, map), map);
  // A draft cannot turn a list without a handoff into a purchase.
  assert.deepEqual(archiveList(s, map, "No checkout", original).history, []);
  list.checkout = original;
  const draft = structuredClone(original);
  const replaced = putPurchase(draft, apple, 1, draft[0]);
  assert.equal(replaced[0].count, 2);
  const corrected = putPurchase(replaced.slice(0, 1), apple, 3);
  assert.equal(corrected.length, 1);
  assert.equal(corrected[0].count, 5);
  assert.equal(putPurchase(replaced, apple, 1, replaced[1])[0].count, 3);
  assert.throws(() => putPurchase(corrected, apple, 995));
  assert.throws(() => archiveList(s, map, "Invalid", []));
  assert.throws(() =>
    archiveList(s, map, "Invalid", [{ ...corrected[0], count: 0 }]),
  );
  const next = archiveList(s, map, "Completed", corrected);
  assert.deepEqual(s.history, []);
  assert.deepEqual(list.checkout, checkoutLines(totals(list, map), map));
  assert.deepEqual(next.archives[0].items, [productRow(apple, 5)]);
  assert.deepEqual(next.archives[0].lines, [{ name: apple.name, count: 5 }]);
  const synced = applyFamily(initial(), projectFamily(next, defaults));
  const restored = await readBackup(await backup(synced));
  const copy = useArchive(restored, restored.archives[0].id);
  assert.deepEqual(copy.lists[copy.current].items, [productRow(apple, 5)]);
  assert.deepEqual(copy.history, []);
  copy.lists[copy.current].items[0].count = 1;
  assert.equal(copy.archives[0].items[0].count, 5);
  assert.equal(next.history.length, 1);
  assert.equal(next.history[0].ean, apple.ean);
  assert.equal(next.history[0].events[0].quantity, 5);
  assert.equal(next.history[0].events[0].productId, apple.sokId);
  assert.equal(projectFamily(next, defaults).history, undefined);
  assert.equal(
    projectFamily(next, { ...defaults, history: true }).history[0].events[0]
      .quantity,
    5,
  );
});

test("ISO week titles use local dates and keep nonempty and custom names", () => {
  const jan = new Date(2027, 0, 4, 0, 1);
  assert.equal(weekTitle(new Date(2027, 0, 3, 23, 59)), "Lista - 53/26");
  assert.equal(weekTitle(jan), "Lista - 1/27");
  assert.equal(weekTitle(new Date(2029, 11, 31)), "Lista - 1/30");
  const s = initial();
  s.archives = [{ title: "Lista - 1/27" }];
  assert.ok(archivedName(s, " lista - 1/27 "));
  const old = blankList("Lista - 53/26");
  old.items.push(productRow(product));
  s.lists = [
    old,
    blankList("Ostoslista"),
    blankList("Viikonloppu"),
    blankList("Lista - 53/26 (2)"),
    { ...blankList("Lista - 45/25"), customTitle: true },
  ];
  assert.ok(refreshTitles(s, jan));
  assert.deepEqual(
    s.lists.map((l) => l.title),
    [
      "Lista - 53/26",
      "Lista - 1/27 (2)",
      "Viikonloppu",
      "Lista - 1/27 (3)",
      "Lista - 45/25",
    ],
  );
  assert.equal(refreshTitles(s, jan), false);
  assert.equal(suggestedTitle(s, null, jan), "Lista - 1/27 (4)");
});

test("Archive selection changes products and pack totals only in the new list", () => {
  const s = initial(),
    map = new Map([[product.sokId, product]]);
  s.lists[0].items.push(productRow(product, 2));
  s.lists[0].groups.push({
    name: "Ateria",
    icon: "🍝",
    servings: 1,
    base: 1,
    batches: 3,
    parts: [productRow(product, 2)],
  });
  const archived = archiveList(s, map, weekTitle());
  assert.equal(archived.lists[0].title, weekTitle() + " (2)");
  const entry = archived.archives[0],
    saved = structuredClone(entry);
  const choices = archiveChoices(entry, map);
  assert.deepEqual(
    choices.map((c) => c.count),
    [2, 6],
  );
  choices[0].included = false;
  choices[1].count = 4;
  const copy = useArchive(archived, entry.id, choices, "Oma");
  assert.equal(copy.lists[0].title, "Oma");
  assert.equal(copy.lists[0].groups.length, 0);
  assert.deepEqual(copy.lists[0].items, [productRow(product, 4)]);
  choices[1].count = 9;
  const more = useArchive(copy, entry.id, choices);
  assert.equal(more.current, 1);
  assert.equal(totals(more.lists[1], map).lines[0].count, 9);
  choices[1].included = false;
  assert.throws(() => useArchive(archived, entry.id, choices));
  assert.deepEqual(entry, saved);
});

test("Clear keeps shared list identity, title and siblings and discards checkout without recording it", () => {
  const s = initial();
  identify(s);
  const list = s.lists[0];
  list.items.push(productRow(product, 2));
  list.checkout = [
    { id: product.sokId, count: 2, name: product.name, ean: "" },
  ];
  list.checked = [product.sokId];
  s.lists.push(blankList("Other"));
  const next = clearList(s);
  assert.equal(next.lists.length, 2);
  assert.equal(next.lists[0].uid, list.uid);
  assert.equal(next.lists[0].title, list.title);
  assert.notEqual(next.lists[0].batchId, list.batchId);
  assert.equal(next.lists[0].items.length, 0);
  assert.equal(next.lists[0].checkout, undefined);
  assert.equal(next.lists[0].checked, undefined);
  assert.equal(next.lists[1], s.lists[1]);
  assert.deepEqual(next.history, s.history);
  assert.deepEqual(next.archives, s.archives);
  assert.equal(list.items.length, 1);
});
