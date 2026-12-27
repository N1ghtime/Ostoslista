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
  available,
  price,
  sale,
  net,
  indexProducts,
  rank,
  prefKey,
  suggest,
  productRow,
  required,
  purchase,
  totals,
  reviewSources,
  updateReviewed,
  nutrition,
  basket,
} from "./shop.mjs";
import { zipSources, purchaseHistory } from "./history.mjs";
import {
  check,
  blankList,
  initial,
  database,
  catalogue,
  exportCatalogue,
  readBackup,
  merge,
  backup,
  nativeBackup,
  validate,
} from "./data.mjs";
import { recognize, installOcr, diagnostics } from "./device.mjs";
const main = document.querySelector("main"),
  nav = document.querySelector("nav"),
  camera = document.querySelector("#camera");
let db,
  s,
  c,
  map,
  index,
  tab = 0,
  update,
  unsaved = false;
const current = () => s.lists[s.current],
  clone = structuredClone;
const when = () => new Date().toISOString().replaceAll(":", "-");
function reindex() {
  index = indexProducts(c.products);
  map = new Map(index.map(({ p }) => [p.sokId, p]));
}
function save() {
  unsaved = true;
  const snap = clone(validate(s));
  return db
    .put({ state: snap })
    .then(() => {
      unsaved = false;
    })
    .catch(() => {
      unsaved = true;
      flash("Tallennus epäonnistui. Vie varmuuskopio ennen sulkemista.");
    });
}
async function changed(msg) {
  await save();
  render();
  if (msg) flash(msg);
}
async function start() {
  try {
    db = await database();
    s = (await db.get("state")) || initial();
    c =
      (await db.get("catalogue")) ||
      (await (await fetch("./starter.txt")).json());
    validate(s);
    reindex();
    render();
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
      warning("Selainmuisti ei ole käytettävissä. " + e.message),
      btn("Yritä uudelleen", () => location.reload()),
    );
  }
}
function render() {
  nav.replaceChildren(
    ...["Ostoslista", "Omat ryhmät", "Asetukset"].map((t, i) =>
      btn(
        t,
        () => {
          tab = i;
          render();
          scrollTo(0, 0);
        },
        tab === i ? "active" : "",
        ["list", "groups", "settings"][i],
      ),
    ),
  );
  main.replaceChildren([shopping, groups, settings][tab]());
  if (unsaved)
    main.prepend(
      warning("Tallennus kesken tai tila loppui. Vie varmuuskopio."),
    );
  if (update)
    main.prepend(
      btn("Päivitä sovellus", () => {
        if (!unsaved) {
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
    a ? fmt(a.cents / 100) + " € · " + a.observed.slice(0, 10) : "",
    a?.unitCents ? fmt(a.unitCents / 100) + " €/" + a.basis : "",
    sale(a) ? "Tarjous · " + a.terms : "",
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
function picker({ term = "", row, onPick, multi = false }) {
  const { d, body, close, foot } = modal(
    row ? "Vaihda tuote" : "Lisää tuotteita",
  );
  d.classList.add("picker");
  const viewport = window.visualViewport;
  if (viewport) {
    // Some mobile keyboards shrink only the visual viewport.
    const fit = () => {
      d.style.setProperty("--visible", viewport.height + "px");
      d.style.setProperty("--offset", viewport.offsetTop + "px");
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    d.addEventListener(
      "close",
      () => {
        viewport.removeEventListener("resize", fit);
        viewport.removeEventListener("scroll", fit);
      },
      { once: true },
    );
  }
  const q = productSearch(term),
    results = div("results"),
    filter = { claims: [] };
  let initial = !!row,
    remember = false,
    limit = 40;
  const filters = el(
    "details",
    "",
    el("summary", "", "Suodattimet"),
    div(
      "stack tight",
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
  const bar = div(
    "picker-tools stack tight",
    div(
      "search",
      icon("search"),
      q,
      tool("close", "Tyhjennä haku", () => {
        q.value = "";
        q.oninput();
        q.focus();
      }),
    ),
    filters,
  );
  if (row)
    bar.append(
      checkBox("Muista valinta · " + row.term, false, (v) => (remember = v)),
    );
  body.append(bar, results);
  foot.append(btn("Valmis", close, "primary full"));
  function refresh() {
    const pref =
      initial &&
      ((row.ean && index.find((e) => e.p.ean === row.ean)?.p.sokId) ||
        s.preferences[prefKey(term)] ||
        s.preferences[lower(term)]);
    let list = rank(index, q.value, {
      filter,
      store: s.store,
      pref,
      recipe: initial,
      row,
      limit: limit + 1,
    });
    const none = !list.length;
    if (none)
      list = rank(index, "", { filter, store: s.store, limit: limit + 1 });
    results.replaceChildren(
      note(
        none
          ? "Ei osumia. Kokeile toista hakua tai selaa luetteloa."
          : q.value
            ? "Osuvimmat ensin"
            : "Tuoteluettelo",
      ),
    );
    for (const p of list.slice(0, limit)) {
      const box = div("row");
      const pick = async (n) => {
        await onPick(p, n);
        if (remember && term.trim()) {
          s.preferences[prefKey(term)] = p.sokId;
          await save();
        }
        if (!multi) close();
        else {
          refresh();
          flash("Lisätty · " + p.name + " × " + n);
        }
      };
      const chooseRow = () => {
        if (!multi) return pick(1);
        let n = 1,
          start;
        const controls = split(
          btn("Peru", refresh, "danger"),
          step(n, (v) => (n = v)),
          btn("Lisää", () => pick(n), "primary"),
        );
        box.append(controls);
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
        packLabel(p),
        () => {
          if (box.children.length === 1) return chooseRow();
        },
        icon(multi ? "plus" : "next"),
      );
      box.append(b);
      results.append(box);
    }
    if (list.length > limit)
      results.append(
        btn("Näytä lisää", () => {
          limit += 40;
          refresh();
        }),
      );
  }
  q.oninput = () => {
    initial = false;
    limit = 40;
    results.scrollTop = 0;
    refresh();
  };
  refresh();
  if (!row) q.focus();
}
function add(r) {
  const l = current(),
    old = l.items.find((e) => e.id === r.id && e.id && e.explicit);
  if (old && old.count + r.count <= 999) old.count += r.count;
  else l.items.push(r);
  return changed();
}
function search() {
  const q = productSearch("");
  q.onclick = () =>
    picker({
      term: q.value,
      multi: true,
      onPick: (p, n) => add(productRow(p, n)),
    });
  q.oninput = () => {
    q.onclick();
    q.value = "";
  };
  return div(
    "search",
    icon("search"),
    q,
    tool("plus", "Lisää tuotteita", q.onclick),
  );
}
function shopping() {
  const l = current(),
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
            p ? p.pack : "Valitse tuote",
            () =>
              picker({
                term: r.term,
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
          l.items.splice(i, 1);
          return changed();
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
            g.icon,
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
          l.groups.splice(i, 1);
          return changed();
        }),
      ),
    ),
  );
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
      ),
    );
  }
  const left = panel(
    split(
      div("grow", heading("S-ryhmä", l.title)),
      tool("edit", "Hallitse listoja", manageLists),
    ),
    search(),
    rows,
  );
  const total = cart.lines.reduce((a, v) => a + v.count, 0);
  const prices = cart.lines.map(
    (v) => price(map.get(v.id), s.store)?.cents * v.count,
  );
  const right = stack(
    div(
      "panel stack soft",
      title("Ostokset"),
      split(note("Tuotteita"), bold(cart.lines.length + " erilaista")),
      split(note("Pakkauksia"), bold(total + " kpl")),
      prices.length > 0 &&
        prices.every(Number.isFinite) &&
        note("Arvio " + fmt(prices.reduce((a, v) => a + v, 0) / 100) + " €"),
      cart.pending.length > 0 &&
        warning(cart.pending.length + " riviä odottaa valintaa"),
      btn("Tarkista ostokset", preview, "primary", "cart"),
    ),
    panel(
      title("Omat ryhmät"),
      ...s.templates
        .slice(0, 4)
        .map((g, i) =>
          tile(
            g.icon,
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
  return div("layout", left, right);
}
function manageLists() {
  const { body, close } = modal("Omat listat"),
    name = input(current().title, "Listan nimi");
  body.append(
    name,
    actions(
      btn("Nimeä uudelleen", () => {
        check(name.value.trim());
        current().title = name.value.trim();
        close();
        return changed();
      }),
      btn(
        "Uusi lista",
        () => {
          s.lists.unshift(blankList());
          s.current = 0;
          close();
          return changed();
        },
        "primary",
      ),
    ),
  );
  s.lists.forEach((l, i) =>
    body.append(
      tile(
        icon("list"),
        l.title,
        l.items.length + l.groups.length + " riviä",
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
    for (const v of cart.lines) {
      body.append(
        split(
          div("grow", bold(v.name), note(v.count + " kpl")),
          btn(
            "Muokkaa",
            () => editLine(reviewSources(list, map, v.id), v.count),
            "tint",
          ),
        ),
      );
    }
    if (!cart.lines.length && !cart.pending.length)
      body.append(note("Ei ostettavia tuotteita."));
    if (cart.lines.length && !cart.pending.length) {
      try {
        foot.append(
          link(
            "Avaa S-kaupassa",
            await basket(cart, map),
            "button primary full",
          ),
        );
      } catch (e) {
        foot.append(warning(e.message));
      }
    }
  }
  function editLine(sources, originalCount) {
    const editor = modal("Muokkaa tuotetta");
    const { row, group } = sources[0];
    const original = map.get(row.id);
    let product = original,
      count = originalCount;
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
            term: product?.name || row.term,
            row,
            onPick: (p) => {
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
    heading("Ruokalista", "Omat ryhmät"),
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
  s.templates.forEach((g, i) =>
    area.append(
      div(
        "box line",
        div(
          "grow",
          tile(
            g.icon,
            g.name,
            (g.draft ? "Luonnos · " : "") +
              g.servings +
              " annosta · " +
              g.parts.length +
              " ainesta",
            () => edit(g, "template", i),
            icon("edit"),
          ),
        ),
        btn("Lisää", () => addCopy(g), "tint", "plus"),
      ),
    ),
  );
  return area;
}
function addCopy(g) {
  const copy = clone(g);
  if (copy.draft) {
    edit(g, "template", s.templates.indexOf(g));
    return;
  }
  current().groups.push(copy);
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
  let yieldText = "";
  const fill = (r) => {
    name.value = r.name;
    text.value = r.text;
    yieldText = r.yieldText;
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
        confirm(
          "Resepti on jo tallennettu. Avaa se? Valitse Peruuta, jos haluat tehdä kopion.",
        )
      ) {
        close();
        return edit(s.templates[old], "template", old);
      }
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
        if (!d.open || u !== url.value) return;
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
    field("Nimi", name),
    field("Annoksia lähteessä", portion),
    field("Liitä ainekset", text),
    btn("Vie aineslista tiedostoon", () => {
      readLines(text.value);
      const data = {
        version: 1,
        url: url.value ? open() : "",
        name: name.value.trim() || "Resepti",
        text: text.value,
        yieldText: portion.value || yieldText,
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
        for (const r of parts) suggest(r, index, s.preferences, s.store);
        const g = {
          name: name.value.trim() || "Uusi resepti",
          icon: "🍝",
          url: url.value ? open() : "",
          yieldText,
          parts,
          base,
          servings: base,
          batches: 1,
        };
        close();
        edit(g);
      },
      "primary full",
    ),
  );
}
camera.append(icon("camera"));
start();
function edit(original, mode = "new", idx = -1) {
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
  const { body, foot, close } = modal(
    mode === "copy" ? "Muokkaa listalla" : "Muokkaa ryhmää",
  );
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
  const options = Object.fromEntries([g.icon, ...icons].map((i) => [i, i]));
  const refresh = () => {
    rows.replaceChildren();
    const pending = (r) => r.status === "buy" && !purchase(r, g, map.get(r.id));
    const n = g.parts.filter(pending).length,
      nu = nutrition(g, map);
    summary.replaceChildren(
      note(
        g.parts.length +
          " ainesta · " +
          n +
          " tarkistettavaa · " +
          g.servings * g.batches +
          " annosta",
      ),
      note(
        nu.known === 0 && nu.energy === 0
          ? "Ravintoarvot puuttuvat"
          : "Proteiinia " +
              fmt(nu.protein / (g.servings * g.batches)) +
              " g (" +
              nu.known +
              "/" +
              nu.foods +
              ") · " +
              fmt(nu.kcal / (g.servings * g.batches)) +
              " kcal (" +
              nu.energy +
              "/" +
              nu.foods +
              ") / annos" +
              (nu.known < nu.foods || nu.energy < nu.foods
                ? " · osittainen arvio"
                : ""),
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
          onPick: (newP) => {
            r.id = newP.sokId;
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
      if (r.status !== "omit") {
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
                suggest(updated, index, s.preferences, s.store);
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
          suggest(r, index, s.preferences, s.store);
          g.parts.push(r);
          refresh();
        }
      }),
    ),
  );
  function commit(draft, addNow = false) {
    g.name = name.value.trim();
    check(g.name && g.parts.length, "Lisää nimi ja vähintään yksi aines.");
    g.draft = draft;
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
          () => {
            if (confirm("Poistetaanko ryhmä?")) {
              s.templates.splice(idx, 1);
              close();
              return changed();
            }
          },
          "danger",
        ),
      );
  }
  refresh();
}
function settings() {
  const stores = [
    ...new Set(c.products.flatMap((p) => p.prices?.map((a) => a.store) || [])),
  ];
  const importFile = () =>
    choose(".json,application/json", async (file) => {
      check(file.size < 134217728);
      const updated = await catalogue(await file.text(), c);
      if (
        !confirm(
          "Ota käyttöön " +
            updated.products.length +
            " tuotetta? Nykyinen luettelo tallennetaan palautusta varten.",
        )
      )
        return;
      await db.put({ previousCatalogue: c, catalogue: updated });
      c = updated;
      reindex();
      render();
      flash("Luettelo päivitetty");
    });
  const undo = async () => {
    const old = await db.get("previousCatalogue");
    check(old, "Ei edellistä luetteloa.");
    if (confirm("Palautetaanko edellinen luettelo?")) {
      await db.put({ previousCatalogue: c, catalogue: old });
      c = old;
      reindex();
      render();
    }
  };
  const buttons = actions(
    btn(
      "Vie varmuuskopio",
      async () =>
        saveBlob(await backup(s), "Ostoslista-" + when() + ".ostosweb"),
      "primary",
    ),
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
    btn("Vie puhelinsovellukseen", async () => {
      if (
        confirm(
          "Vienti sisältää listat ja kuvat. Vanhat sovellusversiot ohittavat reseptin lisätiedot. Yhteensopimattomat määrät siirtyvät tekstinä.",
        )
      )
        saveBlob(
          await nativeBackup(s, map),
          "Ostoslista-" + when() + ".ostoslista",
        );
    }),
  );
  return stack(
    heading("Ostoslista", "Asetukset"),
    div(
      "layout",
      stack(
        panel(
          title("Tuoteluettelo"),
          note("Kaupparyhmä · S-ryhmä"),
          bold(index.length + " valittavaa tuotetta"),
          field(
            "Myymälä",
            select(
              Object.fromEntries([
                ["", "Valitse myymälä"],
                ...stores.map((k) => [k, k]),
              ]),
              s.store,
              (v) => {
                s.store = v;
                return changed();
              },
            ),
          ),
          actions(
            btn("Tuo luettelo", importFile),
            btn("Vie luettelo", async () =>
              saveBlob(new Blob([await exportCatalogue(c)]), "luettelo.json"),
            ),
            btn("Edellinen luettelo", undo),
            btn("Uusi tuote", manualProduct),
          ),
        ),
        panel(
          title("Varmuuskopiot"),
          note(
            "Selainvarmuuskopio sisältää kaikki omat listat, kuvat, ryhmät ja valinnat. Vie tuoteluettelo erikseen. Säilytä tiedostot yksityisesti.",
          ),
          buttons,
        ),
        panel(
          title("Ostohistoria"),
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
                    note(
                      "Valitse yksi lähde. Raporteissa voi olla samoja ostoksia.",
                    ),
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
        ),
      ),
      stack(
        panel(
          title("Tämän laitteen tiedot"),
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
        ),
        panel(
          title("Muistetut valinnat"),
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
                    delete s[k][a];
                    return changed();
                  }),
                ),
              ),
            ),
          ),
        ),
        panel(
          title("Käsialantunnistus"),
          note(
            "Kuva käsitellään paikallisesti. Lataa mallit ennen käyttöä ilman verkkoa.",
          ),
          btn("Valmistele tunnistus", installOcr),
        ),
      ),
    ),
  );
}
function manualProduct() {
  const { body, foot, close } = modal("Uusi tuote"),
    name = input("", "Nimi"),
    pack = input("", "Esim. 500 g"),
    id = input("", "SOK-tunnus"),
    url = input("", "S-kaupat-tuotelinkki");
  body.append(
    name,
    pack,
    id,
    url,
    note(
      "Tarkista SOK-tunnus ennen tallennusta. EAN ei kelpaa siirtotunnukseksi.",
    ),
  );
  foot.append(
    btn(
      "Tallenna",
      async () => {
        check(
          !c.products.some((p) => p.sokId === id.value),
          "Tunnus on jo käytössä.",
        );
        const row = {
          sokId: id.value,
          name: name.value.trim(),
          pack: pack.value.trim(),
        };
        if (url.value) {
          const u = new URL(url.value);
          check(
            u.origin === "https://www.s-kaupat.fi" &&
              u.pathname.startsWith("/tuote/"),
          );
          const ean = u.pathname.match(/\/(\d{8,14})\/?$/)?.[1];
          if (ean) row.ean = ean;
        }
        const updated = await catalogue(
          JSON.stringify({ version: 1, products: [row] }),
          c,
        );
        await db.put({ catalogue: updated });
        c = updated;
        reindex();
        close();
        render();
      },
      "primary",
    ),
  );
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
        " listaa",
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
          if (mode === "replace" && !confirm("Korvataanko nykyiset tiedot?"))
            return;
          const state = merge(s, incoming, mode);
          await db.put({ previous: s, state });
          s = state;
          close();
          render();
          flash("Varmuuskopio palautettu");
        },
        mode === "replace" ? "danger" : "",
      ),
    );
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
    filtered = rows.filter((r) => lower(r.name).includes(lower(q.value)));
    results.replaceChildren();
    foot.prepend(more);
    show();
  };
  body.append(
    q,
    count,
    note(
      "Ostokerrat eivät muuta lisättävää määrää. Tarkista painotuotteet erikseen.",
    ),
    results,
  );
  const more = btn("Näytä lisää", show);
  function show() {
    updateCount();
    for (const r of filtered.slice(offset, offset + 60)) {
      const label =
        r.name +
        (r.frequency ? " · " + r.frequency + " ostoa" : "") +
        (r.weight ? " · painotuote" : "");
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
      btn(
        "Tallenna valitut",
        () => {
          s.history = [
            ...new Map(
              [...s.history, ...selected].map((r) => [
                r.ean || lower(r.name),
                r,
              ]),
            ).values(),
          ];
          close();
          return changed();
        },
        "primary",
      ),
    );
  show();
}
camera.onclick = () => {
  const { body, close } = modal("Lue ostoslista");
  async function scan(file) {
    close();
    await recognize(file, s, index, map, (rows) => {
      current().items.push(...rows);
      tab = 0;
      return changed();
    });
  }
  body.append(
    btn("Ota kuva", () => choose("image/*", scan, true), "primary", "camera"),
    btn("Valitse kuva tai kuvakaappaus", () => choose("image/*", scan)),
    note("Kuvaa ei lähetetä verkkoon."),
  );
};
