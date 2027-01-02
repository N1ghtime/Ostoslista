import { hasRows, archiveList, useArchive } from "./archive.mjs";
import {
  btn,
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

export function confirmArchive(state, map, shared, save, close) {
  const list = state.lists[state.current],
    win = modal("Ostokset tehty");
  const name = input(list.title, "Arkistonimi");
  name.maxLength = 120;
  const { lines, pending } = totals(list, map);
  win.body.append(
    field("Listan nimi arkistossa", name),
    bold(count(lines.length) + " · " + date(Date.now())),
    note(
      "Lista tallentuu pohjaksi tuotteineen, määrineen ja ryhmineen. Nykyinen lista tyhjenee. Muut listat säilyvät.",
    ),
    list.checkout
      ? bold(
          "Ostohistoriaan kirjataan viimeksi S-kaupoissa avattu ostoskori (" +
            count(list.checkout.length) +
            ").",
        )
      : note(
          "Et avannut tämän listan ostoskoria S-kaupoissa. Ostohistoria ei muutu.",
        ),
    note("Vahvista tilaus erikseen S-kaupoissa. Maksusummaa ei kirjata."),
  );
  if (list.checkout) {
    const amounts = new Map(lines.map((r) => [r.id, r.count]));
    if (
      pending.length ||
      amounts.size !== list.checkout.length ||
      list.checkout.some((r) => amounts.get(r.id) !== r.count)
    ) {
      win.body.append(
        warning(
          "Lista on muuttunut. Arkistoon tallennetaan nykyinen lista. Tarkista ostohistoriaan kirjattavat tuotteet tai avaa päivitetty ostoskori S-kaupoissa.",
        ),
      );
    }
    win.body.append(
      el(
        "details",
        "",
        el("summary", "", "Ostohistoriaan kirjattavat tuotteet"),
        ...list.checkout.map((r) =>
          split(note(r.name), bold(r.count + " kpl")),
        ),
      ),
    );
  }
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
    win.body.append(warning("Myös keskeneräiset rivit tallennetaan pohjaan."));
  win.foot.append(
    btn("Peruuta", win.d.requestDismiss, "plain"),
    commit(
      win,
      "Vahvista ostokset",
      () => archiveList(state, map, name.value),
      save,
      close,
      list.checkout
        ? "Ostos kirjattu ja lista arkistoitu"
        : "Lista arkistoitu ilman ostokirjausta",
    ),
  );
}
export function openArchives(state, shared, save) {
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
    view.body.append(bold(date(e.archivedAt) + " · " + count(e.lines.length)));
    if (e.groups.length)
      view.body.append(
        note(
          "Ryhmät · " +
            e.groups
              .map((g) => g.name + (g.batches > 1 ? " × " + g.batches : ""))
              .join(", "),
        ),
      );
    const busy = hasRows(state.lists[state.current]);
    view.body.append(
      note(
        busy
          ? "Kopio avautuu uutena listana. Nykyinen lista säilyy."
          : "Kopio avautuu tyhjälle listalle ilman keräysmerkintöjä.",
      ),
    );
    for (const r of e.lines)
      view.body.append(split(div("grow", r.name), bold(r.count + " kpl")));
    if (!e.lines.length) view.body.append(note("Ei valmiita tuoterivejä."));
    const details = el(
      "details",
      "",
      el("summary", "", "Kaikki alkuperäiset rivit"),
    );
    for (const g of [{ parts: e.items }, ...e.groups]) {
      if (g.name) details.append(bold(g.name + " × " + g.batches));
      for (const r of g.parts)
        details.append(
          note(
            r.term +
              " · " +
              (r.amount && r.unit && !r.explicit
                ? r.amount + " " + r.unit
                : r.count + " kpl") +
              (r.status === "home"
                ? " · Kotona"
                : r.status === "omit"
                  ? " · Ohitettu"
                  : ""),
          ),
        );
    }
    view.body.append(details);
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
                openArchives(state, shared, save);
              },
              "Pohja poistettu",
              "danger",
            ),
          );
        },
        "plain",
      ),
      commit(
        view,
        "Käytä pohjana",
        () => useArchive(state, e.id),
        save,
        win.close,
        "Muokattava kopio avattu",
      ),
    );
  }
  search.oninput = show;
  win.body.append(search, results);
  show();
}
