import { ask } from "./ui.mjs";
import { aisle, sectionOrder, expandOrder } from "./views.mjs";
import { familyOf, cost } from "./personal.mjs";
import { check, dateOK, macros } from "./data.mjs";
import {
  price,
  productRow,
  net,
  available,
  totals,
  sale,
  reviewSources,
  updateReviewed,
  nutrition,
} from "./shop.mjs";
import { monday } from "./planner.mjs";
import {
  modal,
  div,
  stack,
  btn,
  tool,
  checkBox,
  note,
  bold,
  field,
  input,
  actions,
  el,
  split,
  title,
  tile,
  fmt,
  flash,
  run,
  warning,
} from "./ui.mjs";
const day = 86400000;
export function localDate(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function usageLog(stats, s) {
  const data = new Map();
  const push = (id, event) => {
    if (!data.has(id)) data.set(id, []);
    data.get(id).push(event);
  };
  for (const { product, row } of stats.rows)
    if (product) for (const e of row.events || []) push(product.sokId, e);
  for (const r of s.receipts || [])
    for (const id of r.ids) push(id, { date: r.date });
  for (const rows of data.values())
    rows.sort((a, b) => a.date.localeCompare(b.date));
  return data;
}
export function suggestions(log, s, map, cart, today = localDate()) {
  const skip = new Set([...cart.lines, ...cart.pending].map((x) => x.id));
  for (const p of s.pantry || []) if (p.home && p.have > 0) skip.add(p.id);
  const rows = [];
  for (const [id, events] of log) {
    if (skip.has(id) || !available(map.get(id)) || s.dismissed?.[id] >= today)
      continue;
    const times = [
      ...new Set(
        events.filter((e) => e.date <= today).map((e) => Date.parse(e.date)),
      ),
    ].slice(-9);
    if (times.length < 3) continue;
    const gaps = times
      .slice(1)
      .map((t, i) => (t - times[i]) / day)
      .sort((a, b) => a - b);
    const gap = gaps[Math.floor(gaps.length / 2)],
      age = (Date.parse(today) - times.at(-1)) / day;
    if (gap > 120 || age < gap * 0.8 || age > Math.max(4 * gap, 90)) continue;
    rows.push({ id, gap, age, score: age / gap + times.length * 0.06 });
  }
  return rows.sort((a, b) => b.score - a.score).slice(0, 6);
}
const euro = (x) =>
  (x / 100).toLocaleString("fi", { style: "currency", currency: "EUR" });
const dateLabel = (t) => new Date(t + "T12:00:00").toLocaleDateString("fi");
export function everyday({
  onClose,
  collector,
  s,
  map,
  stats,
  index,
  list,
  changed,
  picture,
  picker,
}) {
  const log = usageLog(stats, s),
    cart = totals(list, map);
  const pending = suggestions(log, s, map, cart);
  const standard = () =>
    (
      s.regulars ??
      index
        .filter((e) => e.favorite || e.frequency >= 3)
        .sort(
          (a, b) =>
            Number(b.favorite) - Number(a.favorite) ||
            b.frequency - a.frequency,
        )
        .slice(0, 6)
        .map((e) => e.p.sokId)
    ).filter((id) => available(map.get(id)));
  function editRegular() {
    const { body, foot, close } = modal("Vakio-ostokset");
    const ids = new Set(s.regulars || standard());
    function show() {
      body.replaceChildren(
        note(
          "Valitse usein tarvittavat tuotteet. Listalle lisätään yksi kutakin puuttuvaa tuotetta.",
        ),
        ...Array.from(ids, (id) =>
          split(
            bold(map.get(id)?.name || id),
            tool("close", "Poista vakiotuote", () => {
              ids.delete(id);
              show();
            }),
          ),
        ),
        btn("Valitse tuote", () =>
          picker({
            defer: true,
            onPick: (p) => {
              ids.add(p.sokId);
              show();
            },
          }),
        ),
      );
    }
    show();
    foot.append(
      btn(
        "Tallenna",
        () => {
          s.regulars = [...ids];
          close();
          return changed();
        },
        "primary",
      ),
    );
  }
  function ideas() {
    const ids = standard().filter(
      (id) => ![...cart.lines, ...cart.pending].some((r) => r.id === id),
    );
    const box = stack();
    if (standard().length)
      box.append(
        split(
          ids.length
            ? btn(
                "Lisää vakio-ostokset",
                () => {
                  list.items.push(...ids.map((id) => productRow(map.get(id))));
                  return changed(ids.length + " vakiotuotetta lisätty");
                },
                "tint",
                "plus",
              )
            : note("Vakio-ostokset listalla"),
          btn("Muokkaa vakioita", editRegular, "plain"),
        ),
        ids.length ? note(ids.map((id) => map.get(id).name).join(" · ")) : "",
      );
    if (pending.length)
      box.append(
        el("small", "eyebrow", "Saatat tarvita myös"),
        ...pending.map(({ id, gap, age }) =>
          split(
            tile(
              picture(map.get(id)),
              map.get(id).name,
              age + " pv sitten · yleensä " + gap + " pv välein",
              () => {
                list.items.push(productRow(map.get(id)));
                return changed();
              },
              "＋",
            ),
            tool("close", "Piilota viikoksi", () => {
              (s.dismissed ||= {})[id] = localDate(
                new Date(Date.now() + 6 * day),
              );
              return changed();
            }),
          ),
        ),
      );
    return box;
  }
  function shoppingMode() {
    const { body, foot, d, close } = modal("Kauppatila");
    d.classList.add("tour");
    const store = "shop:" + (s.pickup || s.store || "Oma kauppa"),
      order = new Set([
        ...expandOrder(s.aisleOrders?.[store] || s.aisles),
        ...sectionOrder(cart.lines.map((l) => aisle(map.get(l.id)))),
      ]);
    const done = new Set(
      (list.checked || []).filter((id) => cart.lines.some((l) => l.id === id)),
    );
    let lock,
      wake = false;
    async function awake() {
      if (lock) await lock.release();
      lock = null;
      if (wake && d.open && !document.hidden)
        try {
          const result = await navigator.wakeLock.request("screen");
          if (!d.open || !wake) await result.release();
          else lock = result;
        } catch {
          flash("Näytön pitäminen päällä ei onnistunut.");
        }
    }
    document.addEventListener("visibilitychange", awake);
    d.addEventListener("close", () => {
      document.removeEventListener("visibilitychange", awake);
      wake = false;
      awake();
      onClose?.();
    });
    const progress = el("progress"),
      label = bold(""),
      rows = stack();
    const undo = btn("Kumoa", () => {}, "tint");
    undo.hidden = true;
    async function toggle(id, revert = false, prior) {
      const was = list.collectedBy?.[id];
      const by = revert ? prior : collector;
      if (done.has(id)) {
        done.delete(id);
        if (list.collectedBy) delete list.collectedBy[id];
      } else {
        done.add(id);
        if (by) (list.collectedBy ??= {})[id] = by;
      }
      undo.hidden = revert;
      undo.onclick = run(() => toggle(id, true, was));
      list.checked = [...done];
      draw();
      await changed();
    }
    function draw() {
      label.textContent = done.size + " / " + cart.lines.length + " kerätty";
      progress.max = cart.lines.length || 1;
      progress.value = done.size;
      rows.replaceChildren();
      for (const finished of [false, true])
        for (const a of finished ? ["Kerätty"] : order) {
          const group = cart.lines.filter(
            (l) =>
              done.has(l.id) === finished &&
              (finished || aisle(map.get(l.id)) === a),
          );
          if (!group.length) continue;
          rows.append(el("small", "eyebrow", a));
          for (const l of group) {
            const p = map.get(l.id),
              b = tile(
                picture(p),
                p.name,
                l.count +
                  " × " +
                  (p.pack || "kpl") +
                  (finished && list.collectedBy?.[l.id]
                    ? " · " + list.collectedBy[l.id]
                    : ""),
                () => toggle(l.id),
                finished ? "✓" : "○",
              );
            b.setAttribute("aria-pressed", String(finished));
            let start,
              ignore = false;
            b.addEventListener(
              "click",
              (e) => {
                if (ignore) {
                  e.stopImmediatePropagation();
                  ignore = false;
                }
              },
              true,
            );
            b.ontouchstart = (e) => {
              start = e.touches[0];
              ignore = false;
            };
            b.ontouchend = run((e) => {
              if (!start) return;
              const t = e.changedTouches[0];
              if (
                Math.abs(t.clientX - start.clientX) > 65 &&
                Math.abs(t.clientY - start.clientY) < 40
              ) {
                ignore = true;
                return toggle(l.id);
              }
            });
            rows.append(b);
          }
        }
    }
    const pending = note("");
    function showPending() {
      pending.textContent = cart.pending.length
        ? cart.pending.length +
          " keskeneräistä riviä. Valitse tuotteet erikseen."
        : "Napauta tai pyyhkäise tuotetta.";
    }
    showPending();
    d.refreshCart = (newMap) => {
      map = newMap;
      Object.assign(cart, totals(list, map));
      done.clear();
      undo.hidden = true;
      for (const row of cart.lines) {
        order.add(aisle(map.get(row.id)));
        if (list.checked?.includes(row.id)) done.add(row.id);
      }
      showPending();
      draw();
    };
    const arrange = () => {
      const win = modal("Osastojärjestys"),
        items = [...order];
      const show = () =>
        win.body.replaceChildren(
          ...items.map((a, i) =>
            split(
              bold(a),
              actions(
                ...[-1, 1].map((n) => {
                  const b = btn(n < 0 ? "↑" : "↓", () => {
                    items.splice(i, 1);
                    items.splice(i + n, 0, a);
                    show();
                  });
                  b.disabled = !items[i + n];
                  return b;
                }),
              ),
            ),
          ),
        );
      show();
      win.foot.append(
        btn(
          "Tallenna",
          async () => {
            (s.aisleOrders ??= {})[store] = items;
            order.clear();
            items.forEach((a) => order.add(a));
            win.close();
            draw();
            await changed();
          },
          "primary",
        ),
      );
    };
    body.append(
      split(label, btn("Osastojärjestys", arrange)),
      progress,
      navigator.wakeLock
        ? checkBox("Pidä näyttö päällä", false, (v) => {
            wake = v;
            return awake();
          })
        : note("Selain ei tue näytön pitämistä päällä."),
      pending,
      rows,
    );
    foot.append(
      undo,
      btn("Tyhjennä merkinnät", async () => {
        if (done.size && (await ask("Tyhjennetäänkö keräysmerkinnät?"))) {
          done.clear();
          list.checked = [];
          delete list.collectedBy;
          undo.hidden = true;
          draw();
          await changed();
        }
      }),
      btn(
        "Kirjaa ostos",
        () => {
          check(done.size, "Merkitse ostetut tuotteet.");
          const win = modal("Kirjaa ostos"),
            total = input("", "Kuitin summa (€)"),
            date = input(localDate(), "Ostopäivä", "date");
          total.inputMode = "decimal";
          win.body.append(
            note(
              "Tallennetaan vain kerätyt tuotteet. Jätä summa tyhjäksi, jos kirjaat kulut myöhemmin ostoraportista. Ostoslista säilyy.",
            ),
            date,
            total,
          );
          win.foot.append(
            btn(
              "Tallenna ostos",
              () => {
                const paid = total.value.trim()
                  ? Math.round(Number(total.value.replace(",", ".")) * 100)
                  : null;
                check(
                  dateOK(date.value) &&
                    date.value <= localDate() &&
                    (paid === null ||
                      (Number.isInteger(paid) && paid >= 0 && paid < 1e9)),
                  "Tarkista summa ja päivä.",
                );
                (s.receipts ||= []).push({
                  date: date.value,
                  paid,
                  ids: [...done],
                });
                list.checked = [];
                delete list.collectedBy;
                undo.hidden = true;
                win.close();
                close();
                return changed("Ostos kirjattu");
              },
              "primary",
            ),
          );
        },
        "primary",
      ),
    );
    draw();
  }
  return { ideas, editRegular, shoppingMode };
}
export function archivePrices(s, old, next) {
  const prior = [...(s.quotes || [])],
    seen = new Set(
      prior.map((x) => JSON.stringify([x.id, x.store, x.date, x.cents])),
    );
  const updated = new Map(next.products.map((p) => [p.sokId, p]));
  for (const p of old.products)
    for (const a of p.prices || []) {
      const b = price(updated.get(p.sokId), a.store);
      if (!b || a.cents === b.cents) continue;
      const date = a.observed.slice(0, 10),
        key = JSON.stringify([p.sokId, a.store, date, a.cents]);
      if (!seen.has(key) && dateOK(date)) {
        prior.push({ id: p.sokId, store: a.store, date, cents: a.cents });
        seen.add(key);
      }
    }
  return prior.slice(-30000);
}
export function stale(a, now = Date.now()) {
  return (
    !a ||
    !Number.isFinite(Date.parse(a.observed)) ||
    now - Date.parse(a.observed) > 30 * day ||
    Date.parse(a.observed) > now ||
    !!(a.until && Date.parse(a.until) <= now)
  );
}
export function quote(p, store) {
  const a = price(p, store);
  if (!a) return "Hinta puuttuu";
  const n = net(p);
  const u =
    n && ["g", "ml"].includes(n.unit)
      ? euro(Math.round((a.cents * 1000) / n.amount)) +
        "/" +
        (n.unit === "g" ? "kg" : "l")
      : a.unitCents
        ? euro(a.unitCents) + "/" + a.basis
        : "";
  return [
    euro(a.cents),
    u,
    dateLabel(a.observed.slice(0, 10)),
    stale(a) ? "Vanhentunut" : "",
    sale(a)
      ? "Tarjous päättyy " +
        new Date(a.until).toLocaleString("fi") +
        " · " +
        a.terms
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function cheaper(p, count, map, store) {
  const a = price(p, store),
    size = net(p),
    out = [];
  if (
    stale(a) ||
    !size ||
    !["g", "ml"].includes(size.unit) ||
    a.available === false
  )
    return out;
  const family = familyOf(p.name, p.brand);
  for (const other of map.values()) {
    const b = price(other, store);
    if (
      !available(other) ||
      other === p ||
      stale(b) ||
      b.available === false ||
      familyOf(other.name, other.brand) !== family
    )
      continue;
    if (p.category && other.category && p.category !== other.category) continue;
    if (
      (p.details?.organic && !other.details?.organic) ||
      p.details?.claims?.some((k) => !other.details?.claims?.includes(k))
    )
      continue;
    const n = net(other);
    if (n?.unit !== size.unit) continue;
    const packs = Math.ceil((count * size.amount) / n.amount - 1e-10),
      saved = a.cents * count - b.cents * packs;
    if (saved > 0 && packs <= 999)
      out.push({ product: other, count: packs, saved });
  }
  return out.sort((x, y) => y.saved - x.saved).slice(0, 4);
}
export function spending(s, when = localDate()) {
  const days = monday(new Date(when + "T12:00:00")),
    month = when.slice(0, 7);
  const sum = (events) =>
    events.reduce(
      (a, e) => {
        if (e.paid != null) {
          if (days.includes(e.date)) a.week += e.paid;
          if (e.date.startsWith(month)) a.month += e.paid;
        }
        return a;
      },
      { week: 0, month: 0 },
    );
  return {
    history: sum(s.history.flatMap((r) => r.events || [])),
    manual: sum(s.receipts || []),
  };
}
export function costs({ s, list, map, stats, changed, picture, picker }) {
  const { body, close } = modal("Hinnat ja kulut"),
    log = usageLog(stats, s);
  const cart = totals(list, map),
    budget = cost(cart, map, s.store);
  function product(p, line) {
    const win = modal(p.name),
      past = log.get(p.sokId)?.filter((e) => e.unit != null) || [],
      dated = (s.quotes || []).filter(
        (q) => q.id === p.sokId && q.store === s.store,
      );
    win.body.append(
      bold(p.pack),
      note((s.store || "Luettelo") + " · " + quote(p, s.store)),
    );
    if (line) {
      const offers = cheaper(p, line.count, map, s.store);
      win.body.append(
        title("Edullisemmat vaihtoehdot"),
        note(
          offers.length
            ? "Vähintään sama kokonaismäärä. Tarkista ominaisuudet ja sopivuus ennen vaihtoa."
            : "Ei vertailukelpoista edullisempaa pakkausta tuoreilla hinnoilla.",
        ),
      );
      for (const o of offers)
        win.body.append(
          tile(
            picture(o.product),
            o.count + " × " + o.product.name,
            quote(o.product, s.store) + " · Säästö " + euro(o.saved),
            async () => {
              if (!(await ask("Vaihda tuote tällä listalla?"))) return;
              const prev = structuredClone(list);
              updateReviewed(
                list,
                reviewSources(list, map, p.sokId),
                o.product,
                o.count,
              );
              win.close();
              close();
              changed("Vaihdettu · arvioitu säästö " + euro(o.saved));
              const undo = modal("Tuote vaihdettu");
              undo.body.append(
                note("Arvioitu säästö " + euro(o.saved)),
                btn("Kumoa", () => {
                  Object.assign(list, prev);
                  undo.close();
                  return changed();
                }),
                btn("Valmis", undo.close, "primary"),
              );
            },
          ),
        );
    }
    const history = (label, arr) => {
      if (!arr.length) return;
      win.body.append(title(label));
      const newest = arr.at(-1),
        first = arr[0];
      if (arr.length > 1)
        win.body.append(bold("Muutos " + euro(newest.cents - first.cents)));
      const max = Math.max(1, ...arr.map((a) => a.cents));
      for (const item of arr.slice(-24).reverse()) {
        const bar = el("progress");
        bar.max = max;
        bar.value = Math.max(item.cents, 0);
        win.body.append(
          split(note(dateLabel(item.date)), bar, bold(euro(item.cents))),
        );
      }
    };
    const a = price(p, s.store);
    if (a) dated.push({ date: a.observed.slice(0, 10), cents: a.cents });
    history(
      "Luettelon hintahavainnot",
      dated.sort((a, b) => a.date.localeCompare(b.date)),
    );
    history(
      "Ostoraportin yksikköhinnat · eri myymälät",
      past.map((e) => ({ date: e.date, cents: e.unit })),
    );
    if (!past.length) win.body.append(note("Ei aiempia ostohintoja."));
  }
  body.append(
    title("Ostoslista"),
    bold(
      (budget.complete ? "Arvio " : "Tunnetut hinnat ") + euro(budget.cents),
    ),
    note(
      (s.store || "Ei hintamyymälää") +
        " · " +
        budget.known +
        "/" +
        (cart.lines.length + cart.pending.length) +
        " riviä hinnoiteltu. Avaa tuote nähdäksesi hintahistorian ja vaihtoehdot.",
    ),
    note(
      "Yli 30 päivää vanhat tai päättyneet tarjoushinnat ovat vanhentuneita. Tarkista hinnat kaupassa.",
    ),
  );
  for (const l of cart.lines) {
    const p = map.get(l.id);
    body.append(
      tile(picture(p), l.count + " × " + p.name, quote(p, s.store), () =>
        product(p, l),
      ),
    );
  }
  body.append(
    btn("Hae hintahistoria", () =>
      picker({ defer: true, onPick: (p) => product(p) }),
    ),
  );
  const date = input(localDate(), "Valitse päivä", "date"),
    results = stack();
  const draw = () => {
    if (!dateOK(date.value)) return;
    const x = spending(s, date.value);
    results.replaceChildren(
      ...[
        ["Tuodut ostorivit", x.history],
        ["Kirjatut kuitit", x.manual],
      ].map(([label, v]) =>
        div(
          "box",
          bold(label),
          note("Viikko " + euro(v.week) + " · Kuukausi " + euro(v.month)),
        ),
      ),
    );
  };
  date.onchange = draw;
  draw();
  body.append(
    title("Menot"),
    note(
      "Raportin valitut ostot voivat sisältää muitakin tuotteita kuin ruokaa. Kuitit näytetään erikseen päällekkäisyyksien vuoksi.",
    ),
    field("Viikko ja kuukausi", date),
    results,
  );
  for (const r of [...(s.receipts || [])].reverse())
    body.append(
      split(
        note(
          dateLabel(r.date) +
            " · " +
            r.ids.length +
            " tuotetta · " +
            (r.paid == null ? "Ei summaa" : euro(r.paid)),
        ),
        btn("Poista kirjaus", async () => {
          if (!(await ask("Poistetaanko kirjaus?"))) return;
          s.receipts.splice(s.receipts.indexOf(r), 1);
          close();
          await changed();
        }),
      ),
    );
}
const coverage = {
  protein: "known",
  kcal: "energy",
  carbohydrate: "carbKnown",
  fat: "fatKnown",
};
export function perPlate(groups, map, daily = true) {
  const out = { foods: 0, portions: 0 };
  for (const k in macros) {
    out[k] = 0;
    out[coverage[k]] = 0;
  }
  for (const g of groups) {
    const n = nutrition(g, map),
      portions = g.servings * g.batches;
    out.foods += n.foods;
    out.portions += portions;
    for (const k in macros) {
      out[k] += n[k] / (daily ? portions : 1);
      out[coverage[k]] += n[coverage[k]];
    }
  }
  if (!daily && out.portions) for (const k in macros) out[k] /= out.portions;
  return out;
}
export function nutritionView(s, groups, map, daily = true) {
  const info = perPlate(groups, map, daily),
    box = el(
      "details",
      "day-meter",
      el(
        "summary",
        "",
        daily ? "Päivän ravintoarvot" : "Keskiarvo annosta kohti",
      ),
    );
  box.append(
    note(
      daily
        ? "Yksi annos kustakin päivän ateriasta."
        : "Kaikkien suunniteltujen annosten painotettu keskiarvo.",
    ),
  );
  for (const [k, label] of Object.entries(macros)) {
    const known = info[coverage[k]],
      target = daily ? s.targets?.[k] : null;
    if (!known && !target) continue;
    const unit = k === "kcal" ? " kcal" : " g";
    box.append(
      split(
        note(label),
        bold(
          (known ? fmt(Math.round(info[k] * 10) / 10) : "–") +
            (target ? " / " + fmt(target) : "") +
            unit,
        ),
      ),
    );
    if (known && target) {
      const bar = el("progress");
      bar.max = target;
      bar.value = info[k];
      bar.setAttribute("aria-label", label);
      box.append(bar);
    }
    if (known < info.foods)
      box.append(
        el(
          "small",
          "",
          "Osittainen · " + known + "/" + info.foods + " ainesta",
        ),
      );
  }
  if (box.children.length === 2) box.hidden = true;
  return box;
}
export function targets(s, changed) {
  const { body, foot, close } = modal("Päivätavoitteet"),
    fields = {};
  body.append(
    note(
      "Vapaaehtoiset omat tavoitteet. Jätä kenttä tyhjäksi, jos et seuraa arvoa.",
    ),
  );
  for (const [k, label] of Object.entries(macros)) {
    const name = label + (k === "kcal" ? " (kcal)" : " (g)");
    const t = input(s.targets?.[k] || "", name, "number");
    t.min = 0;
    t.step = "any";
    fields[k] = t;
    body.append(field(name, t));
  }
  foot.append(
    btn(
      "Tallenna tavoitteet",
      () => {
        const values = {};
        for (const [k, t] of Object.entries(fields)) {
          check(!t.validity.badInput, "Tarkista luku.");
          if (t.value) {
            check(+t.value > 0 && +t.value <= 100000, "Tarkista tavoite.");
            values[k] = +t.value;
          }
        }
        s.targets = values;
        close();
        return changed("Tavoitteet tallennettu");
      },
      "primary",
    ),
  );
}
