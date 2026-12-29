import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
const out = "build/site/";
await fs.mkdir(out, { recursive: true });
const files = await fs.readdir("companion");
for (const f of files) await fs.copyFile("companion/" + f, out + f);
const source = await fs.readFile("lib/catalogue.dart", "utf8");
const products = source
  .split("\n")
  .filter((l) => /^\s*\((?:name|id):/.test(l))
  .map((l) =>
    Object.fromEntries(
      Array.from(l.matchAll(/(name|pack|id|ean):\s*'([^']+)'/g), (m) => [
        m[1] === "id" ? "sokId" : m[1],
        m[2],
      ]),
    ),
  );
if (
  products.length !== 43 ||
  products.some((p) => !p.name || !p.pack || !p.sokId)
)
  throw Error("Check native starter data");
await fs.writeFile(out + "starter.txt", JSON.stringify({ products }));
files.push("starter.txt");
const assets =
  process.env.OCR_INPUT || "android/app/src/main/assets/recognition";
for (const [file, hash] of Object.entries({
  "detect.onnx":
    "d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9",
  "latin.onnx":
    "b20bd37c168a570f583afbc8cd7925603890efbcdc000a59e22c269d160b5f5a",
  "chars.txt":
    "3c0a8a79b612653c25f765271714f71281e4e955962c153e272b7b8c1d2b13ff",
})) {
  const b = await fs.readFile(path.join(assets, file));
  if (createHash("sha256").update(b).digest("hex") !== hash)
    throw Error("Unexpected OCR model");
  await fs.writeFile(out + file, b);
}
await fs.copyFile("ocr/words.txt", out + "words.txt");
for (const f of [
  "ort.wasm.min.mjs",
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
])
  await fs.copyFile("build/vendor/onnxruntime-web/dist/" + f, out + f);
for (const f of ["sql-wasm.js", "sql-wasm.wasm"])
  await fs.copyFile("build/vendor/sql.js/dist/" + f, out + f);
await fs.copyFile("build/vendor/sql.js/LICENSE", out + "sql-license.txt");
const optionalHashes = {};
for (const f of [
  "detect.onnx",
  "latin.onnx",
  "chars.txt",
  "words.txt",
  "ort.wasm.min.mjs",
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
])
  optionalHashes[f] = createHash("sha256")
    .update(await fs.readFile(out + f))
    .digest("hex");
const hash = createHash("sha256");
for (const f of (await fs.readdir(out)).sort())
  hash.update(await fs.readFile(out + f));
const sw = await fs.readFile("companion/sw.js", "utf8");
await fs.writeFile(
  out + "sw.js",
  sw
    .replace("/*OPTIONAL*/{}", JSON.stringify(optionalHashes))
    .replace("__REVISION__", hash.digest("hex").slice(0, 16))
    .replace("/*FILES*/[]", JSON.stringify(files.filter((f) => f !== "sw.js"))),
);
console.log("Built", out, products.length, "starter products");
