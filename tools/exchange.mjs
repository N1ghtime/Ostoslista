import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { initial, nativeBackup, readBackup } from "../companion/data.mjs";
import { ingredient } from "../companion/recipes.mjs";
import { basket, productRow } from "../companion/shop.mjs";
const s = initial(),
  p = { sokId: "110880850", name: "Test", pack: "1 l" },
  map = new Map([[p.sokId, p]]);
if (process.argv.includes("--verify")) {
  const result = await readBackup(
    new Blob([await fs.readFile("build/native.ostoslista")]),
  );
  assert.equal(result.templates[0].parts[0].raw, "2 dl test");
  assert.deepEqual(
    result.lists.flatMap((l) => l.items.map((r) => r.id)),
    [p.sokId],
  );
  console.log("Native backup returned with recipe metadata");
} else {
  await fs.mkdir("build", { recursive: true });
  s.lists[0].items.push(productRow(p, 2));
  s.templates.push({
    name: "Test",
    icon: "M",
    base: 2,
    servings: 2,
    batches: 1,
    parts: [ingredient("2 dl test")],
  });
  const bytes = await nativeBackup(s, map);
  await fs.writeFile(
    "build/browser.ostoslista",
    new Uint8Array(await bytes.arrayBuffer()),
  );
  await fs.writeFile(
    "build/cart.txt",
    await basket({ lines: s.lists[0].items, pending: [] }, map),
  );
}
