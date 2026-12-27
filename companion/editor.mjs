import {
  modal,
  input,
  btn,
  field,
  stack,
  split,
  actions,
  el,
  choose,
  note,
  select,
  checkBox,
  div,
  tile,
  icon,
  bold,
  link,
} from "./ui.mjs";
import { catalogue, check, exportCatalogue } from "./data.mjs";
import { price, lower, net } from "./shop.mjs";
import { inspectProducts } from "./personal.mjs";

export function imageEditor(initial, label) {
  let value = initial;
  const pic = div("pic");
  function show() {
    pic.replaceChildren();
    if (value) {
      const img = el("img");
      img.alt = label;
      img.src = value;
      pic.append(img);
    } else pic.append(icon("camera"));
  }
  show();
  const element = actions(
    pic,
    btn(label, () =>
      choose("image/png,image/jpeg,image/webp", async (file) => {
        check(file.size <= 16000000, "Valitse alle 16 Mt kuva.");
        const bitmap = await createImageBitmap(file),
          canvas = el("canvas");
        const zoom = Math.min(1, 240 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * zoom));
        canvas.height = Math.max(1, Math.round(bitmap.height * zoom));
        canvas
          .getContext("2d")
          .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        value = canvas.toDataURL("image/jpeg", 0.76);
        show();
      }),
    ),
    btn(
      "Poista kuva",
      () => {
        value = undefined;
        show();
      },
      "plain",
    ),
  );
  return { element, value: () => value };
}
export function editProduct(seed, existing, c, store, commit) {
  const { body, foot, close } = modal(
    existing ? "Muokkaa tuotetta" : "Uusi tuote",
  );
  const { observation, ...p } = structuredClone(seed),
    d = p.details || {};
  const photo = imageEditor(p.imageRef, "Valitse tuotekuva");
  const text = (label, value, type = "text") => {
    const i = input(value ?? "", label, type);
    body.append(field(label, i));
    return i;
  };
  const name = text("Tuotenimi", p.name),
    pack = text("Pakkaus", p.pack),
    id = text("SOK-tunnus", p.sokId),
    ean = text("EAN", p.ean),
    url = text("S-kaupat-tuotelinkki", "", "url");
  id.readOnly = !!existing;
  body.append(
    note("Tarkista tuotetunnus ja hinta. Viivakoodi ei ole SOK-tunnus."),
    photo.element,
  );
  const active = checkBox(
    "Käytössä",
    p.active !== false,
    (v) => (p.active = v),
  );
  body.append(active);
  const shop = text(
    "Myymälä",
    observation?.store || store || p.prices?.[0]?.store,
  );
  const a = price(p, shop.value);
  const amount = text(
    "Hinta €",
    observation ? observation.cents / 100 : a ? a.cents / 100 : "",
    "number",
  );
  amount.step = "0.01";
  const date = text(
    "Hintapäivä",
    a && !observation
      ? a.observed.slice(0, 10)
      : new Date().toISOString().slice(0, 10),
    "date",
  );
  shop.oninput = () => {
    const v = price(p, shop.value.trim());
    amount.value = v ? v.cents / 100 : "";
    date.value = v
      ? v.observed.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  };
  const origin = text("Alkuperämaa (esim. FI)", d.origins?.join(", "));
  const claims = new Set(d.claims || []);
  body.append(
    actions(
      ...["G", "L", "M", "V"].map((k) =>
        checkBox(k, claims.has(k), (v) =>
          v ? claims.add(k) : claims.delete(k),
        ),
      ),
      checkBox("Luomu", d.organic, (v) => (d.organic = v)),
    ),
  );
  body.append(
    note(
      "Merkitse vain pakkauksesta vahvistettu tieto. Ravintoarvot annetaan 100 g tai 100 ml kohti.",
    ),
  );
  const size = net(p),
    weight = text(
      "Nettomäärä",
      size?.unit !== "kpl" ? size?.amount : "",
      "number",
    );
  const unit = select(
    { g: "g", ml: "ml" },
    d.measure || size?.unit || "g",
    () => {},
  );
  if (!unit.value) unit.value = "g";
  body.append(field("Yksikkö", unit));
  const nutrients = {};
  for (const [key, t] of Object.entries({
    kcal: "Energia (kcal)",
    protein: "Proteiini (g)",
    carbohydrate: "Hiilihydraatit (g)",
    fat: "Rasva (g)",
    salt: "Suola (g)",
  })) {
    const i = text(
      t,
      d.nutrition?.state === "asSold" ? d.nutrition[key] : "",
      "number",
    );
    i.step = "any";
    nutrients[key] = i;
  }
  foot.append(
    btn(
      "Tallenna",
      async () => {
        if (url.value) {
          const u = new URL(url.value),
            code = u.pathname.match(/^\/tuote\/[^/]+\/(\d{8,14})\/?$/)?.[1];
          check(
            u.origin === "https://www.s-kaupat.fi" &&
              code &&
              (!ean.value || ean.value === code),
            "Tuotelinkki ja EAN eivät täsmää.",
          );
          ean.value = code;
        }
        Object.assign(p, {
          name: name.value.trim(),
          pack: pack.value.trim(),
          sokId: id.value.trim(),
          imageRef: photo.value(),
          ean: ean.value.trim() || undefined,
        });
        delete p.picture;
        check(
          p.sokId !== p.ean &&
            !c.products.some((x) => x !== existing && x.sokId === p.sokId),
          "Tarkista SOK-tunnus. Se ei saa olla EAN tai jo käytössä.",
        );
        d.origins = origin.value
          ? origin.value
              .toUpperCase()
              .split(",")
              .map((k) => k.trim())
          : [];
        if (claims.size || d.claims || d.organic !== undefined) {
          d.claims = [...claims];
          d.declarationSource = d.declarationSource || "Pakkaus";
        }
        if (weight.value) {
          d.net = +weight.value;
          d.measure = unit.value;
        } else {
          delete d.net;
          delete d.measure;
        }
        const values = Object.entries(nutrients).filter(
          ([, i]) => i.value !== "",
        );
        if (values.length) {
          check(d.net, "Anna nettomäärä ravintoarvoja varten.");
          const n = d.nutrition?.state === "asSold" ? d.nutrition : {};
          for (const k in nutrients) delete n[k];
          d.nutrition = {
            ...n,
            basis: d.measure,
            state: "asSold",
            ...Object.fromEntries(values.map(([k, i]) => [k, +i.value])),
          };
        } else if (d.nutrition?.state === "asSold") delete d.nutrition;
        p.details = d;
        const key = shop.value.trim(),
          old = price(p, key);
        if (amount.value) {
          check(
            key && +amount.value > 0 && date.value,
            "Tarkista myymälä, hinnan päivä ja hinta.",
          );
          const cents = Math.round(+amount.value * 100);
          if (
            cents !== old?.cents ||
            date.value !== old.observed.slice(0, 10) ||
            d.net !== existing?.details?.net ||
            d.measure !== existing?.details?.measure
          ) {
            const quote = {
              store: key,
              currency: "EUR",
              cents,
              observed: new Date(date.value).toISOString(),
            };
            if (d.net)
              Object.assign(quote, {
                unitCents: Math.round((cents * 1000) / d.net),
                basis: d.measure === "ml" ? "l" : "kg",
              });
            p.prices = [
              ...(p.prices || []).filter((v) => v.store !== key),
              quote,
            ];
          }
        } else if (old) p.prices = p.prices.filter((v) => v.store !== key);
        const clean = (
          await catalogue(await exportCatalogue({ products: [p] }))
        ).products[0];
        const products = existing
          ? c.products.map((x) => (x === existing ? clean : x))
          : [...c.products, clean];
        check(products.length <= 100000);
        await commit({ products }, clean);
        close();
      },
      "primary full",
    ),
  );
}
export function audit(getCatalogue, store, edit) {
  const { body } = modal("Huolla luetteloa"),
    q = input("", "Hae nimi, EAN tai tunnus", "search"),
    rows = stack(),
    total = note("");
  let limit = 30,
    mode = "all";
  function refresh() {
    const { products } = getCatalogue();
    const filters = inspectProducts(products, store);
    const hits = products.filter(
      (p) =>
        filters[mode](p) &&
        lower([p.name, p.ean, p.sokId].join(" ")).includes(lower(q.value)),
    );
    total.textContent = hits.length + " / " + products.length + " tuotetta";
    rows.replaceChildren();
    for (const p of hits.slice(0, limit))
      rows.append(
        tile(
          icon("edit"),
          p.name,
          [
            p.pack,
            p.ean,
            p.active === false ? "Poistettu käytöstä" : "",
            price(p, store)?.observed.slice(0, 10),
          ]
            .filter(Boolean)
            .join(" · "),
          () => edit(p, p, refresh),
        ),
      );
    if (hits.length > limit)
      rows.append(
        btn("Näytä lisää", () => {
          limit += 30;
          refresh();
        }),
      );
  }
  q.oninput = () => {
    limit = 30;
    refresh();
  };
  body.append(
    q,
    select(
      {
        all: "Kaikki tuotteet",
        missing: "Viivakoodi puuttuu",
        duplicates: "Päällekkäiset EAN-koodit",
        stale: "Hinta puuttuu tai yli 30 päivää",
        incomplete: "Kuva, koko tai ravintoarvot puuttuvat",
        inactive: "Ei valittavissa",
      },
      mode,
      (v) => {
        mode = v;
        limit = 30;
        refresh();
      },
    ),
    total,
    note(
      "Paikallinen muokkaus aloittaa uuden luetteloversion. Vie kopio ennen koko luettelon vaihtamista.",
    ),
    rows,
  );
  refresh();
}
