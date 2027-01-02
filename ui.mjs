export function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids.filter((k) => k !== false && k != null));
  return e;
}
export const div = (c, ...a) => el("div", c, ...a),
  stack = (...a) => div("stack", ...a),
  line = (...a) => div("line", ...a),
  actions = (...a) => div("actions", ...a),
  split = (...a) => div("between", ...a),
  title = (t) => el("h2", "", t),
  bold = (t) => el("b", "", t),
  note = (t) => el("p", "muted", t),
  warning = (t) => el("p", "warn", t);
const svg = {
  done: "M4 12l5 5L20 6",
  archive: "M3 4h18v5H3z M5 9v11h14V9 M10 13h4",
  cloud:
    "M7 18h11a4.5 4.5 0 0 0 .4-9A7 7 0 0 0 5 10a4 4 0 0 0 2 8Z M9 13l2 2 4-4",
  help: "M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2M12 17h.01",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  calendar: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2",
  star: "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
  share:
    "M8 10l8-5M8 14l8 5M3 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M16 5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M16 19a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0",
  list: "M8 5h13M8 12h13M8 19h13M2 5l1 1 2-3M2 12l1 1 2-3M2 19l1 1 2-3",
  groups: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  settings:
    "M3 6h4m4 0h10M3 18h10m4 0h4M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  camera: "M3 7h4l2-3h6l2 3h4v13H3zM8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0",
  search: "M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M15 15l6 6",
  close: "M6 6l12 12M6 18 18 6",
  next: "M9 5l7 7-7 7",
  plus: "M5 12h14M12 5v14",
  edit: "M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4",
  link: "M10 14l4-4M7 11 4 14a4 4 0 0 0 6 6l3-3M17 13l3-3a4 4 0 0 0-6-6l-3 3",
  cart: "M2 3h3l3 13h11l3-10H6M10 20h.1M18 20h.1",
};
export function icon(name) {
  const ns = "http://www.w3.org/2000/svg",
    s = document.createElementNS(ns, "svg"),
    p = document.createElementNS(ns, "path");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  p.setAttribute("d", svg[name]);
  p.setAttribute("stroke", "currentColor");
  p.setAttribute("fill", "none");
  for (const [k, v] of Object.entries({
    width: "2",
    linecap: "round",
    linejoin: "round",
  }))
    p.setAttribute("stroke-" + k, v);
  s.append(p);
  return s;
}
export function flash(msg) {
  const d = Array.from(document.querySelectorAll("dialog[open]")).at(-1);
  const n = d ? el("div", "notice") : document.querySelector("#notice");
  n.textContent = msg;
  if (d) {
    d.querySelector(".notice")?.remove();
    d.append(n);
  }
  clearTimeout(n.timer);
  n.timer = setTimeout(() => (d ? n.remove() : (n.textContent = "")), 4500);
}
export const run = (f) => async (e) => {
  try {
    await f(e);
  } catch (err) {
    flash(
      err.name === "QuotaExceededError"
        ? "Tallennustila loppui. Vie varmuuskopio ja vapauta tilaa."
        : err instanceof SyntaxError
          ? "Tiedostoa ei voi lukea. Tarkista tiedostomuoto ja lataa tiedosto uudelleen."
          : err.name === "NetworkError" || err.message === "Failed to fetch"
            ? "Tarkista verkkoyhteys ja yritä uudelleen."
            : err.message || "Toiminto epäonnistui.",
    );
  }
};
export function btn(label, fn, cls = "", symbol) {
  const b = el("button", cls, symbol && icon(symbol), label);
  b.type = "button";
  b.onclick = run(fn);
  return b;
}
export function tool(name, label, fn) {
  const b = btn("", fn, "icon plain", name);
  b.title = label;
  b.setAttribute("aria-label", label);
  return b;
}
export function link(label, url, cls = "button") {
  const a = el("a", cls, label);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
export function input(value = "", placeholder = "", kind = "text") {
  const t = el(kind === "textarea" ? "textarea" : "input");
  if (kind !== "textarea") t.type = kind;
  t.placeholder = placeholder;
  t.value = value;
  t.setAttribute("aria-label", placeholder);
  return t;
}
export const field = (s, t) => el("label", "", s, t);
export function select(obj, value, onChange) {
  const s = el("select");
  for (const [k, v] of Object.entries(obj)) s.add(new Option(v, k));
  s.value = value;
  s.onchange = run(() => onChange(s.value));
  return s;
}
export function checkBox(label, value, fn) {
  const t = input("", label, "checkbox");
  t.checked = !!value;
  t.onchange = run(() => fn(t.checked));
  return el("label", "check", t, label);
}
export function step(n, fn, label = "Määrä", minimum = 1) {
  const t = input(n, label, "number");
  // A phone's number pad covers the buttons. Desktop users can still type.
  if (
    navigator.maxTouchPoints > 0 ||
    matchMedia("(any-pointer: coarse)").matches
  ) {
    t.readOnly = true;
    t.inputMode = "none";
    t.tabIndex = -1;
  }
  t.min = minimum;
  t.max = 999;
  function change(k) {
    if (Number.isInteger(k) && k >= minimum && k <= 999) {
      t.value = n = k;
      return fn(n);
    }
    t.value = n;
  }
  t.onchange = run(() => change(+t.value));
  return div(
    "step",
    btn("−", () => change(n - 1)),
    t,
    btn("+", () => change(n + 1)),
  );
}
// Mobile browsers may resize only the visual viewport, or overlay the keyboard.
function trackViewport(d) {
  const viewport = window.visualViewport;
  const keyboard = navigator.virtualKeyboard;
  const fit = () => {
    const top = viewport?.offsetTop || 0;
    const rect = keyboard?.boundingRect;
    const height = viewport?.height || innerHeight;
    const visible = rect?.height
      ? Math.min(height, Math.max(0, rect.top - top))
      : height;
    d.style.setProperty("--visible", visible + "px");
    d.style.setProperty("--offset", top + "px");
    d.classList.toggle(
      "short-view",
      visible <= 520 || visible < innerHeight * 0.78,
    );
  };
  fit();
  const controller = new AbortController();
  const options = { signal: controller.signal };
  (viewport || window).addEventListener("resize", fit, options);
  viewport?.addEventListener("scroll", fit, options);
  keyboard?.addEventListener?.("geometrychange", fit, options);
  d.addEventListener("close", () => controller.abort(), { once: true });
}
let helpHandler;
export function enableHelp(handler) {
  helpHandler = handler;
}
const openDialogs = () => [...document.querySelectorAll("dialog[open]")];
// Keep a single back entry while one or more dialogs are active.
function armBack() {
  if (openDialogs().length && !window.history.state?.dialog)
    window.history.pushState({ dialog: true }, "");
}
if (typeof window !== "undefined")
  window.addEventListener("popstate", () => {
    const top = openDialogs().at(-1);
    if (top && !window.history.state?.dialog) {
      top.requestDismiss();
      armBack();
    }
  });
export function modal(name) {
  const body = stack(),
    foot = el("footer", "actions"),
    d = el("dialog");
  d.setAttribute("aria-label", name);
  const close = () => d.close();
  if (
    [
      "Uusi tuote",
      "Muokkaa tuotetta",
      "Päivätavoitteet",
      "Kirjaa ostos",
      "Valitse ateria",
      "Perusainekset",
    ].includes(name)
  ) {
    let dirty = false;
    d.addEventListener("input", () => (dirty = true));
    d.guard = async () =>
      !dirty || (await ask("Hylätäänkö tallentamattomat muutokset?"));
  }
  d.requestDismiss = async () => {
    if (!d.guard || (await d.guard())) close();
  };
  d.oncancel = (e) => {
    e.preventDefault();
    d.requestDismiss();
  };
  d.append(
    split(
      title(name),
      line(
        helpHandler &&
          name !== "Ohjeet" &&
          tool("help", "Ohjeet", () => helpHandler(name)),
        tool("close", "Sulje", () => d.requestDismiss()),
      ),
    ),
    body,
    foot,
  );
  document.body.append(d);
  d.onclose = () => {
    if (!d.parked && !d.open) d.remove();
  };
  d.resume = () => {
    d.parked = false;
    document.body.append(d);
    trackViewport(d);
    d.showModal();
    armBack();
  };
  trackViewport(d);
  d.showModal();
  armBack();
  return { body, foot, close, d };
}
// Browser confirmation boxes always add the page origin. Use the same
// accessible, back-button-aware dialog as the rest of the app.
export function ask(
  message,
  accept = "Vahvista",
  heading = "Vahvista toiminto",
  danger = false,
) {
  return new Promise((resolve) => {
    const { d, body, foot, close } = modal(heading);
    d.classList.add("verification");
    const text = el("p", "", message);
    text.id = "question-" + crypto.randomUUID();
    d.setAttribute("aria-describedby", text.id);
    body.append(text);
    const cancel = btn("Peruuta", close, "plain");
    let accepted = false;
    foot.append(
      cancel,
      btn(
        accept,
        () => {
          accepted = true;
          close();
        },
        danger ? "danger" : "primary",
      ),
    );
    d.addEventListener("close", () => resolve(accepted), { once: true });
    cancel.focus({ preventScroll: true });
  });
}
export const tile = (pic, name, sub, fn, tail = icon("next")) => {
  const b = btn("", fn, "tile");
  b.append(
    div("pic", pic),
    div("grow", bold(name), el("small", "", sub)),
    tail,
  );
  return b;
};
export const fmt = (n) =>
  n.toLocaleString("fi-FI", { maximumFractionDigits: 3 });
export function download(blob, name) {
  const a = el("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function choose(accept, fn, camera = false) {
  const t = input("", "Valitse tiedosto", "file");
  t.accept = accept;
  if (camera) t.setAttribute("capture", "environment");
  t.onchange = run(() => t.files[0] && fn(t.files[0]));
  t.click();
}
export function saveBlob(blob, name) {
  download(blob, name);
  flash("Lataus käynnistetty. Tarkista tiedosto latauksista.");
}
