import { ask } from "./ui.mjs";
import { suggestedTitle, refreshTitles } from "./data.mjs";
import { clearList, hasRows, checkoutLines, deleteList } from "./archive.mjs";
import { nameWarning, confirmArchive, openArchives } from "./archive-ui.mjs";
import { FamilySync } from "./family-sync.mjs";
import { displaySync, syncButton, familyDialog } from "./family-ui.mjs";
import { identify } from "./family-data.mjs";
let family, familyInvite;
import { readDictionary, dictionaryChanges } from "./dictionary.mjs";
import { setup, connectionLabel } from "./release.mjs";
import { readCatalogueFile, storeCatalogue } from "./catalogue-ui.mjs";
import {
  aisle,
  money,
  sectionOrder,
  recentQueries,
  transferMeal,
  copyWeek,
  sortedMeals,
} from "./views.mjs";
import { help } from "./help.mjs";
import { enableHelp } from "./ui.mjs";
let onboarding,
  undoEdit,
  openSetting = "";
const drafts = new Map();
function resumable(d, dirty) {
  d.guard = async () =>
    !dirty() ||
    (await ask(
      "Hylätäänkö muutokset? Voit säilyttää ne valitsemalla Jatka myöhemmin.",
    ));
  const park = btn(
    "Jatka myöhemmin",
    () => {
      const title = d.querySelector("h2").textContent;
      const top = d.scrollTop;
      drafts.set(
        d,
        btn(
          "Jatka · " + title,
          () => {
            drafts.delete(d);
            render();
            d.resume();
            d.scrollTop = top;
          },
          "tint full",
          "edit",
        ),
      );
      d.parked = true;
      d.close();
      render();
      scrollTo(0, 0);
    },
    "plain",
  );
  d.querySelector("footer").append(park);
}
window.addEventListener("beforeunload", (e) => {
  if (drafts.size) {
    e.preventDefault();
    e.returnValue = true;
  }
});
function goSettings(id) {
  tab = 3;
  openSetting = id;
  render();
  main.querySelector("details[open]")?.scrollIntoView();
}
function showHelp(context = "", current = false) {
  help(context || "", tab, goSettings, current);
}
enableHelp(showHelp);
import {
  everyday,
  archivePrices,
  stale,
  quote,
  costs,
  targets,
  nutritionView,
} from "./daily.mjs";
import {
  portable,
  project,
  scopes,
  reconcile,
  receive,
  packList,
  unpackList,
  exchange,
  secret,
  invitation,
  inviteKey,
} from "./share.mjs";
import {
  strategies,
  meals,
  duplicateMeal,
  prepareIngredient,
  commonStaples,
  sizeFamily,
  applyPlans,
  optimize,
  pools,
  monday,
  planList,
  summary,
  mealCopy,
} from "./planner.mjs";
import { editProduct, audit, imageEditor } from "./editor.mjs";
import {
  activity,
  savedProduct,
  historyKey,
  cost,
  updateHistory,
  historyMatches,
  groupedHistory,
  productLink,
  exportPersonal,
} from "./personal.mjs";
import {
  el,
  div,
  stack,
  line,
  actions,
  split,
  title,
  bold,
  note,
  warning,
  icon,
  flash,
  run,
  btn,
  tool,
  link,
  input,
  field,
  select,
  checkBox,
  step,
  modal,
  tile,
  fmt,
  choose,
  saveBlob,
} from "./ui.mjs";
import {
  recipeURL,
  sites,
  extract,
  baseServings,
  readLines,
  ingredient,
} from "./recipes.mjs";
import {
  lower,
  tokens,
  price,
  sale,
  net,
  indexProducts,
  rank,
  prefKey,
  rememberChoice,
  observeChoice,
  suggest,
  productRow,
  required,
  purchase,
  totals,
  reviewSources,
  updateReviewed,
  basket,
} from "./shop.mjs";
import { zipSources, purchaseHistory } from "./history.mjs";
import {
  check,
  blankList,
  initial,
  database,
  exportCatalogue,
  readBackup,
  merge,
  backup,
  validate,
} from "./data.mjs";
import { cameraView } from "./capture.mjs";
import { recognize, installOcr, diagnostics, samplesView } from "./device.mjs";
const main = document.querySelector("main"),
  nav = document.querySelector("nav"),
  camera = document.querySelector("#camera");
let rooms = [],
  syncing = false,
  syncTimer,
  incomingInvite;
if (location.hash.startsWith("#perhe=")) {
  familyInvite = location.href;
  historyReplace();
}
if (location.hash.startsWith("#koti=")) {
  incomingInvite = location.href;
  historyReplace();
}
function historyReplace() {
  window.history.replaceState(null, "", location.pathname);
}
let db,
  s,
  c,
  map,
  index,
  stats,
  undoRemoval,
  weekOffset = 0,
  tab = 0,
  update,
  unsaved = false;
const current = () => s.lists[s.current],
  clone = structuredClone;
