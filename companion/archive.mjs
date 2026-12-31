import { blankList, check, validate } from "./data.mjs";
import { archiveCopy } from "./family-data.mjs";
import { totals } from "./shop.mjs";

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
export function archiveList(state, map, title) {
  const list = state.lists[state.current];
  check(hasRows(list) && title.trim(), "Anna arkistoidulle listalle nimi.");
  const archives = state.archives || [];
  // The same round of shopping on two offline devices has one archive ID.
  const round = list.batchId || list.uid;
  const id =
    round && !archives.some((entry) => entry.id === round)
      ? round
      : crypto.randomUUID();
  const entry = archiveCopy({
    ...list,
    id,
    title: title.trim(),
    archivedAt: Date.now(),
    lines: totals(list, map).lines,
  });
  const next = replaceCurrent(state, {
    ...blankList(list.title),
    batchId: crypto.randomUUID(),
  });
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
