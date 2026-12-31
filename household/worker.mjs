import { DurableObject } from "cloudflare:workers";
import { initFamily, familyRequest } from "./family-store.mjs";
const site = "https://n1ghtime.github.io";
const retention = 30 * 24 * 3600000;
const headers = {
  "Access-Control-Allow-Origin": site,
  "Access-Control-Allow-Headers":
    "Authorization,Content-Type,X-Revision,X-Owner",
  "Access-Control-Allow-Methods": "GET,PUT,DELETE,POST",
  "Access-Control-Max-Age": "600",
  "Cache-Control": "no-store",
  Vary: "Origin",
  "X-Content-Type-Options": "nosniff",
};
const reply = (status, data) =>
  new Response(data ? JSON.stringify(data) : null, {
    status,
    headers: { ...headers, "content-type": "application/json" },
  });
const valid = (s) => /^[A-Za-z0-9_-]{43}$/.test(s || "");
async function digest(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
export class Household extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS shared (id INTEGER PRIMARY KEY, rev INTEGER, data TEXT, owner TEXT, expires INTEGER)",
    );
  }
  // Synchronous SQL read and update in one turn. Reject stale writes.
  async exchange(method, revision, owner, data) {
    const old = this.sql.exec("SELECT * FROM shared WHERE id=1").toArray()[0];
    if (old && old.expires <= Date.now()) {
      this.sql.exec("DELETE FROM shared");
      return { status: 404 };
    }
    if (method === "GET")
      return !old
        ? { status: 404 }
        : old.rev === revision
          ? { status: 204 }
          : { status: 200, data: { revision: old.rev, cipher: old.data } };
    if (method === "DELETE") {
      if (!old || old.owner !== owner) return { status: 403 };
      this.sql.exec("DELETE FROM shared");
      await this.ctx.storage.deleteAlarm();
      return { status: 204 };
    }
    if (!old && (revision !== 0 || !owner)) return { status: 404 };
    if (old && old.rev !== revision) return { status: 409 };
    const expires = Date.now() + retention;
    this.sql.exec(
      "INSERT OR REPLACE INTO shared VALUES(1,?,?,?,?)",
      revision + 1,
      data,
      old?.owner || owner,
      expires,
    );
    await this.ctx.storage.setAlarm(expires);
    return { status: 200, data: { revision: revision + 1 } };
  }
  async alarm() {
    const row = this.sql
      .exec("SELECT expires FROM shared WHERE id=1")
      .toArray()[0];
    if (row && row.expires > Date.now())
      await this.ctx.storage.setAlarm(row.expires);
    else await this.ctx.storage.deleteAll();
  }
}
export class Family extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = (q, ...args) => ctx.storage.sql.exec(q, ...args).toArray();
    initFamily(this.sql);
  }
  async request(token, message) {
    return this.ctx.storage.transactionSync(() =>
      familyRequest(this.sql, token, message),
    );
  }
}
async function family(req, env) {
  if (req.headers.get("Origin") !== site) return reply(403);
  if (req.method === "OPTIONS")
    return new Response(null, {
      status: 204,
      headers: { ...headers, "Access-Control-Allow-Methods": "POST" },
    });
  if (
    req.method !== "POST" ||
    req.headers.get("Content-Type") !== "application/json"
  )
    return reply(405);
  const bearer = req.headers
    .get("Authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!bearer) return reply(401);
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  if (!(await env.FAMILY_LIMIT.limit({ key: ip })).success) return reply(429);
  const length = Number(req.headers.get("Content-Length"));
  if (!req.body || length > 1650000) return reply(413);
  const reader = req.body.getReader(),
    chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.byteLength) > 1650000) {
      await reader.cancel();
      return reply(413);
    }
    chunks.push(value);
  }
  const m = await new Response(new Blob(chunks)).json().catch(() => null);
  if (!m || !valid(m.family)) return reply(400);
  if (
    m.action === "create" &&
    !(await env.CREATE_LIMIT.limit({ key: ip })).success
  )
    return reply(429);
  const obj = env.FAMILIES.getByName(m.family);
  const response = await obj.request(await digest(bearer), m);
  return reply(response.status, response.data);
}
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/family" && !u.search) return family(req, env);
    if (u.pathname !== "/list" || u.search) return reply(404);
    if (req.headers.get("Origin") !== site) return reply(403);
    if (req.method === "OPTIONS") return reply(204);
    if (!["GET", "PUT", "DELETE"].includes(req.method)) return reply(405);
    const token = req.headers
      .get("Authorization")
      ?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if (!token) return reply(401);
    if (
      !(
        await env.LIMIT.limit({
          key: req.headers.get("CF-Connecting-IP") || "local",
        })
      ).success
    )
      return reply(429);
    const revision = Number(req.headers.get("X-Revision")),
      owner = req.headers.get("X-Owner");
    if (
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      (owner && !valid(owner))
    )
      return reply(400);
    let data = "";
    if (req.method === "PUT") {
      if (req.headers.get("Content-Type") !== "text/plain" || !req.body)
        return reply(415);
      const reader = req.body.getReader(),
        decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        data += decoder.decode(value);
        if (data.length > 160000) {
          await reader.cancel();
          return reply(413);
        }
      }
      if (!/^[A-Za-z0-9_-]{40,160000}$/.test(data)) return reply(400);
    }
    const stub = env.LISTS.getByName(await digest(token));
    const result = await stub.exchange(
      req.method,
      revision,
      owner ? await digest(owner) : null,
      data,
    );
    return reply(result.status, result.data);
  },
};