const when = () => new Date().toISOString().replaceAll(":", "-");
let catalogueSections;
function byDepartment() {
  if (!catalogueSections) {
    catalogueSections = new Map();
    for (const entry of index) {
      const key = aisle(entry.p);
      if (!catalogueSections.has(key)) catalogueSections.set(key, []);
      catalogueSections.get(key).push(entry);
    }
  }
  return catalogueSections;
}
function reindex() {
  catalogueSections = null;
  index = indexProducts(c.products);
  stats = activity(s, index);
  index = index.filter(
    ({ p }) =>
      price(p, s.store)?.available !== false &&
      (s.diet?.every((k) => p.details?.claims?.includes(k)) ?? true),
  );
  map = new Map(index.map(({ p }) => [p.sokId, p]));
}
function save(next = s) {
  if (family?.config) identify(next);
  const snap = clone(validate(next));
  unsaved = true;
  return db
    .put({
      state: snap,
      connection: null,
      connections: rooms.map(({ linked, ...room }) => ({
        ...room,
        index: next.lists.includes(linked)
          ? next.lists.indexOf(linked)
          : s.lists.indexOf(linked),
      })),
    })
    .then(() => {
      unsaved = false;
      family?.changed();
      return true;
    })
    .catch(() => {
      unsaved = next === s;
      flash("Tallennus epäonnistui. Vie varmuuskopio ennen sulkemista.");
    });
}
async function saveArchive(next, message) {
  check(
    !syncing && !unsaved,
    "Odota tallennuksen päättymistä ja yritä uudelleen.",
  );
  const old = current(),
    index = s.current;
  if (!(await save(next))) return false;
  // Single-list shares track the active object by identity.
  if (next.lists.length === s.lists.length && next.lists[index] !== old) {
    for (const k of Object.keys(old)) delete old[k];
    Object.assign(old, next.lists[index]);
    next.lists[index] = old;
  }
  const refreshHistory = s.history !== next.history;
  Object.assign(s, next);
  if (refreshHistory) reindex();
  undoRemoval = undoEdit = null;
  render();
  scrollTo(0, 0);
  setTimeout(() => flash(message), 0);
  if (rooms.some(pendingSync)) setTimeout(() => syncRoom(), 600);
  return true;
}
function deleteButton(close, clear = false) {
  const label = clear ? "Tyhjennä lista" : "Poista lista";
  return btn(
    label,
    async () => {
      const list = current(),
        linked = rooms.some((r) => r.linked === list);
      const question =
        clear || linked ? "Tyhjennetäänkö lista?" : "Poistetaanko lista?";
      const impact = linked
        ? "Jaettu lista tyhjenee kaikilta. "
        : family.config
          ? "Muutos näkyy perheen kaikilla laitteilla. "
          : "";
      if (
        !(await ask(
          "“" +
            list.title +
            "”\n" +
            impact +
            (clear ? "Listan nimi säilyy. " : "") +
            "Listaa ei arkistoida eikä tuotteita kirjata ostohistoriaan.",
          label,
          question,
          true,
        ))
      )
        return;
      check(current() === list, "Lista on vaihtunut. Yritä uudelleen.");
      if (
        await saveArchive(
          clear ? clearList(s) : deleteList(s, linked),
          clear ? "Lista tyhjennetty" : "Lista poistettu",
        )
      )
        close?.();
    },
    clear ? "danger plain clear-list" : "danger",
  );
}
function purchaseButton(close) {
  const shared = family.config
    ? "family"
    : rooms.some((r) => r.linked === current())
      ? "room"
      : "";
  return btn(
    "Ostokset tehty",
    () => confirmArchive(s, map, shared, saveArchive, close, picker, picture),
    "tint",
    "done",
  );
}
function showArchives() {
  openArchives(s, !!family.config, saveArchive, map);
}
async function changed(msg) {
  if (undoEdit?.saved) undoEdit = null;
  else if (undoEdit) undoEdit.saved = true;
  const l = current();
  if (!hasRows(l)) delete l.checkout;
  if (l.checked?.length) {
    const amounts = new Map(totals(l, map).lines.map((x) => [x.id, x.count]));
    l.checked = l.checked.filter(
      (id) =>
        amounts.has(id) &&
        (!lastAmounts.has(l) || lastAmounts.get(l).get(id) === amounts.get(id)),
    );
  }
  for (const id of Object.keys(l.collectedBy || {}))
    if (!l.checked?.includes(id)) delete l.collectedBy[id];
  await save();
  render();
  if (msg) flash(msg);
  if (rooms.some(pendingSync)) {
    for (const r of rooms) if (pendingSync(r)) r.status = "Odottaa lähetystä";
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncRoom(), 600);
  }
}
async function start() {
  try {
    db = await database();
    const saved = await db.get("state");
    s = saved || { ...initial(), seenRelease: "34" };
    onboarding = await setup(
      db,
      !saved,
      render,
      () => {
        tab = 3;
        render();
        scrollTo(0, 0);
      },
      exportData,
      () => camera.click(),
    );
    for (const event of ["online", "offline"])
      window.addEventListener(event, networkStatus);
    c =
      (await db.get("catalogue")) ||
      (await (await fetch("./starter.txt")).json());
    validate(s);
    const legacy = await db.get("connection");
    const connections =
      (await db.get("connections")) ||
      (legacy
        ? [
            {
              ...legacy,
              scope: [],
              device: "Puhelin",
              base: JSON.stringify({
                list: unpackList(legacy.base),
                house: {},
              }),
            },
          ]
        : []);
    rooms = connections
      .map((r) => ({
        ...r,
        linked: s.lists[r.index],
        status: "Yhdistetään",
        polled: 0,
      }))
      .filter((r) => r.linked);
    family = new FamilySync({
      db,
      state: () => s,
      products: () => c,
      blocked: () => unsaved || syncing,
      legacy: () =>
        rooms.map(({ linked, ...room }) => ({
          ...room,
          index: s.lists.indexOf(linked),
        })),
      warn: flash,
      restore,
      notify: () => displaySync(family),
      install(next, catalog, activate) {
        const rebuild =
          catalog ||
          ["store", "favorites", "history", "links"].some(
            (k) => next && JSON.stringify(next[k]) !== JSON.stringify(s[k]),
          );
        if (activate) {
          rooms = [];
          tab = 0;
        }
        if (next) {
          const old = current(),
            i = next.lists.findIndex((l) => l.uid === old.uid);
          if (i >= 0) {
            for (const k of Object.keys(old)) delete old[k];
            Object.assign(old, next.lists[i]);
            next.lists[i] = old;
          } else document.querySelector(".tour[open]")?.close();
          Object.assign(s, next);
          undoEdit = undoRemoval = null;
        }
        if (catalog) c = catalog;
        if (rebuild) reindex();
        render();
        document.querySelector(".tour[open]")?.refreshCart(map);
        displaySync(family);
      },
    });
    await family.start();
    // Refresh a tab left open over the Monday boundary, including after sleep.
    const checkWeek = () => {
      if (
        document.hidden ||
        unsaved ||
        syncing ||
        document.querySelector("dialog[open]")
      )
        return;
      if (refreshTitles(s)) {
        save();
        render();
      }
    };
    document.addEventListener("visibilitychange", checkWeek);
    setInterval(checkWeek, 60000);
    helpButton.before(syncButton(family));
    displaySync(family);
    reindex();
    render();
    if (familyInvite) {
      familyDialog(family, familyInvite);
      familyInvite = null;
    }
    if (incomingInvite) shareDialog(incomingInvite);
    window.addEventListener("hashchange", () => {
      if (location.hash.startsWith("#perhe=")) {
        const url = location.href;
        historyReplace();
        familyDialog(family, url);
      }
      if (location.hash.startsWith("#koti=")) {
        const url = location.href;
        historyReplace();
        shareDialog(url);
      }
    });
    if (rooms.length) syncRoom();
    setInterval(() => {
      if (!document.hidden && navigator.onLine && rooms.length) syncRoom();
    }, 15000);
    window.addEventListener("online", () => syncRoom());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) syncRoom();
    });
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker
        .register("./sw.js")
        .catch(() => null);
      if (!reg) {
        flash("Offline-käyttö ei ole käytettävissä tässä selaimessa.");
        return;
      }
      const pending = () => {
        if (reg.waiting && navigator.serviceWorker.controller) {
          update = reg.waiting;
          render();
        }
      };
      pending();
      reg.addEventListener("updatefound", () =>
        reg.installing?.addEventListener("statechange", pending),
      );
    }
  } catch (e) {
    main.replaceChildren(
      warning(
        "Tallennettuja tietoja ei voitu avata. Salli selaimen tallennustila ja yritä uudelleen. Älä tyhjennä tietoja ilman varmuuskopiota.",
      ),
      btn("Yritä uudelleen", () => location.reload()),
    );
  }
}
const theme = matchMedia("(prefers-color-scheme: dark)");
function setTheme() {
  document.documentElement.dataset.layout = s.uiMode || "simple";
  document.documentElement.dataset.size = s.textSize || "normal";
  document.documentElement.dataset.theme =
    !s.theme || s.theme === "auto"
      ? theme.matches
        ? "dark"
        : "light"
      : s.theme;
}
theme.onchange = () => {
  if (s) setTheme();
};
async function exportData() {
  saveBlob(await backup(s), "Ostoslista-" + when() + ".ostosweb");
  await onboarding.exported();
  render();
}
function networkStatus() {
  for (const n of main.querySelectorAll(".network"))
    n.textContent = connectionLabel();
  const banner = main.querySelector(".offline");
  if (banner) banner.hidden = navigator.onLine;
}
function render() {
  if (refreshTitles(s)) save();
  setTheme();
  nav.replaceChildren(
    ...["Ostoslista", "Ateriat", "Viikko", "Asetukset"].map((t, i) =>
      btn(
        t,
        () => {
          tab = i;
          render();
          scrollTo(0, 0);
        },
        tab === i ? "active" : "",
        ["list", "groups", "calendar", "settings"][i],
      ),
    ),
  );
  main.replaceChildren([shopping, groups, weekView, settings][tab]());
  if (
    tab === 0 &&
    s.seenRelease !== "34" &&
    !onboarding.banner() &&
    s.lists.some((l) => l.items.length || l.groups.length)
  )
    main.prepend(
      split(
        btn(
          "Mitä uutta versiossa 34?",
          () => showHelp("", true),
          "plain",
          "help",
        ),
        tool("close", "Piilota päivitysuutiset", () => {
          s.seenRelease = "34";
          return changed();
        }),
      ),
    );
  if (drafts.size)
    main.prepend(
      stack(
        ...drafts.values(),
        note(
          "Keskeneräiset muutokset säilyvät tässä välilehdessä, kunnes lataat sivun uudelleen.",
        ),
      ),
    );
  main.prepend(el("p", "network warn offline", connectionLabel()));
  networkStatus();
  if (undoEdit && undoEdit.tab === tab)
    main.prepend(
      div(
        "between undo-bar",
        note(undoEdit.label),
        btn(
          "Kumoa",
          () => {
            const action = undoEdit;
            undoEdit = null;
            action.restore();
            return changed();
          },
          "tint",
        ),
      ),
    );
  if (unsaved)
    main.prepend(
      warning("Tallennus kesken tai tila loppui. Vie varmuuskopio."),
    );
  if (update)
    main.prepend(
      btn("Päivitä sovellus", (event) => {
        if (drafts.size)
          return flash("Tallenna keskeneräiset muutokset ennen päivitystä.");
        if (!unsaved) {
          event.currentTarget.disabled = true;
          event.currentTarget.textContent = "Päivitetään…";
          navigator.serviceWorker.oncontrollerchange = () => location.reload();
          update.postMessage("activate");
        }
      }),
    );
}
const heading = (k, t) => div("", el("p", "eyebrow", k), el("h1", "", t));
const panel = (...nodes) => div("panel stack", ...nodes);
const pickerLabel = "Hae tuotteita";
function picture(p) {
  if (p?.imageRef) {
    const img = el("img");
    img.src = p.imageRef;
    img.alt = "";
    return img;
  }
  return icon("cart");
}
function packLabel(p) {
  const a = price(p, s.store),
    d = p.details || {},
    origin =
      d.origins?.length === 1 && !d.variable
        ? String.fromCodePoint(
            ...[...d.origins[0]].map((v) => 127397 + v.charCodeAt(0)),
          )
        : "";
  return [
    p.pack,
    origin,
    d.organic ? "Luomu" : "",
    d.claims?.join(" "),
    a ? quote(p, s.store) : s.store ? "Hinta puuttuu" : "",
    a?.available === false ? "Ei saatavilla" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
function productSearch(term) {
  // Use one clear button on every browser, including WebKit and Android.
  const q = input(term, pickerLabel);
  q.inputMode = "search";
  q.setAttribute("role", "searchbox");
  return q;
}
async function learnChoice(term, p, remember = false) {
  if (
    remember ||
    (observeChoice(s, term, p) &&
      (await ask(
        "Valitsit saman tuotteen uudelleen. Muistetaanko valinta jatkossa?\n" +
          term +
          " → " +
          p.name,
      )))
  ) {
    rememberChoice(s, term, p);
  }
}
function picker({
  term = "",
  typing = false,
  row,
  onPick,
  multi = false,
  linking = false,
  shopping = false,
  listEdit = false,
  defer = false,
  purchaseDraft,
}) {
  const { d, body, close, foot } = modal(
    row ? "Vaihda tuote" : "Lisää tuotteita",
  );
  d.classList.add("picker");
  const q = productSearch(term),
    results = div("results"),
    filter = { claims: [] };
  let initial = !!row,
    remember = false,
    limit = 40;
  const sections = byDepartment();
  const department = select(
    Object.fromEntries([
      ["", "Kaikki osastot"],
      ...sectionOrder([...sections.keys()]).map((k) => [
        k,
        k + " (" + sections.get(k).length + ")",
      ]),
    ]),
    "",
    (value) => {
      filter.department = value;
      filters.open = false;
      q.oninput();
    },
  );
  department.setAttribute("aria-label", "Tuoteosasto");
  const filters = el(
    "details",
    "",
    el("summary", "", "Osastot ja suodattimet"),
    div(
      "stack tight",
      department,
      select(
        {
          "": "Kaikki alkuperät",
          fi: "Suomi",
          foreign: "Ulkomaat",
          mixed: "Vaihteleva",
        },
        "",
        (v) => {
          filter.origin = v;
          refresh();
        },
      ),
      actions(
        checkBox("Luomu", false, (v) => {
          filter.organic = v;
          refresh();
        }),
        checkBox("Tarjous", false, (v) => {
          filter.sale = v;
          refresh();
        }),
        ...Object.entries({
          G: "Gluteeniton",
          L: "Laktoositon",
          M: "Maidoton",
          V: "Vegaaninen",
        }).map(([k, t]) =>
          checkBox(t, false, (v) => {
            filter.claims = v
              ? [...filter.claims, k]
              : filter.claims.filter((a) => a !== k);
            refresh();
          }),
        ),
      ),
    ),
  );
  const tags = div("rail tags");
  const bar = div(
    "picker-tools stack tight",
    div(
      "search",
      icon("search"),
      q,
      tool("close", "Tyhjennä haku", () => {
        q.value = "";
        q.oninput();
      }),
    ),
    filters,
    tags,
    s.store && s.pickup && s.store !== s.pickup && note("Hinnat · " + s.store),
  );
  if (row && !linking && !purchaseDraft)
    bar.append(
      checkBox(
        "Muista valinta · " + (row.term || row.name || term),
        false,
        (v) => (remember = v),
      ),
    );
  if (linking) bar.append(note("Yhdistä tähän tuotteeseen · " + row.name));
  body.append(bar, results);
  foot.append(btn("Valmis", close, "primary full"));
  function refresh() {
    const scroll = results.scrollTop;
    tags.replaceChildren();
    for (const input of filters.querySelectorAll("input:checked, select")) {
      if (input.tagName === "SELECT" && !input.value) continue;
      const label =
        input.tagName === "SELECT"
          ? input.selectedOptions[0].text
          : input.parentElement.textContent;
      tags.append(
        btn(
          label + " ×",
          () => {
            if (input.tagName === "SELECT") input.value = "";
            else input.checked = false;
            input.dispatchEvent(new Event("change"));
          },
          "chip tint",
        ),
      );
    }
    const pref =
      (initial && stats.rows.find((e) => e.row === row)?.product?.sokId) ||
      s.preferences[prefKey(q.value)] ||
      s.preferences[lower(q.value)] ||
      s.preferences["fi:" + tokens(q.value).join(" ")];
    const source = filter.department
      ? byDepartment().get(filter.department) || []
      : index;
    let list = rank(source, q.value, {
      filter,
      store: s.store,
      pref,
      recipe: initial && !shopping,
      row,
      limit: limit + 1,
    });
    const unresolved =
      !linking &&
      !purchaseDraft &&
      q.value.trim() &&
      !filter.department &&
      !filter.origin &&
      !filter.sale &&
      !filter.organic &&
      !filter.claims.length &&
      !s.diet?.length
        ? historyMatches(stats, q.value, true)
        : [];
    const none = !list.length;
    if (none && !filter.department)
      list = rank(source, "", { filter, store: s.store, limit: limit + 1 });
    results.replaceChildren(
      note(
        none
          ? "Ei osumia. Kokeile toista hakua tai selaa luetteloa."
          : q.value
            ? "Osuvimmat ensin"
            : "Tuoteluettelo",
      ),
    );
    if (!none) results.firstChild.classList.add("result-hint");
    if (!q.value && !tags.children.length) {
      if (s.queries?.length)
        results.prepend(
          div(
            "rail",
            ...s.queries.map((t) =>
              btn(
                t,
                () => {
                  q.value = t;
                  q.oninput();
                },
                "chip",
                "search",
              ),
            ),
            btn(
              "Tyhjennä haut",
              async () => {
                s.queries = [];
                await save();
                refresh();
              },
              "chip plain",
            ),
          ),
        );
      if (list.some((p) => stats.frequency.has(p.sokId)))
        results.append(el("small", "eyebrow", "Suosikit ja usein ostetut"));
    }
    if (unresolved.length) {
      if (none)
        results.firstChild.textContent =
          "Ostohistoria · valitse ensin vastaava tuote";
      const pending = el(
        "details",
        "history-hits",
        el(
          "summary",
          "",
          "Ostohistoria · " + unresolved.length + " yhdistämättä",
        ),
      );
      pending.open = none;
      const showPending = (n) => {
        while (pending.children.length > 1) pending.lastChild.remove();
        for (const entry of unresolved.slice(0, n))
          pending.append(
            tile(
              icon("link"),
              entry.row.name,
              (entry.row.frequency || 1) + " ostoa · Yhdistä",
              () => guide([entry], refresh),
            ),
          );
        if (unresolved.length > n)
          pending.append(
            btn("Näytä lisää ostoksia", () => showPending(n + 20)),
          );
      };
      showPending(8);
      results.append(pending);
      if (none) results.append(note("Muut luettelon tuotteet"));
    }
    const inCart = new Map(
      (purchaseDraft
        ? purchaseDraft()
        : listEdit
          ? totals(current(), map).lines
          : []
      ).map((l) => [l.id, l.count]),
    );
    for (const p of list.slice(0, limit)) {
      const box = div("row");
      const existing =
        listEdit &&
        current().items.find(
          (e) => e.id === p.sokId && e.confirmed && e.explicit,
        );
      const already = inCart.get(p.sokId);
      const pick = async (n) => {
        const label = row?.term || term || q.value;
        if (q.value.trim() && !row && !purchaseDraft)
          s.queries = recentQueries(s.queries || [], q.value);
        if (existing) {
          existing.count = n;
          await changed();
        } else await onPick(p, n, remember);
        if (!defer && !linking && label.trim() && (remember || row || multi)) {
          await learnChoice(label, p, remember);
          await save();
        }
        if (!multi) close();
        else {
          refresh();
          flash(
            (existing ? "Päivitetty · " : "Lisätty · ") + p.name + " × " + n,
          );
        }
      };
      const chooseRow = () => {
        q.blur();
        if (!multi) return pick(1);
        let n = existing?.count || 1,
          start;
        const controls = split(
          btn(
            "Peru",
            () => {
              refresh();
            },
            "danger",
          ),
          step(n, (v) => (n = v)),
          btn(existing ? "Päivitä" : "Lisää", () => pick(n), "primary"),
        );

        box.append(controls);
        if (already && purchaseDraft)
          box.append(note("Lisätään aiempaan määrään (" + already + " kpl)."));
        else if (already && existing?.count !== already)
          box.append(
            note(
              "Muokkaat erillistä määrää. Ryhmien tuotteet säilyvät ennallaan.",
            ),
          );
        controls.scrollIntoView({ block: "nearest" });
        box.ontouchstart = (e) => (start = e.touches[0]);
        box.ontouchcancel = () => (start = null);
        box.ontouchend = run((e) => {
          if (!start) return;
          const dx = e.changedTouches[0].clientX - start.clientX;
          const dy = e.changedTouches[0].clientY - start.clientY;
          start = null;
          if (Math.abs(dx) > 85 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
            e.preventDefault();
            return dx > 0 ? pick(n) : refresh();
          }
        });
      };
      const b = tile(
        picture(p),
        p.name,
        [
          already && (purchaseDraft ? "Ostettu × " : "Listalla × ") + already,
          packLabel(p),
          stats.frequency.has(p.sokId) &&
            stats.frequency.get(p.sokId) + " ostoa",
        ]
          .filter(Boolean)
          .join(" · "),
        () => {
          if (box.children.length === 1) return chooseRow();
        },
        icon(multi ? "plus" : "next"),
      );
      const star = tool("star", "Suosikki · " + p.name, async () => {
        const id = p.sokId;
        s.favorites ||= [];
        s.favorites = s.favorites.includes(id)
          ? s.favorites.filter((x) => x !== id)
          : [...s.favorites, id];
        reindex();
        await changed();
        refresh();
      });
      star.setAttribute(
        "aria-pressed",
        String(s.favorites?.includes(p.sokId) || false),
      );
      if (already) box.classList.add("in-list");
      box.append(div("line result-line", b, star));
      results.append(box);
    }
    if (list.length > limit)
      results.append(
        btn("Näytä lisää", () => {
          limit += 40;
          refresh();
        }),
      );
    results.scrollTop = scroll;
  }
  q.oninput = () => {
    initial = false;
    limit = 40;
    results.scrollTop = 0;
    refresh();
  };
  refresh();
  q.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      q.blur();
    }
  };
  if (typing) q.focus({ preventScroll: true });
}
function add(r) {
  const l = current(),
    old = l.items.find(
      (e) => e.id === r.id && e.id && e.explicit && e.confirmed,
    );
  if (old && old.count + r.count <= 999) old.count += r.count;
  else l.items.push(r);
  return changed();
}
function searchField(label, action, open) {
  const q = input("", label);
  q.setAttribute("role", "searchbox");
  q.inputMode = "search";
  function launch(typing) {
    q.blur();
    const term = q.value;
    q.value = "";
    open(term, typing);
  }
  q.onclick = q.oninput = () => launch(true);
  return div(
    "search",
    tool("search", action, () => launch(false)),
    q,
  );
}
function search() {
  return searchField(pickerLabel, "Lisää tuotteita", (term, typing) =>
    picker({
      typing,
      term,
      multi: true,
      listEdit: true,
      onPick: (p, n) => add(productRow(p, n)),
    }),
  );
}
function mealSearch() {
  return searchField("Hae aterioita", "Lisää aterioita", (query, typing) => {
    const { body, close, d } = modal("Hae aterioita");
    d.classList.add("picker", "meal-search");
    const term = input(query, "Hae ateriaa tai aineksia", "search"),
      results = div("results");
    function draw() {
      const matches = meals(s.templates, s, { query: term.value, map }).filter(
        ({ g }) => !g.draft,
      );
      results.replaceChildren();
      for (const { g } of matches) {
        const row = tile(
          mealPicture(g),
          g.name,
          g.parts.length + " ainesta · " + g.servings + " annosta",
          () => {
            close();
            return addCopy(g);
          },
          icon("plus"),
        );
        row.setAttribute("aria-label", "Lisää ateria · " + g.name);
        results.append(row);
      }
      if (!matches.length)
        results.append(
          note(
            term.value
              ? "Ei osumia."
              : "Tallenna ensin ateria Ateriat-välilehdellä.",
          ),
          btn(
            "Avaa ateriat",
            () => {
              close();
              tab = 1;
              render();
              scrollTo(0, 0);
            },
            "tint",
          ),
        );
      results.scrollTop = 0;
    }
    term.oninput = draw;
    term.onkeydown = (e) => {
      if (e.key === "Enter") term.blur();
    };
    body.append(div("search", icon("search"), term), results);
    draw();
    if (typing) term.focus({ preventScroll: true });
  });
}
function removeEntry(array, index, label) {
  const [item] = array.splice(index, 1);
  undoRemoval = null;
  undoEdit = {
    tab,
    label,
    restore() {
      array.splice(index, 0, item);
    },
  };
}
function removeAt(list, collection, i) {
  undoEdit = null;
  const [removed] = list[collection].splice(i, 1);
  undoRemoval = { list, collection, i, removed };
  return changed();
}
function quickPicks() {
  const popular = index
    .filter((e) => e.favorite || e.frequency)
    .sort(
      (a, b) =>
        Number(b.favorite) - Number(a.favorite) || b.frequency - a.frequency,
    );
  if (!popular.length) return div("quick-empty");
  const rail = div("rail");
  for (const e of popular.slice(0, 20))
    rail.append(
      btn(
        (e.favorite ? "★ " : "") + e.p.name,
        async () => {
          await add(productRow(e.p));
          flash("Lisätty · " + e.p.name);
        },
        "chip",
        "plus",
      ),
    );
  return div(
    "stack tight",
    el("small", "eyebrow", "Suosikit ja usein ostetut"),
    rail,
  );
}
function daily() {
  return everyday({
    s,
    map,
    stats,
    index,
    list: current(),
    collector:
      family?.config?.name || rooms.find((r) => r.linked === current())?.device,
    onClose: () => syncRoom(),
    changed,
    picture,
    picker,
  });
}
function priceWarning(cart) {
  const offers = cart.lines.map((l) => price(map.get(l.id), s.store));
  const old = offers.filter((a) => a && stale(a)).length,
    missing = offers.filter((a) => !a).length;
  return old || missing
    ? warning(
        [
          old ? old + " vanhentunutta hintaa" : "",
          missing ? missing + " puuttuvaa hintaa" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      )
    : div("");
}
const lastAmounts = new WeakMap();
const folds = new WeakMap();
function shopping() {
  const simple = s.uiMode !== "advanced";
  const l = current(),
    room = rooms.find((r) => r.linked === l),
    cart = totals(l, map);
  const rows = div("stack tight");
  l.items.forEach((r, i) => {
    const p = map.get(r.id);
    rows.append(
      div(
        "line row",
        div(
          "grow",
          tile(
            picture(p),
            p?.name || r.term,
            p
              ? r.confirmed
                ? [
                    !s.compact && p.pack,
                    price(p, s.store) &&
                      money(price(p, s.store).cents * r.count) +
                        (stale(price(p, s.store)) ? " *" : ""),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Tarkista ehdotus · " + r.term
              : "Valitse tuote",
            () =>
              picker({
                term: r.term,
                shopping: true,
                row: r,
                onPick: (newP) => {
                  l.items[i] = productRow(newP, r.count);
                  return changed();
                },
              }),
          ),
        ),
        step(r.count, (n) => {
          r.count = n;
          return changed();
        }),
        tool("close", "Poista " + r.term, () => {
          return removeAt(l, "items", i);
        }),
      ),
    );
  });
  l.groups.forEach((g, i) =>
    rows.append(
      div(
        "line row",
        div(
          "grow",
          tile(
            mealPicture(g),
            g.name,
            g.parts.length +
              " ainesta · " +
              g.servings * g.batches +
              " annosta",
            () => edit(g, "copy", i),
          ),
        ),
        step(g.batches, (v) => {
          g.batches = v;
          return changed();
        }),
        tool("close", "Poista ryhmä", () => {
          return removeAt(l, "groups", i);
        }),
      ),
    ),
  );
  for (const [i, row] of [...rows.children].entries()) {
    let start;
    row.ontouchstart = (e) => {
      start = e.touches.length === 1 ? e.touches[0] : null;
    };
    row.ontouchcancel = () => (start = null);
    row.ontouchend = run((e) => {
      if (!start) return;
      const dx = start.clientX - e.changedTouches[0].clientX;
      const dy = start.clientY - e.changedTouches[0].clientY;
      start = null;
      if (dx > 96 && dx > 2 * Math.abs(dy)) {
        if (e.cancelable) e.preventDefault();
        return i < l.items.length
          ? removeAt(l, "items", i)
          : removeAt(l, "groups", i - l.items.length);
      }
    });
  }
  const departments = new Map();
  [...rows.children].forEach((row, i) => {
    const item = l.items[i],
      key = item
        ? aisle(item.confirmed && map.get(item.id))
        : "Ateriat ja ryhmät";
    if (!departments.has(key)) departments.set(key, []);
    departments.get(key).push(row);
  });
  const collapsed = folds.get(l) || new Set();
  folds.set(l, collapsed);
  for (const key of sectionOrder(
    [...departments.keys()],
    s.aisleOrders?.["shop:" + (s.pickup || s.store || "Oma kauppa")] ||
      s.aisles,
  )) {
    const lines = departments.get(key);
    const group = el(
      "details",
      "department",
      el("summary", "", key + " · " + lines.length),
      ...lines,
    );
    group.open = !collapsed.has(key);
    group.ontoggle = () => {
      if (group.isConnected) {
        if (group.open) collapsed.delete(key);
        else collapsed.add(key);
      }
    };
    rows.append(group);
  }
  if (!rows.children.length) {
    const img = el("img");
    img.src = "bag.svg";
    img.alt = "";
    rows.append(
      div(
        "empty",
        img,
        title("Mitä ostetaan tänään?"),
        note("Hae tuote, lisää oma ryhmä tai tuo reseptin ainekset listalle."),
        !!s.archives?.length &&
          btn("Arkistoidut listat", showArchives, "tint full", "archive"),
      ),
    );
  }
  lastAmounts.set(l, new Map(cart.lines.map((x) => [x.id, x.count])));
  const more = () => {
    const { body, close } = modal("Listan toiminnot");
    if (hasRows(l)) body.append(purchaseButton(close), deleteButton(close));
    body.append(
      btn(
        "Arkistoidut listat",
        () => {
          close();
          showArchives();
        },
        "",
        "archive",
      ),
    );
    body.append(
      btn(
        "Hallitse listoja",
        () => {
          close();
          manageLists();
        },
        "",
        "edit",
      ),
      btn(
        s.compact ? "Näytä tuotetiedot" : "Tiivis näkymä",
        () => {
          s.compact = !s.compact;
          close();
          return changed();
        },
        "",
        "list",
      ),
    );
    if (simple) {
      body.append(
        btn("Hinnat ja kulut", () => {
          close();
          costs({ s, map, stats, list: l, changed, picture, picker });
        }),
      );
      if (pools(l, map).length)
        body.append(
          btn("Optimoi pakkaukset", () => {
            close();
            packOptions();
          }),
        );
    }
    body.append(
      btn("Avaa kotivarasto", () => {
        close();
        pantry();
      }),
    );
  };
  const left = panel(
    split(
      div("grow", heading(s.pickup || "S-ryhmä", l.title)),
      tool("share", "Jaa lista", () => shareDialog()),
      tool("more", "Listan toiminnot", more),
    ),
    s.lists.length > 1 &&
      btn("Vaihda listaa · " + s.lists.length, manageLists, "tint", "list"),
    room &&
      btn(
        "Yhteinen lista · " +
          (pendingSync(room) ? "Odottaa lähetystä" : room.status),
        () => shareDialog(),
        "tint",
        "share",
      ),
    div("shop-searches", search(), mealSearch()),
    onboarding.banner(),
    !simple && quickPicks(),
    !simple && daily().ideas(),
    undoRemoval?.list === l &&
      div(
        "between undo-bar",
        note("Rivi poistettu"),
        btn(
          "Kumoa",
          () => {
            const u = undoRemoval;
            undoEdit = null;
            undoRemoval = null;
            l[u.collection].splice(u.i, 0, u.removed);
            return changed();
          },
          "tint",
        ),
      ),
    rows,
  );
  const total = cart.lines.reduce((a, v) => a + v.count, 0);
  const prices = cart.lines.map(
    (v) => price(map.get(v.id), s.store)?.cents * v.count,
  );
  const right = stack(
    div(
      "panel stack soft shop-summary",
      title("Ostokset"),
      !simple &&
        btn("Hinnat ja kulut", () =>
          costs({ s, map, stats, list: l, changed, picture, picker }),
        ),
      priceWarning(cart),
      !simple && s.pickup && bold("Nouto · " + s.pickup),
      !simple && s.store && note("Hinnat · " + s.store),
      cart.lines.length > 0 &&
        btn("Kauppatila", () => daily().shoppingMode(), "tint", "list"),
      !simple && btn("Kotivarasto", pantry),
      !simple &&
        split(note("Tuotteita"), bold(cart.lines.length + " erilaista")),
      split(note("Pakkauksia"), bold(total + " kpl")),
      prices.length > 0 &&
        prices.every(Number.isFinite) &&
        note("Arvio " + fmt(prices.reduce((a, v) => a + v, 0) / 100) + " €"),
      cart.pending.length > 0 &&
        warning(cart.pending.length + " riviä odottaa valintaa"),
      btn("Tarkista ostokset", preview, "primary", "cart"),
      hasRows(l) && deleteButton(null, true),
      !simple &&
        pools(l, map).length > 0 &&
        btn("Optimoi pakkaukset", packOptions),
    ),
    !simple &&
      panel(
        title("Omat ryhmät"),
        ...[...s.templates]
          .sort(
            (a, b) =>
              ((s.recent || []).indexOf(a.name) + 1 || 99) -
              ((s.recent || []).indexOf(b.name) + 1 || 99),
          )
          .slice(0, 4)
          .map((g, i) =>
            tile(
              mealPicture(g),
              g.name,
              g.parts.length + " ainesta",
              () => addCopy(g),
              icon("plus"),
            ),
          ),
        btn("Tuo resepti linkistä", importRecipe, "", "link"),
        btn(
          "Kaikki ryhmät",
          () => {
            tab = 1;
            render();
          },
          "plain",
          "groups",
        ),
      ),
  );
  const ready = hasRows(l);
  const dock =
    ready &&
    div(
      "checkout",
      div(
        "grow",
        bold(total + " kpl"),
        note(
          cart.pending.length
            ? cart.pending.length + " tarkistettavaa"
            : prices.every(Number.isFinite)
              ? "Arvio " + money(prices.reduce((a, b) => a + b, 0))
              : "Ostoslista",
        ),
      ),
      deleteButton(null, true),
      btn("Tarkista ostokset", preview, "primary", "cart"),
    );
  return div("layout shop" + (s.compact ? " compact" : ""), left, right, dock);
}
function manageLists() {
  const { body, close } = modal("Omat listat"),
    name = input(current().title, "Listan nimi");
  body.append(
    name,
    nameWarning(s, name),
    actions(
      btn("Nimeä uudelleen", () => {
        check(name.value.trim());
        if (current().title !== name.value.trim()) current().customTitle = true;
        current().title = name.value.trim();
        close();
        return changed();
      }),
      btn(
        "Uusi lista",
        () => {
          const create = modal("Uusi lista"),
            suggestion = suggestedTitle(s),
            next = input(suggestion, "Uuden listan nimi");
          next.maxLength = 120;

          create.body.append(
            field("Uuden listan nimi", next),
            nameWarning(s, next),
          );
          create.foot.append(
            btn("Peruuta", create.close, "plain"),
            btn(
              "Luo lista",
              () => {
                check(next.value.trim(), "Anna listalle nimi.");
                const created = blankList(next.value.trim());
                if (created.title !== suggestion) created.customTitle = true;
                s.lists.unshift(created);
                s.current = 0;
                create.close();
                close();
                return changed();
              },
              "primary",
            ),
          );
        },
        "primary",
      ),
    ),
  );
  if (s.lists.length > 1 || hasRows(current()))
    body.append(deleteButton(close));
  s.lists.forEach((l, i) =>
    body.append(
      tile(
        icon("list"),
        l.title,
        l.items.length +
          l.groups.length +
          " riviä" +
          (rooms.some((r) => r.linked === l) ? " · Jaettu" : ""),
        () => {
          s.current = i;
          close();
          return changed();
        },
      ),
    ),
  );
}
async function preview() {
  const { body, foot, close } = modal("Tarkista ostokset");
  const list = current();
  async function refresh() {
    const cart = totals(list, map);
    body.replaceChildren();
    foot.replaceChildren();
    if (s.pickup)
      body.append(
        bold("Nouto · " + s.pickup),
        note("Vahvista myymälä ja noutoaika S-kaupoissa."),
      );
    if (s.store) body.append(note("Hinta-arvion lähde · " + s.store));
    body.append(priceWarning(cart));
    const subtotal = cost(cart, map, s.store);
    if (subtotal.known)
      body.append(
        bold(
          (subtotal.complete
            ? "Arvio yhteensä"
            : "Tunnetut hinnat (" +
              subtotal.known +
              "/" +
              (cart.lines.length + cart.pending.length) +
              ")") +
            " · " +
            fmt(subtotal.cents / 100) +
            " €",
        ),
      );
    if (cart.pending.length)
      body.append(warning("Valitse puuttuvat tuotteet ja vahvista määrät."));
    for (const r of cart.pending) {
      const group = list.groups.find((g) => g.parts.includes(r));
      body.append(
        split(
          div("grow", bold(r.raw), note(group?.name || "Valitse tuote")),
          btn(
            "Muokkaa",
            () => {
              if (!group) return editLine([{ row: r, group: null }], r.count);
              close();
              edit(group, "copy", list.groups.indexOf(group));
            },
            "tint",
          ),
        ),
      );
    }
    const sections = new Map();
    for (const line of cart.lines) {
      const key = aisle(map.get(line.id));
      if (!sections.has(key)) sections.set(key, []);
      sections.get(key).push(line);
    }
    for (const key of sectionOrder(
      [...sections.keys()],
      s.aisleOrders?.["shop:" + (s.pickup || s.store || "Oma kauppa")] ||
        s.aisles,
    )) {
      body.append(
        el("h3", "checkout-department", key + " · " + sections.get(key).length),
      );
      for (const v of sections.get(key)) {
        const product = map.get(v.id),
          offer = price(product, s.store);
        body.append(
          split(
            div(
              "grow",
              bold(v.name),
              note(v.count + " kpl"),
              offer && note(quote(product, s.store)),
              el(
                "small",
                "",
                product?.pack || "",
                offer ? " · " + fmt((v.count * offer.cents) / 100) + " €" : "",
              ),
            ),
            btn(
              "Muokkaa",
              () => editLine(reviewSources(list, map, v.id), v.count),
              "tint",
            ),
          ),
        );
      }
    }
    if (!cart.lines.length && !cart.pending.length)
      body.append(note("Ei ostettavia tuotteita."));
    if (cart.lines.length && !cart.pending.length) {
      try {
        const open = link(
          "Avaa S-kaupassa",
          await basket(cart, map),
          "button primary full",
        );
        const sent = checkoutLines(cart, map);
        // Keep normal new-tab navigation. Only an activated external link
        // arms this list, never generating a URL or opening the preview.
        const remember = run(async (e) => {
          if (e.defaultPrevented || (e.type === "auxclick" && e.button !== 1))
            return;
          if (list !== current() || !hasRows(list)) {
            e.preventDefault();
            return;
          }
          list.checkout = sent;
          await save();
        });
        open.onclick = remember;
        open.onauxclick = remember;
        foot.append(open);
      } catch (e) {
        foot.append(warning(e.message));
      }
    }
    if (hasRows(list)) foot.append(purchaseButton(close), deleteButton(close));
  }
  function editLine(sources, originalCount) {
    const editor = modal("Muokkaa tuotetta");
    editor.d.guard = async () =>
      (product === original && count === originalCount && !remember) ||
      (await ask("Hylätäänkö muutokset?"));
    const { row, group } = sources[0];
    const original = map.get(row.id);
    let product = original,
      count = originalCount,
      remember = false;
    const info = stack(),
      details = stack();
    function show() {
      info.replaceChildren(
        bold(product?.name || row.term),
        note(product ? packLabel(product) : "Valitse tuote"),
      );
      details.replaceChildren();
      if (sources.length > 1 || (group && count % group.batches))
        details.append(
          note(
            "Muutos siirtää kokonaismäärän omaksi ostoslistan riviksi. Ryhmien alkuperäiset rivit jäävät pois ostoksista.",
          ),
        );
      else if (group)
        details.append(
          note("Muutos koskee vain listalla olevaa ryhmää " + group.name + "."),
        );
    }
    async function apply(remove) {
      if (!remove) check(product, "Valitse tuote.");
      if (
        remove ||
        product !== original ||
        count !== originalCount ||
        !row.confirmed
      ) {
        if (!remove && product !== original)
          await learnChoice(row.term, product, remember);
        if (remove) {
          const before = clone(list);
          undoRemoval = null;
          undoEdit = {
            tab,
            label: "Tuote poistettu",
            restore() {
              Object.assign(list, before);
            },
          };
        }
        updateReviewed(list, sources, remove ? null : product, count);
        await changed();
      }
      editor.close();
      await refresh();
    }
    editor.body.append(
      info,
      btn(
        product ? "Vaihda tuote" : "Valitse tuote",
        () =>
          picker({
            term: row.term || product?.name,
            row,
            defer: true,
            onPick: (p, n, shouldRemember) => {
              remember = shouldRemember;
              product = p;
              show();
            },
          }),
        "",
        "search",
      ),
      split(
        note("Määrä yhteensä"),
        step(count, (n) => {
          count = n;
          show();
        }),
      ),
      details,
    );
    editor.foot.append(
      btn("Poista", () => apply(true), "danger"),
      btn("Peruuta", editor.close, "plain"),
      btn("Tallenna", () => apply(false), "primary grow"),
    );
    show();
  }
  await refresh();
}
function groups() {
  const area = stack(
    heading("Omat ryhmät", "Ateriat"),
    actions(
      btn("Tuo resepti linkistä", importRecipe, "primary", "link"),
      btn("Uusi ryhmä", () => edit(), "", "plus"),
    ),
  );
  if (!s.templates.length)
    area.append(
      panel(
        title("Suosikit talteen"),
        note(
          "Tallenna ateria tai arjen vakiotuotteet. Voit muuttaa ostoslistan annoksia erikseen.",
        ),
      ),
    );
  const sort = select(
    {
      "": "Oletus",
      recent: "Viimeksi valmistetut",
      popular: "Useimmin lisätyt",
      minutes: "Nopeimmat",
      price: "Edullisin / annos",
      protein: "Eniten proteiinia / annos",
    },
    "",
    show,
  );
  const cards = div("meal-grid" + (s.mealGrid ? "" : " meal-list")),
    q = input("", "Hae ateriaa tai aineksia", "search");
  const groups = [
    ...new Set(s.templates.map((g) => g.category).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, "fi"));
  const filter = select(
    {
      "": "Kaikki",
      favorite: "Suosikit",
      recent: "Valmistettu",
      pantry: "Aineksia kotona",
      ideas: "Päivän ideat",
    },
    "",
    show,
  );
  const category = select(
    { "": "Kaikki luokat", ...Object.fromEntries(groups.map((v) => [v, v])) },
    "",
    show,
  );
  const caption = stack();
  function show() {
    const mode = filter.value;
    const matches = meals(s.templates, s, {
      query: q.value,
      category: category.value,
      mode,
      map,
    });
    cards.replaceChildren();
    caption.replaceChildren();
    if (mode === "ideas")
      caption.append(
        note(
          "Etusijalla kotona olevat ainekset ja suosikit. Hiljattain valmistetut ateriat jäävät alemmas. Tarkista määrät.",
        ),
      );
    if (!matches.length)
      caption.append(note("Ei sopivia ryhmiä. Kokeile toista hakua."));
    for (const { g, have, total } of sortedMeals(
      matches,
      sort.value,
      mealMetrics,
    )) {
      const i = s.templates.indexOf(g);
      let batches = g.batches,
        servings = g.servings;
      const cost = note(""),
        details = div("stack tight");
      function reprice() {
        const metrics = mealMetrics({ ...mealCopy(g, servings), batches });
        cost.textContent = metrics.cents
          ? metrics.complete
            ? money(metrics.cents) +
              " · " +
              money(metrics.cents / Math.max(1, metrics.servings)) +
              " / annos"
            : "Tunnetut hinnat " + money(metrics.cents)
          : "";
        cost.hidden = !metrics.cents;
        details.replaceChildren(metricsView(metrics, true));
      }
      reprice();
      const star = tool(
        "star",
        g.favorite ? "Poista ateriasuosikeista" : "Merkitse ateriasuosikiksi",
        async () => {
          g.favorite = !g.favorite;
          await save();
          show();
        },
      );
      star.setAttribute("aria-pressed", String(!!g.favorite));
      const cooked = g.cookedAt && new Date(g.cookedAt);
      const today =
        cooked && cooked.toDateString() === new Date().toDateString();
      const mark = btn(
        today ? "Valmistettu tänään" : "Valmistin tänään",
        async () => {
          if (today) delete g.cookedAt;
          else g.cookedAt = Date.now();
          await save();
          show();
        },
        today ? "tint" : "plain",
        "calendar",
      );
      mark.setAttribute("aria-pressed", String(!!today));
      cards.append(
        div(
          "meal-card box stack tight",
          split(
            tile(
              mealPicture(g),
              g.name,
              [
                g.draft ? "Luonnos" : "",
                g.category,
                g.servings + " annosta",
                g.minutes && g.minutes + " min",
              ]
                .filter(Boolean)
                .join(" · "),
              () => edit(g, "template", i),
              icon("edit"),
            ),
            star,
          ),
          s.uiMode === "advanced" && cost,
          el(
            "details",
            "meal-extra",
            el("summary", "", "Tiedot ja annokset"),
            div(
              "stack tight",
              split(
                note("Annosta / erä"),
                step(
                  servings,
                  (n) => {
                    const before = servings;
                    servings = n;
                    try {
                      reprice();
                    } catch (e) {
                      servings = before;
                      throw e;
                    }
                  },
                  "Annosta",
                ),
              ),
              details,
              note(
                [
                  "Kotona " + have + " / " + total,
                  cooked &&
                    !today &&
                    "Valmistettu " + cooked.toLocaleDateString("fi"),
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
              actions(
                g.url && link("Resepti", recipeURL(g.url)),
                btn("Tee kopio", () =>
                  edit(
                    {
                      ...clone(g),
                      name: g.name + " (kopio)",
                      favorite: false,
                      cookedAt: undefined,
                      timesAdded: undefined,
                    },
                    "new",
                    -1,
                    true,
                  ),
                ),
              ),
            ),
          ),
          s.uiMode === "advanced" && !g.draft && mark,
          split(
            step(
              batches,
              (v) => {
                batches = v;
                reprice();
              },
              "Erät",
            ),
            btn(
              g.draft ? "Viimeistele" : "Lisää",
              () =>
                g.draft
                  ? edit(g, "template", i)
                  : addCopy({ ...mealCopy(g, servings), batches }, g),
              "primary",
              "plus",
            ),
          ),
        ),
      );
    }
  }
  q.oninput = show;
  if (s.templates.length) {
    const ideas = btn(
      "Mitä tänään syötäisiin?",
      () => {
        filter.value = "ideas";
        show();
      },
      "tint",
    );
    const controls = [
      line(
        field("Näytä", filter),
        groups.length > 0 && field("Luokka", category),
      ),
      split(
        field("Järjestä", sort),
        btn(
          s.mealGrid ? "Listanäkymä" : "Ruudukkonäkymä",
          async (e) => {
            s.mealGrid = !s.mealGrid;
            cards.classList.toggle("meal-list", !s.mealGrid);
            e.currentTarget.textContent = s.mealGrid
              ? "Listanäkymä"
              : "Ruudukkonäkymä";
            await save();
          },
          "tint",
        ),
      ),
    ];
    if (s.uiMode !== "advanced")
      area.append(
        q,
        el(
          "details",
          "",
          el("summary", "", "Suodata ja järjestä"),
          stack(ideas, ...controls),
        ),
      );
    else area.append(ideas, q, ...controls);
    area.append(caption, cards);
  }
  show();
  return area;
}
function addCopy(g, source = g) {
  const copy = clone(g);
  if (copy.draft) {
    edit(g, "template", s.templates.indexOf(g));
    return;
  }
  if (s.templates.includes(source))
    source.timesAdded = (source.timesAdded || 0) + 1;
  current().groups.push(copy);
  s.recent = [
    copy.name,
    ...(s.recent || []).filter((n) => n !== copy.name),
  ].slice(0, 8);
  tab = 0;
  return changed("Lisätty listalle · " + g.name);
}
function importRecipe() {
  const { body, foot, close, d } = modal("Tuo resepti linkistä");
  const onlineReader = location.origin === "https://n1ghtime.github.io";
  const endpoint = onlineReader
    ? "https://ostoslista-reseptit.ostoslista-web.workers.dev/recipe"
    : "./recipe";
  const url = input("", "https://…", "url"),
    name = input("", "Reseptin nimi"),
    portion = input("", "Alkuperäinen annosmäärä", "number"),
    text = input("", "Yksi aines riville", "textarea"),
    status = stack();
  let yieldText = "",
    prep,
    copyOf;
  resumable(
    d,
    () => !!(text.value || url.value || name.value || portion.value),
  );
  const fill = (r) => {
    name.value = r.name;
    text.value = r.text;
    yieldText = r.yieldText;
    prep =
      Number.isInteger(r.minutes) && r.minutes > 0 && r.minutes <= 10080
        ? r.minutes
        : undefined;
    portion.value = baseServings(yieldText) || "";
    status.replaceChildren(
      note("Resepti luettu · " + (yieldText || "tarkista annosmäärä")),
    );
  };
  const open = () => {
    const u = recipeURL(url.value);
    url.value = u;
    return u;
  };
  const get = btn(
    "Tuo resepti",
    async () => {
      const u = open();

      const old = s.templates.findIndex((g) => g.url === u);
      if (
        old >= 0 &&
        (await ask(
          "Resepti on jo tallennettu. Avaa se? Valitse Peruuta, jos haluat tehdä kopion.",
        ))
      ) {
        close();
        return edit(s.templates[old], "template", old);
      }
      copyOf = old >= 0 ? u : undefined;
      const before = [name.value, portion.value, text.value];
      get.disabled = true;
      status.replaceChildren(note("Haetaan aineksia…"));
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: u }),
          signal: AbortSignal.timeout(13000),
          credentials: "omit",
          redirect: "error",
        });
        if (res.status === 429) {
          status.replaceChildren(
            warning("Liian monta hakua. Yritä minuutin kuluttua uudelleen."),
          );
          return;
        }
        if (!res.ok) throw Error();
        const data = await res.json();
        if ((!d.open && !d.parked) || u !== url.value) return;
        if (before.some((v, i) => v !== [name, portion, text][i].value)) {
          status.replaceChildren(
            note(
              "Säilytettiin omat muutoksesi. Voit hakea reseptin uudelleen.",
            ),
          );
          return;
        }
        readLines(data.text);
        fill(data);
      } catch {
        status.replaceChildren(
          warning(
            "Linkkiä ei voitu lukea. Avaa resepti ja liitä ainekset tai tuo tallennettu HTML-sivu.",
          ),
          link("Avaa resepti", u),
          btn("Liitä sivun teksti", () => text.focus()),
        );
      } finally {
        get.disabled = false;
      }
    },
    "primary",
  );
  body.append(
    note(
      onlineReader
        ? "Liitä linkki ja valitse Tuo resepti. Vain reseptiosoite lähetetään Cloudflaren kautta luettavaksi."
        : "Liitä linkki tai pelkät ainekset. Linkki avataan tämän laitteen lukupalvelussa.",
    ),
    field("Reseptilinkki", url),
    actions(
      get,
      btn("Tuo tiedosto", () =>
        choose(".html,.htm,.resepti", async (file) => {
          check(file.size <= 4000000);
          if (/\.resepti$/i.test(file.name)) {
            const data = JSON.parse(await file.text());
            check(
              data.version === 1 &&
                typeof data.name === "string" &&
                typeof data.yieldText === "string" &&
                typeof data.text === "string",
            );
            readLines(data.text);
            url.value = data.url ? recipeURL(data.url) : "";
            fill(data);
          } else fill(extract(await file.text(), url.value ? open() : ""));
        }),
      ),
    ),
    status,
    el(
      "details",
      "",
      el("summary", "", "Reseptisivut ja yksityisyys"),
      note(
        "Osoitteesta poistetaan seurantaparametrit. Sivusto voi estää haun. Aineslistan liittäminen toimii myös ilman verkkoyhteyttä.",
      ),
      note(Object.keys(sites).join(" · ")),
    ),
    btn("Perusainekset", staples),
    field("Nimi", name),
    field("Annoksia lähteessä", portion),
    field("Liitä ainekset", text),
    note(
      "Voit myös liittää koko sivun tekstin. Ainekset- ja Valmistus-otsikot rajaavat aineslistan.",
    ),
    btn("Vie aineslista tiedostoon", () => {
      readLines(text.value);
      const data = {
        version: 1,
        url: url.value ? open() : "",
        name: name.value.trim() || "Resepti",
        text: text.value,
        yieldText: portion.value || yieldText,
        minutes: prep,
      };
      saveBlob(new Blob([JSON.stringify(data)]), "Ostoslista.resepti");
    }),
    note(
      "Voit avata .resepti-tiedoston toisella laitteella valinnalla Tuo tiedosto. Myös tallennettu HTML-sivu käy.",
    ),
  );
  foot.append(
    btn(
      "Tarkista ainekset",
      () => {
        const base = +portion.value;
        check(
          Number.isInteger(base) && base > 0 && base <= 999,
          "Vahvista alkuperäinen annosmäärä.",
        );
        const parts = readLines(text.value);
        for (const r of parts) prepareIngredient(r, index, s);
        const g = {
          name: name.value.trim() || "Uusi resepti",
          icon: "🍝",
          url: url.value ? open() : "",
          yieldText,
          minutes: prep,
          parts,
          base,
          servings: base,
          batches: 1,
        };
        close();
        edit(g, "new", -1, copyOf === g.url);
      },
      "primary full",
    ),
  );
}
const helpButton = tool("help", "Ohjeet", () => showHelp());
camera.before(helpButton);
camera.append(icon("camera"));
start();
function edit(original, mode = "new", idx = -1, copyConfirmed = false) {
  const g = clone(
    original || {
      name: "",
      icon: "🍝",
      parts: [],
      base: 1,
      servings: 1,
      batches: 1,
    },
  );
  const { body, foot, close, d } = modal(
    mode === "copy" ? "Muokkaa listalla" : "Muokkaa ryhmää",
  );
  const originalList = current(),
    before = JSON.stringify(original);
  function locate() {
    if (mode === "new") return;
    const entries = mode === "copy" ? current().groups : s.templates;
    const at = entries.indexOf(original);
    check(
      (mode !== "copy" || current() === originalList) &&
        at >= 0 &&
        JSON.stringify(original) === before,
      "Alkuperäinen ryhmä on muuttunut. Tarkista lista ja avaa ryhmä uudelleen.",
    );
    idx = at;
  }
  body.append(
    note(
      mode === "copy"
        ? "Muokkaat vain tämän listan kopiota."
        : mode === "new"
          ? "Tallennat uuden ryhmän."
          : "Muokkaat tallennettua ryhmää. Listojen kopiot säilyvät ennallaan.",
    ),
  );
  const corrections = new Map();
  const name = input(g.name, "Ryhmän nimi"),
    rows = stack(),
    summary = stack(),
    icons = [
      "🍝",
      "🍲",
      "🥗",
      "🍰",
      "🍞",
      "🧀",
      "🥕",
      "🍕",
      "🛒",
      "🧼",
      "🧸",
      "🏡",
      "⭐",
    ];
  name.maxLength = 160;
  const thumbnail = imageEditor(g.thumbnail, "Valitse aterian kuva"),
    category = input(g.category || "", "Esim. Arkiruoka"),
    minutes = input(g.minutes || "", "Valmistusaika minuutteina", "number");
  category.maxLength = 60;
  minutes.min = 1;
  minutes.max = 10080;
  const options = Object.fromEntries([g.icon, ...icons].map((i) => [i, i]));
  const refresh = () => {
    rows.replaceChildren();
    const pending = (r) => r.status === "buy" && !purchase(r, g, map.get(r.id));
    summary.replaceChildren(
      metricsView(mealMetrics(g), true),
      note(
        g.parts.length + " ainesta · " + g.servings * g.batches + " annosta",
      ),
    );
    for (const r of [...g.parts].sort(
      (a, b) => Number(pending(b)) - Number(pending(a)),
    )) {
      const p = map.get(r.id),
        value = purchase(r, g, p),
        amount = required(r, g);
      const change = () =>
        picker({
          row: r,
          term: r.term,
          defer: true,
          onPick: (newP, n, remember) => {
            corrections.set(r, { p: newP, remember, term: r.term });
            r.id = newP.sokId;
            r.confidence = "manual";
            r.confirmed = true;
            refresh();
          },
        });
      const box = div(
        "box stack tight",
        split(
          div("grow", r.section && el("small", "", r.section), bold(r.raw)),
          tool("close", "Poista aines", () => {
            g.parts.splice(g.parts.indexOf(r), 1);
            refresh();
          }),
        ),
      );
      if (r.usedUpper)
        box.append(
          note("Kappalevälistä valittiin suurempi määrä. Voit muuttaa sitä."),
        );
      if (r.optional)
        box.append(note("Valinnainen aines · voit ottaa sen mukaan"));
      if (r.status !== "omit") {
        if (r.confidence)
          box.append(
            el(
              "small",
              "badge confidence-" +
                (r.confirmed ? "strong" : p ? "review" : "missing"),
              {
                saved: "Vahva · muistettu valinta",
                choices: "Tarkista · useita vaihtoehtoja",
                exact: "Vahva · nimiosuma",
                possible: "Tarkista · mahdollinen osuma",
                none: "Ei varmaa osumaa · valitse luettelosta",
                manual: "Oma valinta",
              }[r.confidence] || "Tarkista",
            ),
          );
        box.append(
          tile(
            picture(p),
            p?.name || r.term,
            p ? packLabel(p) : "Ei osumaa · valitse tuote",
            change,
            icon("search"),
          ),
        );
        if (!r.explicit && r.choices?.length > 1)
          box.append(
            actions(
              ...r.choices.map((t) =>
                btn(
                  t,
                  () => {
                    r.term = t;
                    suggest(r, index, s.preferences, s.store);
                    refresh();
                  },
                  t === r.term ? "tint" : "",
                ),
              ),
            ),
          );
        if (r.conditional && !r.explicit)
          box.append(
            actions(
              btn("Keitetty · 7 dl", () => {
                r.amount = 7;
                r.unit = "dl";
                refresh();
              }),
              btn("Raaka · 1 l", () => {
                r.amount = 1;
                r.unit = "l";
                refresh();
              }),
            ),
          );
        if (r.explicit)
          box.append(
            split(
              note("Pakkauksia / erä"),
              step(r.count, (n) => {
                r.count = n;
                refresh();
              }),
            ),
          );
        else {
          const amountInput = input(r.amount || "", "Määrä", "number");
          amountInput.min = "0.001";
          amountInput.step = "any";
          const units = [
            ...new Set([
              r.unit,
              "kpl",
              "g",
              "kg",
              "ml",
              "dl",
              "l",
              "tl",
              "rkl",
              "pkt",
            ]),
          ];
          const u = select(
            Object.fromEntries(units.map((t) => [t, t])),
            r.unit,
            () => {},
          );
          const apply = () => {
            check(
              +amountInput.value > 0 && +amountInput.value <= 1e8,
              "Tarkista ainesmäärä.",
            );
            delete r.usedUpper;
            r.amount = +amountInput.value;
            r.unit = u.value;
            r.decision = false;
            r.confirmed = !!p;
            refresh();
          };
          box.append(
            line(
              field("Määrä / " + g.base + " ann.", amountInput),
              field("Yksikkö", u),
              btn(
                "Vahvista",
                apply,
                r.decision || (p && !r.confirmed) ? "tint" : "",
              ),
            ),
          );
          amountInput.oninput = () => {
            r.amount =
              +amountInput.value > 0 && +amountInput.value <= 1e8
                ? +amountInput.value
                : null;
            r.decision = true;
          };
          u.onchange = () => {
            r.unit = u.value;
            r.decision = true;
          };
          if (amount?.unit === "kpl" && !Number.isInteger(amount.amount))
            box.append(
              checkBox("Pyöristä kappaleet ylöspäin", r.round, (v) => {
                r.round = v;
                refresh();
              }),
            );
        }
        if (amount)
          box.append(
            note(
              "Tarve " +
                fmt(amount.amount) +
                " " +
                amount.unit +
                (value && r.status === "buy"
                  ? " · Osta " + value.count + " pakkausta"
                  : ""),
            ),
          );
        if (pending(r) && !p)
          box.append(
            actions(
              btn("Korjaa tekstiä", () => {
                const raw = prompt("Korjaa aines ja määrä", r.raw)?.trim();
                if (!raw) return;
                check(raw.length < 1000);
                const updated = ingredient(raw, r.section);
                prepareIngredient(updated, index, s);
                g.parts[g.parts.indexOf(r)] = updated;
                refresh();
              }),
              btn("Kopioi hakusana", () =>
                navigator.clipboard.writeText(r.term),
              ),
              link("S-kaupat", "https://www.s-kaupat.fi/"),
            ),
          );
        if (pending(r))
          box.append(
            warning(
              !p
                ? "Säilyy tekstinä, kunnes valitset tuotteen."
                : r.decision || !r.confirmed
                  ? "Tarkista tuote, vaihtoehto ja määrä."
                  : "Tarkista yksikkö. Voit valita oman pakkausmäärän.",
            ),
          );
      }
      box.append(
        actions(
          select(
            { buy: "Osta", home: "Löytyy jo kotona", omit: "Jätä pois" },
            r.status,
            (v) => {
              r.status = v;
              refresh();
            },
          ),
          p &&
            !r.explicit &&
            r.status === "buy" &&
            btn("Aseta paketit käsin", () => {
              r.explicit = true;
              r.count = value?.count || 1;
              r.confirmed = true;
              refresh();
            }),
          r.explicit &&
            r.unit &&
            btn("Palauta reseptimäärä", () => {
              r.explicit = false;
              refresh();
            }),
        ),
      );
      rows.append(box);
    }
  };
  body.append(
    line(
      field(
        "Kuvake",
        select(options, g.icon, (v) => (g.icon = v)),
      ),
      field("Nimi", name),
    ),
    field("Luokka", category),
  );
  body.append(
    el(
      "details",
      "",
      el("summary", "", "Kuva ja valmistusaika"),
      thumbnail.element,
      field("Valmistusaika (min)", minutes),
    ),
  );
  if (g.url)
    body.append(
      link("Avaa resepti · " + new URL(g.url).hostname, recipeURL(g.url)),
    );
  body.append(
    split(
      note("Annoksia / erä"),
      step(g.servings, (v) => {
        g.servings = v;
        refresh();
      }),
    ),
    summary,
    rows,
    actions(
      btn(
        "Lisää tuote",
        () =>
          picker({
            multi: true,
            onPick: (p, n) => {
              g.parts.push(productRow(p, n));
              refresh();
            },
          }),
        "",
        "plus",
      ),
      btn("Lisää aines", () => {
        const t = prompt("Aines ja määrä, esim. 2 dl maitoa");
        if (t?.trim()) {
          const r = ingredient(t.trim());
          prepareIngredient(r, index, s);
          g.parts.push(r);
          refresh();
        }
      }),
    ),
  );
  async function commit(draft, addNow = false) {
    locate();
    g.name = name.value.trim();
    g.category = category.value.trim();
    g.thumbnail = thumbnail.value();
    g.minutes = +minutes.value || undefined;
    check(
      !g.minutes ||
        (Number.isInteger(g.minutes) && g.minutes > 0 && g.minutes <= 10080),
      "Tarkista valmistusaika.",
    );
    check(g.name && g.parts.length, "Lisää nimi ja vähintään yksi aines.");
    const duplicate =
      idx < 0 && !copyConfirmed && duplicateMeal(g, s.templates);
    if (
      duplicate &&
      !(await ask(
        "Samankaltainen ryhmä on jo tallennettu · " +
          duplicate.name +
          ". Tallennetaanko myös tämä?",
      ))
    )
      return;
    g.draft = draft;
    for (const [row, { p, remember, term }] of corrections)
      if (
        g.parts.includes(row) &&
        row.id === p.sokId &&
        row.term === term &&
        row.status !== "omit"
      )
        await learnChoice(term, p, remember);
    if (mode === "copy") current().groups[idx] = g;
    else if (idx < 0) s.templates.push(g);
    else s.templates[idx] = g;
    close();
    if (addNow) return addCopy(g);
    return changed("Tallennettu");
  }
  foot.append(
    btn(
      mode === "copy" ? "Tallenna listalle" : "Tallenna ryhmä",
      () => commit(false),
      "primary",
    ),
  );
  if (mode !== "copy") {
    foot.append(
      btn("Tallenna ja lisää", () => commit(false, true)),
      btn("Luonnos", () => commit(true), "plain"),
    );
    if (idx >= 0)
      foot.append(
        btn(
          "Poista",
          async () => {
            if (await ask("Poistetaanko ryhmä?")) {
              locate();
              removeEntry(s.templates, idx, "Ryhmä poistettu");
              close();
              return changed();
            }
          },
          "danger",
        ),
      );
  }
  refresh();
  const snapshot = () =>
    JSON.stringify([
      g,
      name.value,
      category.value,
      minutes.value,
      thumbnail.value(),
    ]);
  const start = snapshot();
  resumable(d, () => snapshot() !== start || (mode === "new" && !!original));
}

