import { blankList, check, validate, validateCheckout } from "./data.mjs";
import { archiveCopy } from "./family-data.mjs";
import { historyKey } from "./personal.mjs";
import { localDate } from "./daily.mjs";
import { productRow, totals } from "./shop.mjs";

export const hasRows = (list) => !!(list.items.length || list.groups.length);

// Prepare a replacement without mutating the live list. Persist both sides of
// the move together, so a failed save never clears the shopping screen.
function replaceCurrent(state, list) {
  const lists = state.lists.slice();
  const current = lists[state.current];
  lists[state.current] = {
    ...list,
    ...(current.uid ? { uid: current.uid } : {}),
  };
  return { ...state, lists };
}
// Capture the actual combined packs in the outgoing link. Neither the review
// screen nor an archive/template carries a previous round's checkout.
export function checkoutLines(cart, map) {
  check(cart.lines.length && !cart.pending.length, "Tarkista ostokset.");
  return cart.lines.map(({ id, count, name }) => ({
    id,
    count,
    name,
    ean: map.get(id)?.ean || "",
  }));
}

// Keep corrections in the draft until confirmation. Replacements retain the pack count.
export function putPurchase(lines, product, amount, replace) {
  const found = lines.find((r) => r.id === product.sokId && r !== replace);
  const count = (found?.count || 0) + (replace?.count ?? amount);
  check(
    Number.isInteger(count) && count > 0 && count <= 999,
    "Tarkista tuotteen kokonaismäärä (1–999).",
  );
  const entry = {
    id: product.sokId,
    name: product.name,
    ean: product.ean || "",
    count,
  };
  const next = lines.slice();
  if (found) next[next.indexOf(found)] = entry;
  if (replace) {
    check(lines.includes(replace), "Valitse tuote uudelleen.");
    next.splice(lines.indexOf(replace), 1, ...(found ? [] : [entry]));
  } else if (!found) next.unshift(entry);
  return next;
}

function recordOrder(history, lines, orderId) {
  const date = localDate();
  const next = history.slice();
  const positions = new Map(history.map((row, i) => [historyKey(row), i]));
  for (const { id, name, ean, count } of lines) {
    const key = historyKey({ name, ean });
    const i = positions.get(key) ?? next.length;
    const previous = next[i];
    const row = previous || {
      name,
      ean,
      count: 1,
      frequency: 0,
      weight: false,
    };
    const events = [...(row.events || [])];
    const found = events.findIndex((e) => e.orderId === orderId);
    if (found >= 0) {
      // Two catalogue variants can share a barcode.
      events[found] = {
        ...events[found],
        quantity: events[found].quantity + count,
      };
    } else {
      events.push({ date, orderId, productId: id, quantity: count });
    }
    next[i] = {
      ...row,
      events,
      frequency: (row.frequency ?? 1) + (found < 0 ? 1 : 0),
    };
    positions.set(key, i);
  }
  return next.sort((a, b) => (b.frequency || 1) - (a.frequency || 1));
}

// Keep a usable empty list when discarding the last list or a linked room.
export function deleteList(state, linked = false) {
  if (state.lists.length === 1 || linked)
    return validate(
      replaceCurrent(state, {
        ...blankList(linked ? state.lists[state.current].title : undefined),
        batchId: crypto.randomUUID(),
      }),
    );
  return validate({
    ...state,
    lists: state.lists.filter((_, i) => i !== state.current),
    current: 0,
  });
}

export function archiveList(state, map, title, purchases) {
  const list = state.lists[state.current];
  check(hasRows(list) && title.trim(), "Anna arkistoidulle listalle nimi.");
  const archives = state.archives || [];
  // The same round of shopping on two offline devices has one archive ID.
  const round = list.batchId || list.uid;
  const id =
    round && !archives.some((entry) => entry.id === round)
      ? round
      : crypto.randomUUID();
  const confirmed = list.checkout ? (purchases ?? list.checkout) : null;
  if (confirmed) validateCheckout(confirmed);
  // Reuse the same pack counts for history, preview and "Käytä pohjana".
  // Re-expanding meal groups would put removed ingredients back in the cart.
  const entry = archiveCopy({
    items: confirmed
      ? confirmed.map(({ id, name, count }) =>
          productRow({ sokId: id, name }, count),
        )
      : list.items,
    groups: confirmed ? [] : list.groups,
    id,
    title: title.trim(),
    archivedAt: Date.now(),
    lines: confirmed ?? totals(list, map).lines,
  });
  const next = replaceCurrent(state, {
    ...blankList(list.title),
    batchId: crypto.randomUUID(),
  });
  if (confirmed) next.history = recordOrder(state.history, confirmed, id);
  return validate({ ...next, archives: [entry, ...archives] });
}
export function useArchive(state, id) {
  const entry = state.archives?.find((e) => e.id === id);
  check(entry, "Arkistoitua listaa ei löytynyt.");
  const { title, items, groups } = structuredClone(entry);
  const list = { title, items, groups, batchId: crypto.randomUUID() };
  if (!hasRows(state.lists[state.current]))
    return validate(replaceCurrent(state, list));
  return validate({
    ...state,
    lists: [...state.lists, list],
    current: state.lists.length,
  });
}
