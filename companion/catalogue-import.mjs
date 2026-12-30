import { catalogue, check } from "./data.mjs";
import { personalPart, stagePersonal } from "./personal.mjs";
import { zipEntries } from "./zip.mjs";

const MiB = 1024 * 1024;
async function parts(file) {
  check(
    file.size > 0 && file.size <= 128 * MiB,
    "Tiedosto on tyhjä tai liian suuri.",
  );
  if (!/\.zip$/i.test(file.name) && (await file.slice(0, 2).text()) !== "PK")
    return [{ name: file.name, size: file.size, read: () => file.text() }];

  const entries = await zipEntries(
    file,
    (name) => /\.json$/i.test(name) && !/(^|\/)(__MACOSX\/|\._)/.test(name),
    48 * MiB,
  );
  check(entries.length, "ZIP-paketista ei löytynyt luettelon JSON-tiedostoja.");
  check(
    entries.length <= 128 &&
      entries.reduce((sum, e) => sum + e.size, 0) <= 128 * MiB,
    "ZIP-paketissa on liikaa tietoa. Tuo pienempi paketti.",
  );
  const names = new Set(),
    groups = new Map();
  for (const { name } of entries) {
    const key = name.toLowerCase();
    check(
      !names.has(key) &&
        !/[\\:\x00-\x1f]/.test(key) &&
        !key.split("/").some((p) => !p || p === "." || p === ".."),
      "ZIP-paketissa on virheellinen tai toistuva tiedostonimi.",
    );
    names.add(key);
    // Validate numbered mobile packages even if the last part is missing.
    const m = key.match(/^(.*\/)?(lisays|oma)-(\d+)-(\d+)\.json$/);
    if (!m) continue;
    const prefix = (m[1] || "") + m[2],
      number = +m[3],
      total = +m[4];
    const group = groups.get(prefix) || { total, seen: new Set() };
    check(
      number >= 1 &&
        number <= total &&
        total === group.total &&
        !group.seen.has(number),
      "Tarkista ZIP-paketin osien numerointi.",
    );
    group.seen.add(number);
    groups.set(prefix, group);
  }
  for (const { total, seen } of groups.values())
    check(seen.size === total, "ZIP-paketista puuttuu luettelon osia.");
  return entries.sort((a, b) =>
    a.name.localeCompare(b.name, "fi", { numeric: true }),
  );
}

// Keep the raw text and decoded JSON envelope local to this one iteration.
async function readPart(entry, signal, progress, previous, single) {
  const text = await entry.read(signal);
  signal?.throwIfAborted();
  if (text.slice(0, 256).includes("ostoslista-personal-v1"))
    return personalPart(JSON.parse(text), progress);
  const data = await catalogue(text, single ? previous : undefined, {
    fullOnly: !single,
    progress,
  });
  return single ? { replacement: data } : data;
}

export async function prepareCatalogue(
  file,
  current,
  state,
  { signal, report } = {},
) {
  const entries = await parts(file);
  const count = entries.length;
  let staged,
    processed = 0;
  for (const [i, entry] of entries.entries()) {
    const progress = async (rows, total) => {
      signal?.throwIfAborted();
      await report?.({
        part: i + 1,
        count,
        processed: processed + rows,
        fraction: (i + rows / total) / count,
      });
      signal?.throwIfAborted();
    };
    await progress(0, 1);
    try {
      const part = await readPart(
        entry,
        signal,
        progress,
        current,
        count === 1,
      );
      signal?.throwIfAborted();
      if (part.replacement) {
        await progress(
          part.replacement.products.length,
          part.replacement.products.length,
        );
        return part;
      }
      staged ??= stagePersonal(current, state);
      staged.add(part);
      await progress(part.products.length, part.products.length);
      processed += part.products.length;
    } catch (error) {
      signal?.throwIfAborted();
      const message =
        error instanceof SyntaxError || error instanceof TypeError
          ? "Tiedostoa ei voitu lukea. Tarkista tiedoston sisältö."
          : error.message;
      throw Error(
        count > 1 ? "Osa " + (i + 1) + " / " + count + ". " + message : message,
      );
    }
  }
  return { ...staged.finish(), count };
}