async function importDictionary(file) {
  check(file.size <= 1024 * 1024, "Sanakirja on liian suuri.");
  const dict = readDictionary(JSON.parse(await file.text()), map);
  const { body, foot, close } = modal("Tuo sanakirja");
  const entries = Object.entries(dict.preferences);
  const { conflicts } = dictionaryChanges(s, dict);
  body.append(
    note(
      entries.length +
        " tuotevalintaa · " +
        Object.keys(dict.spellings).length +
        " kirjoitusasua · " +
        conflicts +
        " ristiriitaa",
    ),
  );
  if (dict.missing.length)
    body.append(
      note(
        "Puuttuu luettelosta · " +
          dict.missing.join(", ") +
          ". Tuo ensin tuoteluettelo ja sen jälkeen sanakirja uudelleen.",
      ),
    );
  if (!entries.length) return;
  body.append(
    el(
      "details",
      "",
      el("summary", "", "Tarkista valinnat"),
      ...entries.map(([key, id]) =>
        note(
          key.slice(2) +
            " → " +
            map.get(id).name +
            " " +
            map.get(id).pack +
            (dict.pieces[id] ? " · " + dict.pieces[id] + " kpl/pakkaus" : ""),
        ),
      ),
    ),
  );
  const apply = async (overwrite) => {
    const { changes } = dictionaryChanges(s, dict, overwrite);
    await db.put({ state: validate({ ...s, ...changes }) });
    Object.assign(s, changes);
    family.changed();
    close();
    render();
    flash("Sanakirja tallennettu");
  };
  foot.append(
    btn(
      conflicts ? "Säilytä nykyiset" : "Lisää valinnat",
      () => apply(false),
      "primary",
    ),
  );
  if (conflicts) foot.append(btn("Suosi tuotuja", () => apply(true)));
}
function settings() {
  const stores = [
    ...new Set(c.products.flatMap((p) => p.prices?.map((a) => a.store) || [])),
  ];
  const pickup = input(s.pickup || "", "Noutomyymälän nimi");
  pickup.maxLength = 120;
  const importFile = () =>
    choose(
      ".json,.zip,application/json,application/zip,application/x-zip-compressed",
      async (file) => {
        const original = c,
          rows = s.history;
        const result = await readCatalogueFile(file, original, s);
        if (!result) return;
        check(c === original && s.history === rows, "Avaa tiedosto uudelleen.");
        if (!result.replacement) return importPersonal(result);
        const updated = result.replacement;
        if (
          !(await ask(
            "Ota käyttöön " +
              updated.products.length +
              " tuotetta? Nykyinen luettelo tallennetaan palautusta varten.",
          ))
        )
          return;
        const quotes = archivePrices(s, c, updated);
        await storeCatalogue(db, {
          previousCatalogue: c,
          catalogue: updated,
          state: { ...s, quotes },
        });
        s.quotes = quotes;
        c = updated;
        family.changed(true);
        reindex();
        render();
        flash("Luettelo päivitetty");
      },
    );
  const undo = async () => {
    const old = await db.get("previousCatalogue");
    check(old, "Ei edellistä luetteloa.");
    if (await ask("Palautetaanko edellinen luettelo?")) {
      await db.put({ previousCatalogue: c, catalogue: old });
      c = old;
      family.changed(true);
      reindex();
      render();
    }
  };
  const buttons = actions(
    btn("Vie varmuuskopio", exportData, "primary"),
    btn("Palauta", () =>
      choose(".ostosweb,.ostoslista,.gz", async (file) =>
        restore(await readBackup(file)),
      ),
    ),
    btn("Turvakopio", async () => {
      const old = await db.get("previous");
      check(old, "Ei turvakopiota.");
      restore(old);
    }),
  );
  const store = stack(
    panel(
      title("Noutomyymälä"),
      field("Oletusnouto", pickup),
      btn("Tallenna noutomyymälä", () => {
        s.pickup = pickup.value.trim() || undefined;
        if (stores.includes(s.pickup)) s.store = s.pickup;
        reindex();
        return changed("Noutomyymälä päivitetty");
      }),
      note(
        "Valitse noutopaikka ja aika myös S-kaupoissa. Hintatiedot voivat olla toisesta myymälästä.",
      ),
    ),
    panel(
      title("Tuoteluettelo"),
      note(
        "Tuo JSON-tiedosto tai koko ZIP-paketti. Osat luetaan yksi kerrallaan tällä laitteella.",
      ),
      note("Kaupparyhmä · S-ryhmä"),
      bold(index.length + " valittavaa tuotetta"),
      field(
        "Hintatietojen myymälä",
        select(
          Object.fromEntries([
            ["", "Valitse myymälä"],
            ...stores.map((k) => [k, k]),
          ]),
          s.store,
          (v) => {
            s.store = v;
            reindex();
            return changed();
          },
        ),
      ),
      actions(
        btn("Tuo luettelo", importFile),
        btn("Huolla luetteloa", () => audit(() => c, s.store, manualProduct)),
        btn("Vie luettelo", async () =>
          saveBlob(new Blob([await exportCatalogue(c)]), "luettelo.json"),
        ),
        btn("Edellinen luettelo", undo),
        btn("Uusi tuote", () => manualProduct()),
        btn("Tuo tuotesivu", () => fromPage()),
      ),
    ),
  );
  const backups = panel(
    title("Varmuuskopiot"),
    note(
      "Selainvarmuuskopio sisältää kaikki omat listat, kuvat, ryhmät ja valinnat. Vie tuoteluettelo erikseen. Säilytä tiedostot yksityisesti.",
    ),
    buttons,
  );
  const purchases = panel(
    title("Ostohistoria"),
    btn("Vakio-ostokset", () => daily().editRegular()),
    note(
      stats.matched +
        " / " +
        stats.rows.length +
        " tuotetta yhdistetty luetteloon",
    ),
    btn("Oma tuoteluettelo", resolveHistory, "primary"),
    stats.rows.length > stats.matched &&
      btn("Yhdistä yleisimmät", () =>
        guide(stats.rows.filter((e) => !e.product)),
      ),
    note(
      "Oman luettelon tiedosto sisältää tuotteet ja ostokerrat. Tiedosto sisältää myös saatavilla olevat ostopäivät ja hinnat. Säilytä se yksityisesti.",
    ),
    btn("Vie oma luettelo", async () =>
      saveBlob(
        new Blob([await exportPersonal(c, s.history, s.pickup)], {
          type: "application/json",
        }),
        "Oma-luettelo-" + when() + ".json",
      ),
    ),
    note(
      "Valitse S-ryhmän ZIP tai ostosten CSV. Tiedot luetaan tässä selaimessa. Vain valitut tuotteet tallennetaan.",
    ),
    actions(
      btn("Tuo ZIP tai CSV", () =>
        choose(".zip,.csv,.tsv", async (f) => {
          if (/\.zip$/i.test(f.name)) {
            const options = await zipSources(f);
            const { body, close } = modal("Valitse ostoraportti");
            body.append(
              note("Valitse yksi lähde. Raporteissa voi olla samoja ostoksia."),
            );
            for (const source of options)
              body.append(
                btn(source.title, async () => {
                  const rows = await source.read();
                  close();
                  history(rows, true);
                }),
              );
          } else {
            check(f.size <= 32000000);
            history(purchaseHistory(await f.text()), true);
          }
        }),
      ),
      btn("Avaa historia (" + s.history.length + ")", () =>
        history(s.history, false),
      ),
    ),
  );
  const appearance = panel(
    title("Näyttö"),
    field(
      "Käyttöliittymä",
      select(
        { advanced: "Monipuolinen", simple: "Yksinkertainen" },
        s.uiMode || "simple",
        (v) => {
          s.uiMode = v;
          return changed();
        },
      ),
    ),
    note(
      "Yksinkertainen näkymä piilottaa pikavalinnat ja osan lisätiedoista. Näkymä ja värit valitaan laitekohtaisesti.",
    ),
    field(
      "Tekstin koko",
      select(
        { normal: "Tavallinen", large: "Suuri", xl: "Erittäin suuri" },
        s.textSize || "normal",
        (v) => {
          s.textSize = v;
          return changed();
        },
      ),
    ),
    field(
      "Ulkoasu",
      select(
        {
          auto: "Järjestelmän mukaan",
          light: "Vaalea",
          white: "Valkoinen · musta teksti",
          dark: "Tumma",
        },
        s.theme || "auto",
        (v) => {
          s.theme = v;
          return changed();
        },
      ),
    ),
  );
  const advanced = panel(
    title("Laite ja selain"),
    note(
      "Tiedot tallentuvat tähän selaimeen. Sivustotietojen tyhjennys poistaa paikalliset tiedot.",
    ),
    btn("Testaa selain", diagnostics),
    btn("Pyydä pysyvää tallennusta", async () =>
      flash(
        (await navigator.storage.persist())
          ? "Pysyvä tallennus sallittu"
          : "Selain ei myöntänyt lupaa.",
      ),
    ),
  );
  const diet = panel(
    title("Ruokarajoitteet"),
    note(
      "Haussa ja automaattisissa valinnoissa näytetään vain tuotteet, joilla on kaikki valitut merkinnät. Tarkista aina pakkaus.",
    ),
    ...Object.entries({
      G: "Gluteeniton",
      L: "Laktoositon",
      M: "Maidoton",
      V: "Vegaaninen",
    }).map(([k, t]) =>
      checkBox(t, s.diet?.includes(k), async (v) => {
        s.diet = v
          ? [...(s.diet || []), k]
          : (s.diet || []).filter((a) => a !== k);
        reindex();
        await changed();
      }),
    ),
  );
  const prefs = panel(
    title("Muistetut valinnat"),
    btn("Tuo sanakirja", () =>
      choose(".json,application/json", importDictionary),
    ),
    ...Object.entries(s.pieces || {}).map(([id, n]) =>
      split(
        note((map.get(id)?.name || id) + " · " + n + " kpl/pakkaus"),
        btn("Unohda pakkauskoko", () => {
          delete s.pieces[id];
          return changed();
        }),
      ),
    ),
    checkBox(
      "Ehdota toistuvien valintojen muistamista",
      s.learnEnabled !== false,
      (v) => {
        s.learnEnabled = v;
        if (!v) delete s.learning;
        return changed();
      },
    ),
    note(
      "Kahden saman valinnan jälkeen sovellus kysyy, tallennetaanko suosikkituote. Valinnat pysyvät tällä laitteella ja selaimen varmuuskopiossa.",
    ),
    Object.keys(s.learning || {}).length > 0 &&
      btn("Tyhjennä oppimishistoria", () => {
        delete s.learning;
        return changed(
          "Ehdotushistoria poistettu. Muistetut valinnat säilyvät.",
        );
      }),
    ...["preferences", "spellings"].map((k) =>
      el(
        "details",
        "",
        el(
          "summary",
          "",
          (k === "preferences" ? "Tuotteet" : "Kirjoitusasut") +
            " · " +
            Object.keys(s[k]).length,
        ),
        ...Object.entries(s[k]).map(([a, b]) =>
          split(
            note(a + " → " + (map.get(b)?.name || b)),
            btn("Unohda", () => {
              if (k === "preferences" && a.startsWith("s:")) {
                const alias = "fi:" + tokens(a.slice(2)).join(" ");
                if (s[k][alias] === b) delete s[k][alias];
              }
              delete s[k][a];
              return changed();
            }),
          ),
        ),
      ),
    ),
  );
  const scan = panel(
    title("Käsialantunnistus"),
    btn("Omat käsialanäytteet", samplesView),
    note(
      "Kuva käsitellään paikallisesti. Lataa mallit ennen käyttöä ilman verkkoa.",
    ),
    btn("Valmistele tunnistus", installOcr),
  );
  const menu = div("settings-menu panel");
  const status = onboarding.status();
  const ocr = note("Tarkistetaan käsialantunnistusta…");
  const updateCache = () => {
    ocr.textContent = status.textContent.includes("Käsiala: valmis")
      ? "✓ Tunnistus valmis"
      : status.textContent.includes("Tarkistetaan paikalliset")
        ? "Tarkistetaan käsialantunnistusta…"
        : "Valmistele tunnistus";
  };
  status.addEventListener("readiness", updateCache);
  updateCache();
  const last = onboarding.exportedAt();
  const top = div(
    "setup-card stack tight",
    split(title("Asetukset"), bold("34.0")),
    bold(s.pickup || "Valitse noutomyymälä"),
    note(
      index.length +
        " tuotetta · " +
        Object.keys(s.preferences).length +
        " valintaa",
    ),
    ocr,
    last && Date.now() - last >= 14 * 86400000
      ? warning("Varmuuskopio on yli 14 päivää vanha.")
      : note(
          last
            ? "Viimeisin vienti " + new Date(last).toLocaleDateString("fi")
            : "Varmuuskopiota ei ole vielä viety",
        ),
  );
  for (const [id, name, symbol, content] of [
    ["store", "Kauppa ja tuoteluettelo", "cart", store],
    [
      "prefs",
      "Suosikit ja tuotevalinnat",
      "star",
      stack(prefs, purchases, btn("Kotivarasto", pantry)),
    ],
    [
      "scan",
      "Käsiala ja sanakirja",
      "camera",
      stack(
        scan,
        btn("Tuo sanakirja", () =>
          choose(".json,application/json", importDictionary),
        ),
        btn("Muistetut kirjoitusasut", () => goSettings("prefs")),
      ),
    ],
    ["diet", "Ruokarajoitteet", "list", diet],
    [
      "sharing",
      "Jakaminen",
      "share",
      panel(
        btn(
          "Perhe ja synkronointi",
          () => familyDialog(family),
          "tint full",
          "cloud",
        ),
        el(
          "small",
          "family-state",
          family.config ? family.status : "Yhdistä puhelimet ja tietokone",
        ),
        note("Jaa nykyinen lista tai lähetä kopio."),
        btn("Jaa lista", () => shareDialog()),
      ),
    ],
    ["backup", "Varmuuskopiot", "calendar", backups],
    ["appearance", "Ulkoasu", "groups", appearance],
    [
      "about",
      "Tietoja sovelluksesta",
      "help",
      stack(
        status,
        btn("Mitä uutta?", () => showHelp("", true)),
      ),
    ],
    ["advanced", "Lisäasetukset", "settings", advanced],
  ]) {
    const section = el(
      "details",
      "setting",
      el("summary", "line", icon(symbol), bold(name), icon("next")),
      content,
    );
    section.name = "settings";
    section.open = id === openSetting;
    section.ontoggle = () => {
      if (section.open) {
        openSetting = id;
        section.scrollIntoView({ block: "start" });
      } else if (openSetting === id) openSetting = "";
    };
    menu.append(section);
  }
  menu.append(
    btn(
      "Ohjeet ja usein kysytyt kysymykset",
      () => showHelp(),
      "plain full",
      "help",
    ),
  );
  return div("settings-page stack", top, menu);
}
function manualProduct(seed = {}, existing, refresh) {
  editProduct(seed, existing, c, s.store, async (updated, p) => {
    const quotes = archivePrices(s, c, updated);
    await db.put({
      previousCatalogue: c,
      catalogue: updated,
      state: { ...s, quotes },
    });
    s.quotes = quotes;
    c = updated;
    family.changed(true);
    if (!s.store && p.prices?.length === 1) s.store = p.prices[0].store;
    reindex();
    await changed("Tuote tallennettu");
    await refresh?.(p);
  });
}
function restore(incoming) {
  const { body, foot, close } = modal("Palauta varmuuskopio");
  const names = new Set(s.templates.map((g) => lower(g.name)));
  const hits = [
    ...incoming.templates
      .filter((g) => names.has(lower(g.name)))
      .map((g) => g.name),
    ...["preferences", "spellings"].flatMap((k) =>
      Object.keys(incoming[k]).filter(
        (t) => s[k][t] && s[k][t] !== incoming[k][t],
      ),
    ),
  ];
  body.append(
    note(
      incoming.templates.length +
        " ryhmää · " +
        (incoming.withoutLists ? 0 : incoming.lists.length) +
        " listaa · " +
        (incoming.archives?.length || 0) +
        " arkistossa",
    ),
    note("Ristiriitoja " + hits.length + " · " + hits.slice(0, 20).join(", ")),
    note(
      "Nykyinen sisältö varmistetaan ennen palautusta. Yhdistäminen lisää listat kopioina.",
    ),
  );
  for (const [mode, label] of Object.entries({
    local: "Säilytä nykyiset",
    incoming: "Suosi tuotuja",
    replace: "Korvaa kaikki",
  }))
    foot.append(
      btn(
        label,
        async () => {
          if (
            mode === "replace" &&
            !(await ask("Korvataanko nykyiset tiedot?"))
          )
            return;
          const state = merge(s, incoming, mode);
          if (rooms.length) {
            check(!syncing, "Odota synkronoinnin päättymistä.");
            check(
              !rooms.some((r) => r.owner),
              "Lopeta tai irrota jako ennen palautusta.",
            );
            if (
              !(await ask(
                "Palautus irrottaa tämän laitteen yhteisestä listasta. Jatketaanko?",
              ))
            )
              return;
          }
          if (family.config) {
            if (
              !(await ask(
                "Palautus muuttaa myös perheen jaettuja tietoja. Jatketaanko?",
              ))
            )
              return;
            identify(state);
          }
          await db.put({
            previous: s,
            state,
            connection: null,
            connections: [],
          });
          rooms = [];
          undoEdit = null;
          undoRemoval = null;
          s = state;
          family.changed();
          reindex();
          close();
          render();
          flash("Varmuuskopio palautettu");
        },
        mode === "replace" ? "danger" : "",
      ),
    );
}
function importPersonal({ next, history, conflicts, added, pickup, count }) {
  const { body, foot, close } = modal("Tuo oma luettelo");
  const original = c,
    oldRows = s.history;
  let include = true,
    usePickup = !!pickup && !s.pickup;
  body.append(
    title(added + " uutta tuotetta"),
    count > 1 &&
      note("Kaikki " + count + " osaa tarkistettu. Yhdistä ne kerralla."),
    note(
      "Nykyiset tuotteet ja omat valinnat säilyvät. Täydennämme puuttuvat tuotetiedot, jos tunnus ja viivakoodi täsmäävät.",
    ),
    note(
      history.added +
        " uutta ostohistorian riviä · " +
        history.updated +
        " päivitystä",
    ),
    pickup &&
      checkBox(
        "Aseta noutomyymäläksi " + pickup,
        usePickup,
        (v) => (usePickup = v),
      ),
    checkBox("Tuo myös ostohistoria ja ostokerrat", true, (v) => (include = v)),
    note(
      "Ostohistoria voi sisältää ostopäivät ja hinnat. Tiedot tallennetaan tähän selaimeen.",
    ),
  );
  if (conflicts)
    body.append(
      warning(conflicts + " tuotetta ohitetaan tunnusristiriidan takia."),
    );
  const apply = btn(
    "Yhdistä luetteloon",
    async () => {
      check(
        c === original && oldRows === s.history,
        "Avaa tiedosto uudelleen.",
      );
      apply.disabled = true;
      try {
        const rows = include ? history.rows : s.history;
        const stores = new Set();
        for (const p of next.products)
          for (const a of p.prices || []) stores.add(a.store);
        const state = validate({
          ...s,
          history: rows,
          quotes: archivePrices(s, c, next),
          pickup: usePickup ? pickup : s.pickup,
          store:
            usePickup && stores.has(pickup)
              ? pickup
              : s.store ||
                (stores.size === 1 ? stores.values().next().value : ""),
        });
        await storeCatalogue(db, {
          previousCatalogue: c,
          previous: s,
          catalogue: next,
          state,
        });
        c = next;
        family.changed(true);
        s.history = rows;
        s.quotes = state.quotes;
        s.store = state.store;
        s.pickup = state.pickup;
        reindex();
        close();
        render();
        flash("Oma luettelo päivitetty");
      } finally {
        apply.disabled = false;
      }
    },
    "primary",
  );
  foot.append(apply);
}
function history(rows, preview) {
  const { body, foot, close } = modal("Ostohistoria"),
    selected = new Set();
  let offset = 0,
    filtered = rows;
  const q = input("", "Hae ostohistoriasta", "search"),
    results = stack(),
    count = note("");
  const updateCount = () =>
    (count.textContent =
      filtered.length + " tuotetta · " + selected.size + " valittu");
  q.oninput = () => {
    offset = 0;
    filtered = rows.filter((r) =>
      lower(r.name + " " + (r.ean || "")).includes(lower(q.value)),
    );
    results.replaceChildren();
    foot.prepend(more);
    show();
  };
  body.append(
    q,
    count,
    note(
      "Ostokerrat eivät muuta lisättävää määrää. Myös saatavilla olevat ostopäivät ja hinnat tallennetaan. Tarkista painotuotteet erikseen.",
    ),
    results,
  );
  const more = btn("Näytä lisää", show);
  function show() {
    updateCount();
    for (const r of filtered.slice(offset, offset + 60)) {
      const last = r.events?.findLast((e) => e.orderId);
      const label =
        r.name +
        (r.frequency ? " · " + r.frequency + " ostoa" : "") +
        (r.weight ? " · painotuote" : "") +
        (last
          ? " · S-kaupat " +
            new Date(last.date + "T12:00:00").toLocaleDateString("fi-FI") +
            " · " +
            last.quantity +
            " kpl"
          : "");
      if (preview)
        results.append(
          checkBox(label, selected.has(r), (v) => {
            v ? selected.add(r) : selected.delete(r);
            updateCount();
          }),
        );
      else
        results.append(
          tile(icon("cart"), label, "Valitse tuote", () =>
            picker({
              term: r.name,
              row: r,
              onPick: (p) => add(productRow(p, r.count)),
            }),
          ),
        );
    }
    offset += 60;
    if (offset >= filtered.length) more.remove();
  }
  foot.append(more);
  if (preview)
    foot.append(
      btn("Valitse kaikki hakutulokset", () => {
        for (const r of filtered) selected.add(r);
        q.oninput();
      }),
      btn("Tyhjennä valinnat", () => {
        selected.clear();
        q.oninput();
      }),
      btn(
        "Tallenna valitut",
        () => {
          const report = updateHistory(s.history, selected);
          s.history = report.rows;
          reindex();
          close();
          return changed(
            report.added + " uutta · " + report.updated + " päivitetty",
          );
        },
        "primary",
      ),
    );
  show();
}
camera.onclick = () =>
  cameraView(
    (jobs) =>
      recognize(
        jobs,
        s,
        index,
        map,
        (rows) => {
          current().items.push(...rows);
          tab = 0;
          return changed();
        },
        picker,
      ),
    installOcr,
  );
