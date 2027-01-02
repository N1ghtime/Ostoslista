import { ask } from "./ui.mjs";
import { check, backup } from "./data.mjs";
import {
  btn,
  el,
  field,
  input,
  bold,
  div,
  actions,
  split,
  note,
  warning,
  modal,
  checkBox,
  flash,
  saveBlob,
  tool,
} from "./ui.mjs";
import { defaults } from "./family-data.mjs";
import { parseInvitation } from "./family-wire.mjs";
import { describe } from "./family-sync.mjs";
const scopes = {
  meals: "Ateriat, ryhmät ja viikkosuunnitelmat",
  pantry: "Kotivarasto",
  choices: "Suosikit, tuotevalinnat, sanakirja ja pakkauskoot",
  catalog: "Tuoteluettelo ja tuotekuvat",
  history: "Ostohistoria ja omat tuoteyhdistelmät",
};
const format = (t) =>
  new Date(t).toLocaleString("fi", { dateStyle: "short", timeStyle: "short" });
const live = location.origin === "https://n1ghtime.github.io";
function label(f) {
  if (!f.config) return "Perhe ja synkronointi";
  if (f.ending) return "Yhteyttä poistetaan…";
  if (f.revoked) return "Laitteen yhteys poistettu";
  if (!navigator.onLine) return "Ei verkkoyhteyttä · tallennettu laitteelle";
  if (f.error || f.catError) return f.error || f.catError;
  if (f.progress)
    return f.progress.action + " · " + f.progress.n + " / " + f.progress.total;
  if (f.transferring || f.catDirty) return "Luettelo päivittyy";
  return f.status;
}
export function displaySync(f) {
  const text = label(f);
  const button = document.querySelector("#family-status");
  if (button) {
    button.hidden = !f.config;
    button.title = text;
    button.setAttribute("aria-label", "Perhe ja synkronointi · " + text);
    button.dataset.state =
      f.revoked || f.error || f.catError
        ? "error"
        : !navigator.onLine
          ? "offline"
          : text === "Ajan tasalla"
            ? "ready"
            : "busy";
  }
  for (const s of document.querySelectorAll(".family-state"))
    s.textContent = text;
  for (const el of document.querySelectorAll(".family-time"))
    el.textContent = f.stamp ? "Viimeisin tarkistus " + format(f.stamp) : "";
  for (const view of document.querySelectorAll(".family-roster"))
    view.update?.();
}
async function qr(url) {
  const { default: qrcode } = await import("./qrcode.mjs"),
    q = qrcode(0, "M");
  q.addData(url);
  q.make();
  const n = q.getModuleCount(),
    canvas = el("canvas", "family-qr"),
    ctx = canvas.getContext("2d");
  canvas.width = canvas.height = (n + 8) * 6;
  canvas.setAttribute("aria-label", "Perhekutsu");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "black";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (q.isDark(y, x)) ctx.fillRect(6 * (x + 4), 6 * (y + 4), 6, 6);
  return canvas;
}
async function invitation(f) {
  const url = await f.invite();
  const { body, foot, close } = modal("Kutsu perheenjäsen");
  const link = input(url, "Perhekutsu");
  link.readOnly = true;
  link.onfocus = () => link.select();
  const code = input(url.split("#perhe=")[1], "Liittymiskoodi");
  code.readOnly = true;
  code.onfocus = () => code.select();
  body.append(
    bold("Yksi kutsu yhdelle laitteelle"),
    note(
      "Voimassa 15 minuuttia. Uusi kutsu korvaa edellisen. Linkin saaja voi liittyä perheeseen. Lähetä se yksityisesti.",
    ),
    await qr(url),
    field("Kutsulinkki", link),
    actions(
      btn(
        "Kopioi kutsu",
        async () => {
          await navigator.clipboard.writeText(url);
          flash("Kutsu kopioitu");
        },
        "primary",
      ),
      navigator.share &&
        btn("Lähetä kutsu", () =>
          navigator.share({ url, title: "Ostoslista" }),
        ),
    ),
    el("details", "", el("summary", "", "Liittymiskoodi"), code),
  );
  foot.append(
    btn("Peru kutsu", async () => {
      await f.wire.api("cancel");
      close();
    }),
    btn("Valmis", close),
  );
}
function setup(f, joining, url = "") {
  const { body, foot, close, d } = modal(
    joining ? "Liity perheeseen" : "Luo perhe",
  );
  const name = input("Oma perhe", "Perheen nimi"),
    device = input(
      matchMedia("(pointer:coarse)").matches ? "Puhelin" : "Tietokone",
      "Laitteen nimi",
    ),
    code = input(url, "Kutsulinkki tai liittymiskoodi", "textarea");
  name.maxLength = 60;
  device.maxLength = 40;
  const scope = { ...defaults };
  let mergeLocal = false;
  body.append(
    joining ? field("Kutsu", code) : field("Perheen nimi", name),
    field("Laitteen nimi", device),
  );
  if (joining)
    body.append(
      warning(
        "Perheen listat, lista-arkisto ja valitut tiedot otetaan käyttöön tällä laitteella. Myös tuotevalikoima voi vaihtua. Nykyinen tilanne tallennetaan paikallisesti.",
      ),
      checkBox(
        "Yhdistä myös omat listat, lista-arkisto ja valitut tiedot perheeseen",
        false,
        (v) => (mergeLocal = v),
      ),
      note(
        "Jos yhdistät, myös omat aiemmat tietosi voivat siirtyä perheelle, mukaan lukien ostohistoria, jos se on jaossa. Jaettu luettelo korvaa laitteen luettelon. Aiemmat yksittäiset jaot palautetaan perheestä poistuttaessa.",
      ),
    );
  else
    body.append(
      bold("Kaikki listat, lista-arkisto ja noutomyymälä"),
      ...Object.entries(scopes).map(([k, title]) =>
        checkBox(title, scope[k], (v) => (scope[k] = v)),
      ),
    );
  if (f.legacy().length)
    body.append(
      warning(
        "Yksittäisten listojen jaot keskeytetään tällä laitteella perhetilan ajaksi. Aiempi tila palautuu kun poistut perheestä.",
      ),
    );
  body.append(
    note(
      "Kaikki jäsenet voivat muokata jaettuja tietoja. Sisältö salataan selaimessa ja säilytetään Cloudflaressa, kunnes ylläpitäjä poistaa perheen. Listakuvat, käsialanäytteet ja ulkoasu pysyvät tällä laitteella.",
    ),
  );
  const go = btn(
    joining ? "Yhdistä laite" : "Aloita synkronointi",
    async () => {
      const invite = joining ? parseInvitation(code.value) : null;
      if (
        !(await ask(
          joining
            ? "Luotatko kutsun lähettäjään? Perheen valitsemat tiedot ja tulevat muutokset synkronoidaan molempiin suuntiin."
            : "Jaa valitut tiedot ja kaikki listat perheeseen?",
        ))
      )
        return;
      go.disabled = true;
      d.guard = async () => false;
      try {
        await f.activate(name.value, device.value, scope, invite, mergeLocal);
        close();
        familyDialog(f);
      } catch (e) {
        flash(describe(e));
      } finally {
        go.disabled = false;
        d.guard = null;
      }
    },
    "primary",
  );
  foot.append(go);
}
export function familyDialog(f, url = "") {
  if (!live) {
    flash("Avaa perhejakoon n1ghtime.github.io/Ostoslista/");
    return;
  }
  if (url && !f.config) return setup(f, true, url);
  const { body, foot, close, d } = modal("Perhe ja synkronointi");
  d.classList.add("family-dialog");
  if (!f.config) {
    body.append(
      bold("Yksi perhe, yhteiset ostokset"),
      note(
        "Luo perhe ensin laitteella, jonka luetteloa haluat käyttää. Kutsu muut laitteet yksitellen linkillä tai QR-koodilla.",
      ),
      btn(
        "Luo uusi perhe",
        () => {
          close();
          setup(f, false);
        },
        "primary",
      ),
      btn("Liity perheeseen", () => {
        close();
        setup(f, true);
      }),
    );
    return;
  }
  const config = f.config;
  if (url) body.append(warning("Laite on jo liitetty perheeseen."));
  const name = input(config.name, "Laitteen nimi");
  name.maxLength = 40;
  const roster = div("family-roster stack tight"),
    activity = div("stack tight");
  let last;
  roster.update = () => {
    if (last === f.members) return;
    last = f.members;
    roster.replaceChildren(
      ...f.members.map((member) =>
        split(
          bold(
            member.name +
              (member.device === config.device ? " · tämä laite" : "") +
              (member.admin ? " · ylläpitäjä" : ""),
          ),
          config.admin &&
            !member.admin &&
            btn(
              "Poista laite",
              async () => {
                if (
                  !(await ask(
                    "Katkaistaanko laitteen " +
                      member.name +
                      " yhteys? Aiemmat tiedot säilyvät laitteella.",
                  ))
                )
                  return;
                await f.wire.api("remove", { device: member.device });
                f.log("Laite poistettu");
                await f.db.put({ familyLog: f.events });
                f.schedule(0);
              },
              "danger",
            ),
        ),
      ),
    );
  };
  let restore = false;
  const log = el(
    "details",
    "",
    el("summary", "", "Synkronointihistoria"),
    activity,
  );
  log.ontoggle = () =>
    activity.replaceChildren(
      ...f.events.map((e) => note(format(e.time) + " · " + e.msg)),
    );
  body.append(
    div(
      "setup-card stack tight",
      bold(f.base.name),
      el("p", "family-state", label(f)),
      el("small", "family-time"),
    ),
    btn(
      "Päivitä nyt",
      () => {
        f.retryCat = 0;
        return f.sync();
      },
      "tint",
    ),
    bold("Laitteet"),
    roster,
    ...(config.admin
      ? [btn("Kutsu perheenjäsen", () => invitation(f), "primary", "plus")]
      : []),
    el(
      "details",
      "",
      el("summary", "", "Oman laitteen nimi"),
      field("Nimi", name),
      btn("Tallenna nimi", async () => {
        await f.rename(name.value);
        flash("Nimi päivitetty");
      }),
    ),
    el(
      "details",
      "",
      el("summary", "", "Jaettavat tiedot"),
      note("Listat, lista-arkisto ja noutomyymälä"),
      ...Object.entries(scopes)
        .filter(([k]) => f.base.scope[k])
        .map(([, v]) => note(v)),
      note(
        "Sisältö on salattu. Laitteen poistaminen estää uudet päivitykset. Vanha paikallinen kopio säilyy.",
      ),
    ),
    log,
    el(
      "details",
      "",
      el("summary", "", "Palautus ja yhteyden poisto"),
      div(
        "stack tight",
        note(
          "Valitse paikallinen tilanne. Tarkista tiedot ennen niiden palauttamista kaikille laitteille.",
        ),
        ...[
          ["familyBefore", "Ennen liittymistä"],
          ["previous", "Edellinen turvakopio"],
          ["familyRecovery", "Ennen ristiriitaa"],
        ].map(([key, title]) =>
          btn(title, async () => {
            const state = await f.db.get(key);
            check(state, "Tätä palautuspistettä ei vielä ole.");
            const view = modal(title);
            view.body.append(
              note(
                state.lists.length +
                  " listaa · " +
                  state.templates.length +
                  " ryhmää",
              ),
              btn("Vie tiedostoon", async () =>
                saveBlob(await backup(state), "Ostoslista-turvakopio.ostosweb"),
              ),
              btn("Avaa palautus", () => {
                view.close();
                close();
                f.restore(state);
              }),
            );
          }),
        ),
        config.priorShares
          ? note(
              "Aiemmat jaot ja paikalliset tiedot palautetaan automaattisesti.",
            )
          : checkBox(
              "Palauta liittymistä edeltänyt tila yhteyden päättyessä",
              restore,
              (v) => (restore = v),
            ),
        btn(
          config.admin && !f.revoked ? "Poista perhe" : "Poistu perheestä",
          async () => {
            if (
              !(await ask(
                config.admin && !f.revoked
                  ? "Poistetaanko koko perhe ja kaikki sen pilvitiedot? Laitteiden paikalliset kopiot jäävät."
                  : "Irrotetaanko tämä laite perheestä?",
              ))
            )
              return;
            const ending = f.disconnect(restore);
            displaySync(f);
            try {
              await ending;
            } finally {
              displaySync(f);
            }
          },
          "danger",
        ),
      ),
    ),
  );
  foot.append(btn("Valmis", close));
  displaySync(f);
  f.schedule(0);
}
export function syncButton(f) {
  const b = tool("cloud", "Perhe ja synkronointi", () => familyDialog(f));
  b.id = "family-status";
  b.hidden = !f.config;
  return b;
}
