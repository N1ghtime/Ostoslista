import { prepareCatalogue } from "./catalogue-import.mjs";
import { bold, btn, el, fmt, modal, note, warning } from "./ui.mjs";

function meter(label) {
  const bar = el("progress", "catalogue-progress");
  bar.setAttribute("aria-label", label);
  return bar;
}

export async function readCatalogueFile(file, current, state) {
  const { body, foot, close, d } = modal("Luetaan tuoteluetteloa");
  const controller = new AbortController();
  const status = bold("Tarkistetaan tiedostoa…");
  const bar = meter("Luettelon lukeminen");
  const details = note("Tietoja ei ole vielä tallennettu.");
  status.setAttribute("role", "status");
  body.append(status, bar, details);
  foot.append(btn("Peruuta", close));
  d.addEventListener("close", () => controller.abort(), { once: true });
  let last = -Infinity,
    lastPart = 0;
  try {
    const result = await prepareCatalogue(file, current, state, {
      signal: controller.signal,
      async report({ part, count, processed, fraction }) {
        if (!d.open) controller.abort();
        if (part === lastPart && fraction < 1 && performance.now() - last < 40)
          return;
        lastPart = part;
        last = performance.now();
        bar.value = fraction;
        status.textContent =
          "Osa " +
          part +
          " / " +
          count +
          " · " +
          Math.floor(100 * fraction) +
          " %";
        details.textContent = fmt(processed) + " tuotetta tarkistettu";
        // Let the browser render and handle cancellation between batches.
        await new Promise((resolve) => setTimeout(resolve, 16));
      },
    });
    if (!d.open) return;
    close();
    return result;
  } catch (error) {
    if (!d.open || controller.signal.aborted) return;
    const message =
      error.name === "NotReadableError"
        ? "Tallenna tiedosto ensin laitteelle ja yritä uudelleen."
        : error.message;
    d.querySelector("h2").textContent = "Tuonti epäonnistui";
    body.replaceChildren(
      warning(message),
      note("Nykyinen luettelo säilyi ennallaan."),
    );
    foot.replaceChildren(btn("Valmis", close));
  }
}

export async function storeCatalogue(db, values) {
  const { body, d, close } = modal("Tallennetaan luetteloa");
  d.querySelectorAll("button").forEach((button) => (button.disabled = true));
  d.guard = () => false;
  d.oncancel = (e) => e.preventDefault();
  body.append(
    meter("Luettelon tallennus"),
    note("Pidä sovellus auki tallennuksen ajan."),
  );
  try {
    await db.put(values);
  } catch (error) {
    if (error.name === "QuotaExceededError")
      throw Error("Tallennustila ei riitä. Vapauta tilaa ja yritä uudelleen.");
    throw error;
  } finally {
    close();
  }
}
