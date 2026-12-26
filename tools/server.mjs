import http from "node:http";
import https from "node:https";
import { lookup } from "node:dns/promises";
import fs from "node:fs/promises";
import { recipeURL, extract } from "../companion/recipes.mjs";
import { pathToFileURL } from "node:url";
export async function readRecipe(raw) {
  const url = recipeURL(raw),
    u = new URL(url);
  // Resolve once, reject non-public IPv4, pin the actual connection. No redirects.
  const ips = await lookup(u.hostname, { family: 4, all: true });
  if (
    !ips.length ||
    ips.some(({ address }) =>
      /^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.(?:0|168|88)|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|198\.(?:1[89]|51)|203\.0|22[4-9]|2[3-5]\d)\./.test(
        address,
      ),
    )
  )
    throw Error("Invalid address");
  const html = await new Promise((ok, fail) => {
    const req = https.get(
      u,
      {
        family: 4,
        agent: false,
        lookup: (_, opts, cb) => cb(null, ips[0].address, 4),
        signal: AbortSignal.timeout(9000),
        headers: {
          Accept: "text/html",
          "User-Agent": "Ostoslista/1.0 (personal recipe reader)",
        },
      },
      (res) => {
        if (
          res.statusCode !== 200 ||
          !/^text\/html\b/i.test(res.headers["content-type"] || "")
        ) {
          res.destroy();
          return fail(Error("No recipe"));
        }
        const chunks = [];
        let size = 0;
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > 4000000) res.destroy(Error("Too large"));
          else chunks.push(chunk);
        });
        res.on("error", fail);
        res.on("end", () => ok(Buffer.concat(chunks).toString()));
      },
    );
    req.on("error", fail);
  });
  return extract(html, url);
}
export function server({ reader = readRecipe } = {}) {
  let busy = false;
  return http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    function send(n, data = "", type = "text/plain") {
      res.writeHead(n, { "Content-Type": type });
      res.end(data);
    }
    const host = req.headers.host;
    if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(host)) return send(403);
    if (req.method === "POST" && req.url === "/recipe") {
      if (
        req.headers.origin !== "http://" + host ||
        req.headers["content-type"] !== "application/json"
      )
        return send(403);
      if (busy) return send(429);
      busy = true;
      try {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2048) throw Error();
        }
        const result = await reader(recipeURL(JSON.parse(body).url));
        send(200, JSON.stringify(result), "application/json");
      } catch {
        send(422);
      } finally {
        busy = false;
      }
      return;
    }
    const file = req.url === "/" ? "index.html" : req.url.slice(1);
    if (req.method !== "GET" || !/^[-a-zA-Z0-9.]+$/.test(file))
      return send(404);
    const mime = {
      mjs: "text/javascript",
      js: "text/javascript",
      html: "text/html",
      css: "text/css",
      svg: "image/svg+xml",
      webmanifest: "application/manifest+json",
      wasm: "application/wasm",
      txt: "text/plain",
    };
    try {
      send(
        200,
        await fs.readFile("build/site/" + file),
        mime[file.split(".").pop()] || "application/octet-stream",
      );
    } catch {
      send(404);
    }
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  server().listen(4173, "127.0.0.1", () =>
    console.log("http://127.0.0.1:4173/"),
  );
