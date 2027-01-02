import {
  suggestedTitle,
  blankList,
  check,
  validate,
  validateCheckout,
} from "./data.mjs";
import { archiveCopy } from "./family-data.mjs";
import { historyKey } from "./personal.mjs";
import { localDate } from "./daily.mjs";
import { purchase, productRow, totals } from "./shop.mjs";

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

// Reset the shopping round without deleting the list or its sharing identity.
export function clearList(state) {
  return validate(
    replaceCurrent(state, {
      ...blankList(state.lists[state.current].title),
      ...(state.lists[state.current].customTitle ? { customTitle: true } : {}),
      batchId: crypto.randomUUID(),
    }),
  );
}

// Keep a usable empty list when discarding the last list or a linked room.
export function deleteList(state, linked = false) {
  if (linked) return clearList(state);
  if (state.lists.length === 1)
    return validate(
      replaceCurrent(state, {
        ...blankList(suggestedTitle(state, state.lists[state.current])),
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
    ...blankList(
      suggestedTitle({ ...state, archives: [entry, ...archives] }, list),
    ),
    batchId: crypto.randomUUID(),
  });
  if (confirmed) next.history = recordOrder(state.history, confirmed, id);
  return validate({ ...next, archives: [entry, ...archives] });
}
// Keep unedited recipe quantities and multipliers intact. A pack override
// that cannot be split between batches belongs on the list just once.
export function archiveChoices(entry, map) {
  const sections = [{ parts: entry.items, batches: 1 }, ...entry.groups];
  return sections.flatMap((group, i) =>
    group.parts.map((row) => {
      const product = map.get(row.id);
      const total =
        purchase(row, group, product)?.count ?? row.count * group.batches;
      return {
        row,
        group: i ? group : null,
        name: product?.name || row.term,
        included: row.status === "buy",
        count: total,
        original: total,
      };
    }),
  );
}

export function selectedRows(choices) {
  const items = [],
    groups = new Map();
  for (const { row, group, included, count, original } of choices) {
    if (!included) continue;
    const copy = { ...row, status: "buy" };
    let target = group;
    if (count !== original) {
      check(
        Number.isInteger(count) && count > 0 && count <= 999,
        "Tarkista määrä.",
      );
      if (group && count % group.batches) target = null;
      copy.count = count / (target?.batches || 1);
      copy.explicit = true;
    }
    if (!target) items.push(copy);
    else {
      if (!groups.has(target)) groups.set(target, { ...target, parts: [] });
      groups.get(target).parts.push(copy);
    }
  }
  check(items.length || groups.size, "Valitse vähintään yksi tuote.");
  return { items, groups: [...groups.values()] };
}

export function copyTitle(state) {
  const current = state.lists[state.current];
  return suggestedTitle(state, hasRows(current) ? null : current);
}
export function useArchive(state, id, choices, title = copyTitle(state)) {
  const entry = state.archives?.find((e) => e.id === id);
  check(entry, "Arkistoitua listaa ei löytynyt.");
  const { items, groups } = structuredClone(
    choices ? selectedRows(choices) : entry,
  );
  check(title.trim(), "Anna listalle nimi.");
  const list = {
    title: title.trim(),
    ...(title.trim() !== copyTitle(state) ? { customTitle: true } : {}),
    items,
    groups,
    batchId: crypto.randomUUID(),
  };
  if (!hasRows(state.lists[state.current]))
    return validate(replaceCurrent(state, list));
  return validate({
    ...state,
    lists: [...state.lists, list],
    current: state.lists.length,
  });
}