async function assignHistory(row, p, refresh) {
  const key = historyKey(row);
  s.links = { ...s.links };
  if (p)
    Object.defineProperty(s.links, key, {
      value: p.sokId,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  else delete s.links[key];
  reindex();
  await changed();
  refresh?.();
}
function guide(entries, refresh) {
  const { body, foot, close } = modal("Yhdistä ostos");
  let i = 0;
  function next() {
    refresh?.();
    if (++i >= entries.length) {
      close();
      flash("Tuotteet käyty läpi");
      return;
    }
    show();
  }
  function show() {
    const { row, conflict } = entries[i];
    const url = productLink(row);
    const assign = (p) => assignHistory(row, p, next);

    body.replaceChildren(
      note(
        i +
          1 +
          " / " +
          entries.length +
          " · " +
          (row.frequency || 1) +
          " ostoa",
      ),
      bold(row.name),
      note([row.ean, row.weight && "Painotuote"].filter(Boolean).join(" · ")),
      note(
        conflict
          ? "Samalla viivakoodilla on useita tuotteita. Valitse oikea tuote."
          : "Valitse vastaava tuote luettelosta tai tuo tallennettu tuotesivu. Valinta muistetaan tällä laitteella.",
      ),
      btn(
        "Valitse vastaava tuote",
        () => picker({ row, term: row.name, linking: true, onPick: assign }),
        "primary",
      ),
      note(
        "S-kaupat avautuu uuteen välilehteen. Tallenna tuotesivu HTML-tiedostona ja tuo se tänne.",
      ),
      link(
        url ? "Avaa tuotesivu" : "Hae S-kaupoista",
        url ||
          "https://www.s-kaupat.fi/hakutulokset?query=" +
            encodeURIComponent(row.ean || row.name),
      ),
      btn("Tuo tuotesivu", () => fromPage(row, assign)),
    );
    foot.replaceChildren(btn("Ohita", next));
  }
  if (entries.length) show();
  else close();
}
function resolveHistory() {
  const { body, foot } = modal("Oma tuoteluettelo");
  const q = input("", "Hae nimellä tai viivakoodilla", "search"),
    rows = stack(),
    summary = note("");
  let unresolved = false,
    grouped = false,
    limit = 40;
  function card({ row, product, manual, conflict }) {
    const item = el(
      "details",
      "box history-card",
      el(
        "summary",
        "",
        bold(row.name),
        note(
          [
            (row.frequency || 1) + " ostoa",
            product
              ? manual
                ? "Oma valinta"
                : "Yhdistetty"
              : conflict
                ? "Useita osumia"
                : "Yhdistämättä",
          ].join(" · "),
        ),
      ),
    );
    item.ontoggle = () => {
      if (!item.open || item.children.length > 1) return;
      item.append(
        note(
          [row.ean, product?.name, row.weight && "Painotuote"]
            .filter(Boolean)
            .join(" · "),
        ),
        actions(
          product &&
            map.has(product.sokId) &&
            btn("Lisää listalle", () => add(productRow(product)), "primary"),
          btn(product ? "Vaihda vastaava tuote" : "Yhdistä", () =>
            guide([{ row, conflict }], refresh),
          ),
          manual && btn("Unohda", () => assignHistory(row, null, refresh)),
        ),
      );
    };
    return item;
  }
  function refresh() {
    const all = historyMatches(stats, q.value, unresolved),
      entries = grouped ? groupedHistory(all) : all;
    const pending = all.filter((e) => !e.product);
    summary.textContent =
      stats.matched +
      " / " +
      stats.rows.length +
      " yhdistetty · " +
      entries.length +
      (grouped ? " tuoteryhmää" : " hakutulosta");
    rows.replaceChildren();
    foot.replaceChildren();
    if (pending.length)
      foot.append(
        btn("Yhdistä yleisimmät", () => guide(pending, refresh), "primary"),
      );
    if (!entries.length)
      rows.append(
        note(
          stats.rows.length
            ? "Ei osumia."
            : "Tuo ensin ostohistoria ZIP- tai CSV-tiedostosta.",
        ),
      );
    for (const entry of entries.slice(0, limit)) {
      if (!grouped) {
        rows.append(card(entry));
        continue;
      }
      const group = el(
        "details",
        "box history-card",
        el(
          "summary",
          "",
          bold(entry.name),
          note(
            entry.entries.length + " tuotetta · " + entry.frequency + " ostoa",
          ),
        ),
      );
      group.ontoggle = () => {
        if (group.open && group.children.length === 1)
          group.append(stack(...entry.entries.map(card)));
      };
      rows.append(group);
    }
    if (entries.length > limit)
      rows.append(
        btn("Näytä lisää", () => {
          limit += 40;
          refresh();
        }),
      );
  }
  q.oninput = () => {
    limit = 40;
    refresh();
  };
  body.append(
    summary,
    q,
    actions(
      checkBox("Vain yhdistämättömät", false, (v) => {
        unresolved = v;
        q.oninput();
      }),
      checkBox("Ryhmittele tuotteet", false, (v) => {
        grouped = v;
        q.oninput();
      }),
    ),
    note("Useimmin ostetut ensin. Ryhmittely ei yhdistä viivakoodeja."),
    rows,
  );
  refresh();
}
function fromPage(row, refresh) {
  choose(".html,.htm", async (file) => {
    check(file.size <= 8000000);
    const p = savedProduct(await file.text(), row?.ean);
    const existing = c.products.find((a) => a.sokId === p.sokId);
    check(
      !existing?.ean || existing.ean === p.ean,
      "Tuotetunnus ja viivakoodi ovat ristiriidassa.",
    );
    manualProduct({ ...existing, ...p }, existing, refresh);
  });
}

function packOptions() {
  const list = current(),
    { body, foot, close } = modal("Optimoi pakkaukset");
  const plans = [];
  let strategy = s.strategy || "waste";
  function apply(entries) {
    check(
      current() === list,
      "Ostoslista on vaihtunut. Avaa optimointi uudelleen.",
    );
    applyPlans(list, entries, map);
    s.strategy = strategy;
    close();
    return changed("Pakkaukset päivitetty");
  }
  body.append(
    note(
      "Saman tuotteen tarve lasketaan yhteen eri aterioista. Samannimisen tuotteen muut pakkauskoot ovat mukana. Tarkista vaihtoehdot ennen hyväksymistä. Ostokset siirtyvät erillisille riveille tällä listalla.",
    ),
  );
  body.append(
    field(
      "Valintaperuste",
      select(strategies, strategy, (v) => {
        strategy = v;
        for (const entry of plans) entry.show();
      }),
    ),
    note(
      (s.store ? "Hintalähde · " + s.store + ". " : "") +
        "Hintavertailu ohittaa puuttuvat hinnat.",
    ),
  );
  const cards = stack(),
    families = new Map();
  for (const [id, p] of map) {
    const key = sizeFamily(p);
    if (!families.has(key)) families.set(key, []);
    families.get(key).push([id, p]);
  }
  const normal = pools(list, map),
    combined = pools(list, map, true);
  if (combined.some((pool) => pool.families.size > 1)) {
    body.append(
      checkBox("Salli eri merkit saman ainesnimen kohdalla", false, (v) =>
        draw(v ? combined : normal),
      ),
      note(
        "Valinnan vaihto aloittaa pakkausvertailun alusta. Tarkista tuotteiden vastaavuus.",
      ),
    );
  }
  body.append(cards);
  function draw(groups) {
    cards.replaceChildren();
    foot.replaceChildren();
    plans.length = 0;
    for (const pool of groups) {
      const original = map.get(pool.id);
      const items = new Map(
        [...pool.families].flatMap((key) => families.get(key)),
      );
      let plan;
      plans.push({
        pool,
        show,
        get plan() {
          return plan;
        },
      });
      const options = stack(),
        result = stack();
      const alternatives = rank(index, pool.term, {
        store: s.store,
        recipe: true,
        row: pool.rows[0],
      }).filter((p) => net(p)?.unit === pool.unit);
      function show() {
        options.replaceChildren();
        for (const [id, p] of items)
          options.append(
            split(
              note(p.name + " · " + packLabel(p)),
              tool("close", "Poista vaihtoehto", () => {
                items.delete(id);
                show();
              }),
            ),
          );
        const more = alternatives
          .filter((p) => !items.has(p.sokId))
          .slice(0, 5);
        if (more.length)
          options.append(
            el(
              "details",
              "",
              el("summary", "", "Ehdotetut vaihtoehdot"),
              ...more.map((p) =>
                btn("+ " + p.name + " · " + packLabel(p), () => {
                  items.set(p.sokId, p);
                  show();
                }),
              ),
            ),
          );
        result.replaceChildren();
        plan = optimize(pool, [...items.values()], strategy, s.store, [
          ...Object.values(s.preferences),
          ...(s.favorites || []),
        ]);
        if (!plan) {
          result.append(
            note(
              "Ei sopivia pakkauksia. Hintavertailu vaatii myymälän ja hinnan.",
            ),
          );
          return;
        }
        const selected = plan.packs.map(
          (x) =>
            x.count + " × " + items.get(x.id).name + " " + items.get(x.id).pack,
        );
        result.append(
          bold(selected.join(" + ")),
          note(
            "Yli jää " +
              fmt(plan.extra) +
              " " +
              pool.unit +
              (Number.isFinite(plan.cents)
                ? " · " + fmt(plan.cents / 100) + " €"
                : " · hinta puuttuu"),
          ),
          btn("Käytä valintaa", () => apply([{ pool, plan }]), "primary"),
        );
      }
      cards.append(
        div(
          "box stack",
          title(pool.families.size > 1 ? pool.term : original.name),
          note([...pool.sources].join(" · ")),
          bold("Tarve " + fmt(pool.amount) + " " + pool.unit),
          options,
          btn("Lisää pakkausvaihtoehto", () =>
            picker({
              row: pool.rows[0],
              term: pool.term,
              onPick: (p) => {
                check(net(p)?.unit === pool.unit, "Valitse sama mittayksikkö.");
                items.set(p.sokId, p);
                show();
              },
            }),
          ),

          result,
        ),
      );
      show();
    }
    if (plans.length > 1)
      foot.append(
        btn(
          "Käytä kaikkia valintoja",
          async () => {
            check(
              plans.every((e) => e.plan),
              "Valitse pakkaukset jokaiselle tuotteelle.",
            );
            if (
              await ask(
                "Siirretäänkö kaikki ehdotetut pakkaukset erillisiksi ostosriveiksi?",
              )
            )
              return apply(plans);
          },
          "primary",
        ),
      );
  }
  draw(normal);
}

function mealPicture(g) {
  if (!g.thumbnail) return g.icon;
  const img = el("img");
  img.src = g.thumbnail;
  img.alt = "";
  return img;
}
function mealMetrics(g) {
  return summary({ groups: [g], items: [] }, map, s.store);
}
function metricsView(m, perServing) {
  const divBy = perServing ? Math.max(1, m.servings) : 1;
  const bits = [];
  if (m.known)
    bits.push(fmt(Math.round((10 * m.protein) / divBy) / 10) + " g proteiinia");
  if (m.energy) bits.push(fmt(Math.round(m.kcal / divBy)) + " kcal");
  const euros = (c) => fmt(Math.round(c) / 100) + " €";
  return div(
    "metrics",
    !!(m.known || m.energy) &&
      bold(bits.join(" · ") + (perServing ? " / annos" : "")),
    note(
      [
        (m.known || m.energy) && (m.known < m.foods || m.energy < m.foods)
          ? "Osittaiset tiedot"
          : "",
        m.known || m.energy
          ? "Proteiini " +
            m.known +
            "/" +
            m.foods +
            " · energia " +
            m.energy +
            "/" +
            m.foods
          : "",
        m.pending ? m.pending + " tarkistettavaa" : "",
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    note(
      m.cents
        ? (s.store && s.store !== s.pickup ? s.store + " · " : "") +
            (m.complete ? "Arvio " : "Tunnetut hinnat ") +
            euros(m.cents) +
            (perServing && m.complete
              ? " · " + euros(m.cents / divBy) + " / annos"
              : "")
        : "",
    ),
  );
}
function weekView() {
  const days = monday(new Date(), weekOffset),
    week = s.week || {};
  const stamp = (d) =>
    new Date(d + "T12:00:00").toLocaleDateString("fi-FI", {
      day: "numeric",
      month: "numeric",
    });
  const label = stamp(days[0]) + " – " + stamp(days[6]);
  const move = (n) => {
    weekOffset += n;
    render();
  };
  const list = planList(week, days, s.pantry, "Viikko " + label),
    metrics = summary(list, map, s.store);
  const root = stack(
    heading("Ruokasuunnitelma", "Viikko"),
    split(
      btn("Edellinen", () => move(-1)),
      bold(label),
      btn("Seuraava", () => move(1)),
    ),
  );
  const daysView = div("stack tight week-days");
  for (const [i, day] of days.entries()) {
    const box = div(
      "box stack tight",
      split(
        title(
          [
            "Maanantai",
            "Tiistai",
            "Keskiviikko",
            "Torstai",
            "Perjantai",
            "Lauantai",
            "Sunnuntai",
          ][i] +
            " " +
            stamp(day),
        ),
        btn("Ateria", () => schedule(day), "tint", "plus"),
      ),
    );
    for (const [j, g] of (week[day] || []).entries())
      box.append(
        split(
          tile(
            mealPicture(g),
            g.name,
            (g.slot === "lunch" ? "Lounas" : "Päivällinen") +
              " · " +
              g.servings +
              " annosta",
            () => schedule(day, j),
          ),
          tool("close", "Poista ateria", () => {
            removeEntry(week[day], j, "Ateria poistettu");
            return changed();
          }),
        ),
      );
    if (s.uiMode === "advanced" && week[day]?.length)
      box.append(nutritionView(s, week[day], map));
    daysView.append(box);
  }
  const create = btn(
    "Luo viikon ostoslista",
    async () => {
      check(list.groups.length, "Valitse ensin ateria.");
      const { body, foot, close } = modal("Viikon ostokset");
      const { lines, pending } = totals(list, map);
      body.append(
        note(
          "Pakkaukset on yhdistetty. Kotona olevat ainekset on jätetty pois.",
        ),
        ...lines.map((l) => split(bold(l.name), note(l.count + " kpl"))),
        pending.length
          ? warning(
              pending.length +
                " tarkistettavaa · " +
                pending.map((r) => r.term).join(", "),
            )
          : null,
        metricsView(metrics, false),
      );
      foot.append(
        btn(
          "Luo uusi lista",
          async () => {
            s.lists.unshift(list);
            s.current = 0;
            tab = 0;
            close();
            await changed("Viikko lisätty omaksi listaksi");
          },
          "primary",
        ),
      );
    },
    "primary full",
    "cart",
  );
  create.disabled = !list.groups.length;
  const nutritionDetails = [
    metricsView(metrics, false),
    btn("Päivätavoitteet", () => targets(s, changed)),
    list.groups.length > 0 && nutritionView(s, list.groups, map, false),
    metrics.complete &&
      metrics.servings > 0 &&
      note(
        "Pakkausten hinta / annos " + money(metrics.cents / metrics.servings),
      ),
    note(
      "Hinta-arvio yhdistää pakkaukset. Tarkista kotona olevien tuotteiden riittävyys.",
    ),
  ];
  const weeklyDetails =
    s.uiMode !== "advanced"
      ? [
          el(
            "details",
            "",
            el("summary", "", "Hinnat ja ravintotiedot"),
            stack(...nutritionDetails),
          ),
        ]
      : nutritionDetails;
  root.append(
    div(
      "layout",
      daysView,
      stack(
        div(
          "panel stack soft",
          title(
            list.groups.length + " ateriaa · " + metrics.servings + " annosta",
          ),
          ...weeklyDetails,
          create,
        ),
        btn("Kopioi aiempi viikko", () => {
          const { body, close } = modal("Kopioi aiempi viikko");
          const earlier = [
            ...new Set(
              Object.keys(week)
                .filter((d) => d < days[0] && week[d]?.length)
                .map((d) => monday(new Date(d + "T12:00:00"), 0)[0]),
            ),
          ]
            .sort()
            .reverse();
          if (!earlier.length)
            body.append(note("Aiemmilla viikoilla ei ole aterioita."));
          for (const first of earlier) {
            const from = monday(new Date(first + "T12:00:00"), 0);
            body.append(
              btn(
                stamp(first) + " – " + stamp(from[6]) + " " + first.slice(0, 4),
                async () => {
                  if (
                    days.some((d) => week[d]?.length) &&
                    !(await ask("Korvataanko tämän viikon ateriat?"))
                  )
                    return;
                  const previous = clone(week);
                  if (!copyWeek(week, from, days)) return;
                  s.week = week;
                  undoEdit = {
                    tab,
                    label: "Viikko kopioitu",
                    restore() {
                      s.week = previous;
                    },
                  };
                  close();
                  return changed();
                },
              ),
            );
          }
        }),
        btn("Kotivarasto", pantry),
      ),
    ),
  );
  return root;
}
function schedule(day, idx) {
  const old = s.week?.[day]?.[idx];
  const { body, close } = modal("Valitse ateria");
  const ready = s.templates.filter((g) => !g.draft);
  if (old) ready.unshift(old);
  if (!ready.length) {
    body.append(
      note("Tallenna ensin ateria Ateriat-välilehdellä."),
      btn("Ateriat", () => {
        close();
        tab = 1;
        render();
      }),
    );
    return;
  }
  const slot = select(
    { lunch: "Lounas", dinner: "Päivällinen" },
    old?.slot || "dinner",
    () => {},
  );
  body.append(field("Ruokailu", slot));
  if (old) {
    const date = input(day, "Päivä", "date");
    function transfer(copy) {
      check(
        date.value && /^\d{4}-\d{2}-\d{2}$/.test(date.value),
        "Valitse päivä.",
      );
      const previous = clone(s.week);
      transferMeal(s.week, day, idx, date.value, copy);
      const target = s.week[date.value];
      (copy || day !== date.value ? target.at(-1) : target[idx]).slot =
        slot.value;
      undoEdit = {
        tab,
        label: copy ? "Ateria kopioitu" : "Ateria siirretty",
        restore() {
          s.week = previous;
        },
      };
      close();
      return changed();
    }
    body.append(
      field("Kohdepäivä", date),
      actions(
        btn("Siirrä", () => transfer(false)),
        btn("Kopioi", () => transfer(true)),
      ),
      note("Voit myös päivittää alkuperäisen päivän aterian alta."),
    );
  }
  for (const g of ready) {
    let servings = g.servings;
    body.append(
      div(
        "box stack tight",
        bold(g.name),
        split(
          note("Annosta"),
          step(servings, (n) => (servings = n), "Annosta"),
        ),
        note("Käsin asetetut pakkaukset pyöristetään ylöspäin."),
        btn(
          "Valitse",
          () => {
            const copy = mealCopy(g, servings);
            copy.slot = slot.value;
            s.week ||= {};
            s.week[day] ||= [];
            if (old) s.week[day][idx] = copy;
            else s.week[day].push(copy);
            close();
            return changed();
          },
          "tint",
        ),
      ),
    );
  }
}

function staples() {
  const { body, foot, close } = modal("Perusainekset");
  const selected = new Set(s.staples || []);
  const custom = input(
    [...selected].filter((t) => !commonStaples.includes(t)).join(", "),
    "Muut perusainekset",
    "textarea",
  );
  body.append(
    note(
      "Uudessa reseptissä nämä ainekset merkitään kotona oleviksi. Tarkista riittävyys ja vaihda tarvittaessa valinnaksi Osta. Tallennetut ryhmät säilyvät ennallaan.",
    ),
    div(
      "staple-grid",
      ...commonStaples.map((t) =>
        checkBox(t, selected.has(t), (v) =>
          v ? selected.add(t) : selected.delete(t),
        ),
      ),
    ),
    field("Muut ainekset pilkulla eroteltuina", custom),
  );
  foot.append(
    btn(
      "Tallenna perusainekset",
      async () => {
        const values = [
          ...new Set([
            ...commonStaples.filter((t) => selected.has(t)),
            ...custom.value
              .split(/[,\n]/)
              .map((t) => t.trim())
              .filter(Boolean),
          ]),
        ];
        check(
          values.length <= 100 && values.every((t) => t.length <= 80),
          "Enintään 100 ainesta, 80 merkkiä kussakin.",
        );
        s.staples = values;
        close();
        await changed("Perusainekset tallennettu");
      },
      "primary",
    ),
  );
}
function pantry() {
  const { body, foot, close } = modal("Kotivarasto");
  s.pantry ||= [];
  function show() {
    body.replaceChildren(
      btn("Perusainekset", staples),
      note(
        "Aseta nykyinen ja tavoiteltu pakkausmäärä. Valinta Kotona jättää tuotteen pois uusilta viikkolistoilta, kun sitä on varastossa.",
      ),
    );
    for (const p of s.pantry) {
      const have = step(
        p.have,
        (n) => {
          p.have = n;
          return changed();
        },
        "Varastossa",
        0,
      );
      body.append(
        div(
          "box stack tight",
          split(
            bold(map.get(p.id)?.name || "Puuttuva tuote " + p.id),
            tool("close", "Poista varastosta", async () => {
              removeEntry(
                s.pantry,
                s.pantry.indexOf(p),
                "Tuote poistettu varastosta",
              );
              show();
              await changed();
            }),
          ),
          div(
            "stock-counts",
            field("Varastossa", have),
            field(
              "Tavoite",
              step(p.target, (n) => {
                p.target = n;
                return changed();
              }),
            ),
          ),
          checkBox("Kotona", p.home, (v) => {
            p.home = v;
            return changed();
          }),
        ),
      );
    }
  }
  foot.append(
    btn("Lisää tuote", () =>
      picker({
        onPick: async (p) => {
          if (!s.pantry.some((r) => r.id === p.sokId))
            s.pantry.push({ id: p.sokId, have: 0, target: 1, home: true });
          show();
          await changed();
        },
      }),
    ),
    btn(
      "Täydennä listalle",
      async () => {
        const l = current(),
          cart = totals(l, map);
        let n = 0;
        for (const p of s.pantry) {
          const missing =
            p.target -
            p.have -
            (cart.lines.find((v) => v.id === p.id)?.count || 0);
          if (missing > 0 && map.has(p.id)) {
            l.items.push(productRow(map.get(p.id), missing));
            n++;
          }
        }
        close();
        tab = 0;
        await changed(n + " täydennystä");
      },
      "primary",
    ),
  );
  show();
}

function snapshot(room) {
  return { list: portable(room.linked), house: project(s, room.scope) };
}
function pendingSync(room) {
  return JSON.stringify(snapshot(room)) !== room.base;
}
async function syncRoom(force = false, target) {
  if (
    !rooms.length ||
    syncing ||
    unsaved ||
    (!force && document.querySelector("dialog[open]:not(.tour)"))
  )
    return;
  syncing = true;
  let redraw = false;
  try {
    for (const r of rooms) {
      if (target && r !== target) continue;
      if (
        !force &&
        !pendingSync(r) &&
        r.linked !== current() &&
        Date.now() - (r.polled || 0) < 60000
      )
        continue;
      const old = r.status,
        prev = r.revision;
      try {
        r.polled = Date.now();
        if (pendingSync(r)) {
          const frozen = snapshot(r),
            text = JSON.stringify(frozen);
          try {
            const sent = await exchange(
              { ...r, payload: frozen.house },
              "PUT",
              frozen.list,
            );
            r.revision = sent.revision;
            r.base = text;
            r.author = r.device;
          } catch (e) {
            if (e.status !== 409) throw e;
          }
        }
        const other = await exchange(r, "GET");
        if (other) {
          if (!force && document.querySelector("dialog[open]:not(.tour)"))
            continue;
          check(
            Object.keys(other.house).sort().join() ===
              [...r.scope].sort().join(),
            "Jaon sisältö on muuttunut. Tarkista sovellusversiot.",
          );
          const incoming = { list: other.list, house: other.house };
          const merged = reconcile(JSON.parse(r.base), snapshot(r), incoming);
          if (merged.conflict) {
            await db.put({ previous: s });
            const saved = clone(r.linked);
            saved.title = "Oma kopio · " + saved.title.slice(0, 200);
            s.lists.push(saved);
            flash(
              "Ristiriita. Lista kopioitiin ja aiempi tila säilyy asetuksissa.",
            );
          }
          receive(s, r.linked, merged);
          r.revision = other.revision;
          r.base = JSON.stringify(incoming);
          r.author = other.device;
          undoEdit = null;
          undoRemoval = null;
          reindex();
          if (r.linked === current())
            document.querySelector(".tour[open]")?.refreshCart(map);
        }
        r.status = pendingSync(r) ? "Odottaa lähetystä" : "Ajan tasalla";
        if (pendingSync(r)) {
          clearTimeout(syncTimer);
          syncTimer = setTimeout(() => syncRoom(), 1200);
        }
      } catch (e) {
        r.status =
          e.status === 404
            ? "Jako päättynyt"
            : e.status === 429
              ? "Odottaa vuoroa"
              : e.message?.includes("suuri")
                ? "Liian suuri"
                : navigator.onLine
                  ? "Päivitys epäonnistui"
                  : "Odottaa yhteyttä";
        if (force) flash(e.message);
      } finally {
        if (r.revision !== prev) await save();
        redraw ||= old !== r.status || prev !== r.revision;
      }
    }
  } finally {
    syncing = false;
    if (
      redraw &&
      !document.querySelector("dialog[open]:not(.tour)") &&
      document.activeElement?.tagName !== "INPUT"
    )
      render();
  }
}
async function sendList() {
  const file = new File([packList(current())], "Ostoslista.ostoslist", {
    type: "application/octet-stream",
  });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Ostoslista" });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  saveBlob(file, file.name);
}
function shareDialog(invite = "") {
  const { body, foot, close } = modal("Jaa lista");
  body.append(
    title("Kopio listasta"),
    note(
      "Tiedosto sisältää tuotteet, määrät ja listan ryhmät. Kopio ei päivity automaattisesti.",
    ),
    actions(
      btn("Jaa tai lataa", sendList, "tint"),
      btn("Tuo lista", () =>
        choose(".ostoslist,.json", async (f) => {
          check(f.size <= 1000000);
          const list = unpackList(await f.text());
          if (!(await ask("Tuo omaksi listaksi · " + list.title + "?"))) return;
          s.lists.unshift(list);
          s.current = 0;
          tab = 0;
          close();
          await changed();
        }),
      ),
    ),
  );
  if (location.origin !== "https://n1ghtime.github.io") {
    body.append(
      note("Yhteiskäyttö toimii verkkoversiossa."),
      link("Avaa verkkoversio", "https://n1ghtime.github.io/Ostoslista/"),
    );
    return;
  }
  body.append(
    btn(
      "Perhe ja synkronointi",
      () => {
        close();
        familyDialog(family);
      },
      "tint",
      "cloud",
    ),
  );
  if (family.config) {
    body.append(
      note("Perhetila on käytössä. Yksittäisiä listoja voi lähettää kopioina."),
    );
    return;
  }
  const shared = rooms.find((r) => r.linked === current());
  const name = input(
    shared?.device || rooms[0]?.device || "Puhelin",
    "Laitteen nimi",
  );
  name.maxLength = 40;
  const device = () => name.value.trim() || "Puhelin";
  body.append(
    title("Yhteinen ostoslista"),
    note(
      "Kutsun saaja voi lukea ja muokata jaettuja tietoja. Pidä linkki yksityisenä. Tiedot salataan selaimessa ja poistuvat palvelusta 30 päivän kuluttua viimeisestä muutoksesta.",
    ),
    note(
      "Jaetaan listan nimi, rivit, ryhmät, keräysmerkinnät, keränneen laitteen nimi ja viimeksi muokanneen laitteen nimi. Kuvat, reseptilinkit, ostohistoria ja luettelo jäävät laitteelle.",
    ),
    field("Laitteen nimi", name),
  );
  if (rooms.length)
    body.append(
      el(
        "details",
        "",
        el("summary", "", "Jaot · " + rooms.length),
        ...rooms.map((r) =>
          btn(r.linked.title + " · " + r.status, () => {
            s.current = s.lists.indexOf(r.linked);
            tab = 0;
            close();
            changed();
            shareDialog();
          }),
        ),
      ),
    );
  if (shared) {
    const url = invitation(shared.key),
      fieldUrl = input(url, "Kutsulinkki");
    fieldUrl.readOnly = true;
    body.append(
      bold(shared.linked.title),
      note(
        shared.status +
          (shared.author ? " · Viimeksi muokannut " + shared.author : ""),
      ),
      note(shared.scope.map((k) => scopes[k]).join(" · ")),
      fieldUrl,
      actions(
        btn("Kopioi kutsu", async () => {
          await navigator.clipboard.writeText(url);
          flash("Linkki kopioitu");
        }),
        navigator.share &&
          btn("Lähetä kutsu", () =>
            navigator.share({ url, title: "Ostoslista" }),
          ),
        btn("Päivitä nyt", async () => {
          shared.device = device();
          await save();
          await syncRoom(true, shared);
          close();
          render();
        }),
      ),
    );
    const disconnect = async (remove) => {
      check(!syncing, "Odota synkronoinnin päättymistä.");
      if (
        !(await ask(
          remove
            ? "Peru kutsu ja poista palvelinkopio kaikilta? Paikalliset kopiot säilyvät."
            : shared.owner
              ? "Irrotuksen jälkeen et voi enää poistaa palvelinkopiota. Jatketaanko?"
              : "Irrotetaanko tämä laite?",
        ))
      )
        return;
      syncing = true;
      try {
        if (remove && shared.status !== "Jako päättynyt")
          await exchange(shared, "DELETE");
        rooms = rooms.filter((r) => r !== shared);
        close();
        await changed();
      } finally {
        syncing = false;
      }
    };
    foot.append(btn("Irrota tästä laitteesta", () => disconnect(false)));
    if (shared.owner)
      foot.append(btn("Lopeta jako", () => disconnect(true), "danger"));
  }
  const url = input(invite, "Liitä kutsulinkki", "url"),
    enabled = new Set();
  const taken = (k) => rooms.some((r) => r.scope.includes(k));
  async function connect(join) {
    check(!syncing, "Odota synkronoinnin päättymistä.");
    check(rooms.length < 8, "Enintään kahdeksan samanaikaista jakoa.");
    const session = {
      key: join ? inviteKey(url.value) : secret(),
      device: device(),
      revision: 0,
      scope: [...enabled],
    };
    const known = rooms.find((r) => r.key === session.key);
    if (known) {
      s.current = s.lists.indexOf(known.linked);
      tab = 0;
      close();
      return changed();
    }
    if (!join) {
      if (
        !(await ask(
          "Jaetaanko " +
            current().title +
            " ja valitut lisätiedot? Myös tulevat muutokset jaetaan.",
        ))
      )
        return;
      session.owner = secret();
    }
    const local = current(),
      initialText = join
        ? null
        : { list: portable(local), house: project(s, session.scope) };
    syncing = true;
    try {
      const res = await exchange(
        { ...session, payload: initialText?.house },
        join ? "GET" : "PUT",
        initialText?.list,
      );
      let base = initialText;
      if (join) {
        session.scope = Object.keys(res.house);
        check(
          !session.scope.some(taken),
          "Osa tiedoista on jo jaettu toisen listan kautta. Irrota aiempi jako ensin.",
        );
        base = { list: res.list, house: res.house };
        const linked = clone(res.list);
        if (session.scope.length) {
          const fields = session.scope.map((k) => scopes[k]).join(", ");
          if (
            !(await ask(
              "Yhdistetäänkö ja jaetaanko myös tämän laitteen tiedot? " +
                fields +
                ". Myös tulevat muutokset jaetaan molempiin suuntiin. Ristiriidassa kutsun tiedot ovat ensisijaisia. Peruuta, jos et halua jakaa näitä tietoja.",
            ))
          )
            return;
          const merged = reconcile(
            { list: res.list, house: {} },
            { list: res.list, house: project(s, session.scope) },
            base,
          );
          await db.put({ previous: s });
          receive(s, linked, merged);
          reindex();
        }
        s.lists.unshift(linked);
        s.current = 0;
        tab = 0;
      }
      rooms.push({
        ...session,
        linked: join ? current() : local,
        base: JSON.stringify(base),
        revision: res.revision,
        author: join ? res.device : session.device,
        status: "Ajan tasalla",
      });
      close();
      await changed();
      if (!join) shareDialog();
    } finally {
      syncing = false;
    }
  }
  if (!shared) {
    body.append(
      el(
        "details",
        "",
        el("summary", "", "Jaa myös muita tietoja"),
        note(
          "Valitut tiedot yhdistyvät kaikilla kutsun hyväksyvillä laitteilla. Kukin tietoryhmä voi kuulua vain yhteen jakoon.",
        ),
        ...Object.entries(scopes).map(([k, t]) =>
          taken(k)
            ? note(t + " · jo jaettu")
            : checkBox(t, false, (v) =>
                v ? enabled.add(k) : enabled.delete(k),
              ),
        ),
      ),
    );
    body.append(
      btn("Aloita jako", () => connect(false), invite ? "" : "primary"),
    );
  }
  body.append(
    url,
    btn("Liity listalle", () => connect(true), invite ? "primary" : "tint"),
  );
}
