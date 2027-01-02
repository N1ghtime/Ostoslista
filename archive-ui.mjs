import { archivedName } from "./data.mjs";
import {
  archiveChoices,
  hasRows,
  copyTitle,
  archiveList,
  useArchive,
  putPurchase,
} from "./archive.mjs";
import {
  btn,
  step,
  checkBox,
  modal,
  field,
  input,
  bold,
  note,
  split,
  div,
  el,
  tile,
  icon,
  warning,
} from "./ui.mjs";
import { totals } from "./shop.mjs";

const date = (time) =>
  new Date(time).toLocaleString("fi-FI", {
    dateStyle: "short",
    timeStyle: "short",
  });
const count = (n) => (n === 1 ? "1 tuote" : n + " tuotetta");

export function nameWarning(state, input) {
  const alert = warning(
    "Arkistossa on jo samanniminen lista. Voit silti käyttää nimeä. Aiempi lista säilyy.",
  );
  alert.setAttribute("role", "status");
  function update() {
    alert.hidden = !archivedName(state, input.value);
  }
  input.addEventListener("input", update);
  update();
  return alert;
}

function commit(win, label, prepare, save, done, message, style = "primary") {
  const button = btn(
    label,
    async () => {
      if (button.disabled) return;
      button.disabled = true;
      win.d.guard = () => false;
      try {
        if (await save(prepare(), message)) {
          win.close();
          done();
        }
      } finally {
        button.disabled = false;
        win.d.guard = null;
      }
    },
    style,
  );
  return button;
}

// Edit a private copy. In particular, closing a nested picker or retrying
// a failed write must never modify the basket stored on the shared list.
function purchaseEditor(checkout, map, picker, picture, confirm) {
  let rows = structuredClone(checkout);
  const removed = new Set();
  const active = () => rows.filter((r) => !removed.has(r));
  const summary = bold("");
  summary.setAttribute("aria-live", "polite");
  const items = div("purchase-items");
  function update() {
    const lines = active();
    summary.textContent = lines.length
      ? count(lines.length) +
        " · " +
        lines.reduce((sum, r) => sum + r.count, 0) +
        " kpl"
      : "Lisää tai palauta tuote ennen vahvistamista.";
    confirm.disabled = !lines.length;
  }
  function choose(replace) {
    picker({
      row: replace,
      term: replace?.name || "",
      shopping: true,
      multi: !replace,
      defer: true,
      purchaseDraft: active,
      onPick: (product, amount) => {
        const prior = rows.find((r) => r.id === product.sokId);
        const next = putPurchase(
          rows.filter((r) => r !== prior || !removed.has(r)),
          product,
          amount,
          replace,
        );
        if (prior) removed.delete(prior);
        rows = next;
        draw();
      },
    });
  }
  function draw() {
    items.replaceChildren();
    for (const row of rows) {
      const item = div("purchase-line");
      item.setAttribute("role", "group");
      item.setAttribute("aria-label", row.name);
      const product = map.get(row.id);
      const label = div(
        "line",
        div("pic", picture(product)),
        div(
          "grow",
          bold(row.name),
          product?.pack &&
            !row.name.includes(product.pack) &&
            note(product.pack),
        ),
      );
      const controls = div("purchase-controls");
      function show() {
        const omitted = removed.has(row);
        item.classList.toggle("excluded", omitted);
        if (omitted) {
          controls.replaceChildren(
            note("Poistettu · " + row.count + " kpl"),
            btn(
              "Kumoa",
              () => {
                removed.delete(row);
                show();
                update();
              },
              "tint",
            ),
          );
        } else {
          controls.replaceChildren(
            step(
              row.count,
              (n) => {
                row.count = n;
                update();
              },
              "Määrä · " + row.name,
            ),
            btn("Vaihda", () => choose(row), "plain"),
            btn(
              "Poista",
              () => {
                removed.add(row);
                show();
                update();
              },
              "danger plain",
            ),
          );
        }
      }
      item.append(label, controls);
      items.append(item);
      show();
    }
    update();
  }
  draw();
  const box = div(
    "stack tight",
    split(
      summary,
      btn("Lisää tuote", () => choose(), "tint", "plus"),
    ),
    items,
  );
  return { box, active };
}

