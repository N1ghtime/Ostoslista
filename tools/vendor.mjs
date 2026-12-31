import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
const packages = [
  [
    "qrcode-generator",
    "2.0.4",
    "mZSiP6RnbHl4xL2Ap5HfkjLnmxfKcPWpWe/c+5XxCuetEenqmNFf1FH/ftXPCtFG5/TDobjsjz6sSNL0Sr8Z9g==",
  ],
  [
    "onnxruntime-web",
    "1.22.0",
    "Ud/+EBo6mhuaQWt/OjaOk0iNWjXqJoeeMFr6xQEERZdIZH2OWpGzuujz7lfuOBjUa6TEE/sc4nb7Da5dNL34fg==",
  ],
  [
    "sql.js",
    "1.13.0",
    "RJbVP1HRDlUUXahJ7VMTcu9Rm1Nzw+EBpoPr94vnbD4LwR715F3CcxE2G2k45PewcaZ57pjetYa+LoSJLAASgA==",
  ],
  [
    "prettier",
    "3.6.2",
    "I7AIg5boAr5R0FFtJ6rCfD+LFsWHp81dolrFD8S79U9tb8Az2nGrJncnMSnys+bpQJfRUzqs9hnA81OAA3hCuQ==",
  ],
];
for (const [name, v, hash] of packages) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  const dir = "build/vendor/" + name;
  await fs.mkdir(dir, { recursive: true });
  const response = await fetch(
    "https://registry.npmjs.org/" + name + "/-/" + name + "-" + v + ".tgz",
  );
  if (!response.ok) throw Error(response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha512").update(bytes).digest("base64") !== hash)
    throw Error("Integrity failure");
  await fs.writeFile(dir + ".tgz", bytes);
  execFileSync("tar", [
    "-xzf",
    dir + ".tgz",
    "-C",
    dir,
    "--strip-components=1",
  ]);
  console.log(name, v);
}