export function confirmArchive(
  state,
  map,
  shared,
  save,
  close,
  picker,
  picture,
) {
  const list = state.lists[state.current],
    win = modal("Ostokset tehty");
  const name = input(list.title, "Arkistonimi");
  name.maxLength = 120;
  const { lines, pending } = totals(list, map);
  let editor;
  const finish = commit(
    win,
    "Vahvista ostokset",
    () => archiveList(state, map, name.value, editor?.active()),
    save,
    close,
    list.checkout
      ? "Ostos kirjattu ja lista arkistoitu"
      : "Lista arkistoitu ilman ostokirjausta",
  );
  win.body.append(
    field("Listan nimi arkistossa", name),
    nameWarning(state, name),
    note(
      list.checkout
        ? "Vahvistus tyhjentää nykyisen listan. Muut listat säilyvät."
        : "Nykyinen lista tallentuu pohjaksi ja tyhjenee. Muut listat säilyvät.",
    ),
  );
  if (list.checkout) {
    const amounts = new Map(lines.map((r) => [r.id, r.count]));
    if (
      pending.length ||
      amounts.size !== list.checkout.length ||
      list.checkout.some((r) => amounts.get(r.id) !== r.count)
    )
      win.body.append(
        warning(
          "Lista on muuttunut. Alla on viimeksi S-kaupoissa avattu ostoskori.",
        ),
      );
    editor = purchaseEditor(list.checkout, map, picker, picture, finish);
    win.body.append(
      div(
        "stack tight",
        el("h3", "", "Ostetut tuotteet"),
        note(
          "Tarkista tuotteet ja määrät tilauksestasi. Vahvistettu lista tallentuu sekä arkistoon että ostohistoriaan.",
        ),
        list.groups.length > 0 &&
          note(
            "Aterioiden ainekset tallentuvat pohjaan ostettuina pakkauksina. Omat ateriat säilyvät ennallaan.",
          ),
      ),
      editor.box,
    );
  } else
    win.body.append(
      bold(count(lines.length) + " · " + date(Date.now())),
      note(
        "Et avannut tämän listan ostoskoria S-kaupoissa. Ostohistoria ei muutu.",
      ),
    );
  win.body.append(
    note("Vahvista tilaus erikseen S-kaupoissa. Maksusummaa ei kirjata."),
  );
  if (shared === "family")
    win.body.append(
      note(
        "Arkisto ja tyhjä lista näkyvät perheelle. Ostohistoria jaetaan vain, jos perhe on ottanut sen käyttöön.",
      ),
    );
  if (shared === "room")
    win.body.append(
      warning("Jaettu lista tyhjenee kaikilta. Arkisto jää tälle laitteelle."),
    );
  if (pending.length)
    win.body.append(
      warning(
        list.checkout
          ? "Keskeneräiset rivit jäävät pois pohjasta. Lisää puuttuvat ostokset ennen vahvistamista."
          : "Myös keskeneräiset rivit tallennetaan pohjaan.",
      ),
    );
  win.foot.append(btn("Peruuta", win.d.requestDismiss, "plain"), finish);
}
export function openArchives(state, shared, save, map) {
  const win = modal("Arkistoidut listat");
  const entries = [...(state.archives || [])].sort(
    (a, b) => b.archivedAt - a.archivedAt,
  );
  if (!entries.length) {
    win.body.append(
      note(
        "Arkisto on tyhjä. Valitse ostosten jälkeen Listan toiminnot → Ostokset tehty.",
      ),
    );
    return;
  }
  const search = input("", "Hae listaa tai tuotetta", "search");
  const results = div("stack tight");
  const lower = (t) => t.toLocaleLowerCase("fi-FI");
  function show() {
    const q = lower(search.value.trim());
    const found = entries.filter(
      (e) =>
        !q ||
        lower(e.title).includes(q) ||
        e.lines.some((r) => lower(r.name).includes(q)) ||
        e.items.some((r) => lower(r.term).includes(q)) ||
        e.groups.some(
          (g) =>
            lower(g.name).includes(q) ||
            g.parts.some((r) => lower(r.term).includes(q)),
        ),
    );
    results.replaceChildren(
      ...found.map((e) =>
        tile(
          icon("archive"),
          e.title,
          date(e.archivedAt) + " · " + count(e.lines.length),
          () => preview(e),
        ),
      ),
    );
    if (!found.length) results.append(note("Ei osumia."));
  }
  function preview(e) {
    const view = modal(e.title);
    const current = state.lists[state.current],
      busy = hasRows(current);
    const name = input(copyTitle(state), "Uuden listan nimi");
    name.maxLength = 120;
    const choices = archiveChoices(e, map);
    const summary = bold("");
    summary.setAttribute("aria-live", "polite");
    const rows = div("stack tight archive-rows");
    const toggles = [];
    function update() {
      const n = choices.filter((r) => r.included).length;
      summary.textContent = n + " / " + choices.length + " valittu";
      accept.disabled = !n || !name.value.trim();
      toggle.textContent =
        n === choices.length ? "Poista valinnat" : "Valitse kaikki";
    }
    const accept = commit(
      view,
      "Käytä pohjana",
      () => useArchive(state, e.id, choices, name.value),
      save,
      win.close,
      "Muokattava kopio avattu",
    );
    name.addEventListener("input", update);
    const toggle = btn(
      "",
      () => {
        const include = !choices.every((c) => c.included);
        for (const set of toggles) set(include);
        update();
      },
      "tint",
    );
    let last = null;
    for (const choice of choices) {
      const { group, row } = choice;
      if (group && group !== last)
        rows.append(bold(group.name + " × " + group.batches));
      last = group;
      const amount = step(
        choice.count,
        (n) => {
          choice.count = n;
        },
        "Määrä · " + choice.name,
      );
      const label = checkBox(choice.name, choice.included, (v) => {
        set(v);
        update();
      });
      const line = div(
        "between archive-row",
        div(
          "grow",
          label,
          row.status !== "buy" &&
            note(row.status === "home" ? "Kotona" : "Ohitettu"),
        ),
        amount,
      );
      function set(value) {
        choice.included = value;
        label.querySelector("input").checked = value;
        for (const control of amount.querySelectorAll("button,input"))
          control.disabled = !value;
        line.classList.toggle("excluded", !value);
      }
      toggles.push(set);
      set(choice.included);
      rows.append(line);
    }
    view.body.append(
      note(
        date(e.archivedAt) +
          (busy
            ? " · Nykyinen lista säilyy."
            : " · Kopio avautuu tyhjälle listalle."),
      ),
      field("Uuden listan nimi", name),
      nameWarning(state, name),
      note(
        "Valitse tuotteet ja tarkista pakkausmäärät. Arkistopohja säilyy ennallaan.",
      ),
      split(summary, toggle),
      rows,
    );
    update();
    view.foot.append(
      btn(
        "Poista arkistosta",
        () => {
          const remove = modal("Poista arkistosta");
          remove.body.append(
            note(e.title + " · " + date(e.archivedAt)),
            warning(
              shared
                ? "Pohja poistetaan perheen kaikilta laitteilta. Käytössä olevat kopiot säilyvät."
                : "Käytössä olevat kopiot säilyvät.",
            ),
          );
          remove.foot.append(
            btn("Peruuta", remove.d.requestDismiss),
            commit(
              remove,
              "Poista pohja",
              () => ({
                ...state,
                archives: state.archives.filter((x) => x.id !== e.id),
              }),
              save,
              () => {
                view.close();
                win.close();
                openArchives(state, shared, save, map);
              },
              "Pohja poistettu",
              "danger",
            ),
          );
        },
        "plain",
      ),
      accept,
    );
  }
  search.oninput = show;
  win.body.append(search, results);
  show();
}
