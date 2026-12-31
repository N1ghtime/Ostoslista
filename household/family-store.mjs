// One SQLite-backed object per family. Keys, labels, lists and products stay
// in the browsers. All mutations run in a single synchronous transaction.
const id = (value) => typeof value === "string" && /^[\w-]{43}$/.test(value);
const sealed = (value, max = 1500000) =>
  typeof value === "string" &&
  value.length >= 40 &&
  value.length <= max &&
  /^[\w-]+$/.test(value);
const result = (status, data) => ({ status, data });
const ok = (data) => result(200, data || { ok: true });
const bad = result(400),
  forbidden = result(403),
  conflict = result(409);
export function initFamily(sql) {
  sql(
    "CREATE TABLE IF NOT EXISTS member (token TEXT PRIMARY KEY, device TEXT UNIQUE, label TEXT, admin INTEGER)",
  );
  sql(
    "CREATE TABLE IF NOT EXISTS ticket (digest TEXT PRIMARY KEY, expires INTEGER)",
  );
  sql(
    "CREATE TABLE IF NOT EXISTS record (channel TEXT PRIMARY KEY, revision INTEGER, cipher TEXT)",
  );
  sql(
    "CREATE TABLE IF NOT EXISTS part (id TEXT PRIMARY KEY, cipher TEXT, bytes INTEGER, created INTEGER, active INTEGER)",
  );
}
export function familyRequest(sql, token, m, now = Date.now()) {
  const { action, device, label, grant, rev, channel, cipher, part, parts } = m;
  const one = (...args) => sql(...args)[0];
  const self = one("SELECT device,admin FROM member WHERE token=?", token);
  if (action === "create" || action === "join") {
    if (!id(device) || !sealed(label, 512)) return bad;
    if (self) return self.device === device ? ok() : forbidden;
    const count = one("SELECT COUNT(*) AS n FROM member").n;
    if (action === "create") {
      if (count) return conflict;
      if (!sealed(cipher)) return bad;
      sql("INSERT INTO record VALUES('state',1,?)", cipher);
    } else {
      if (
        !id(grant) ||
        !one(
          "SELECT expires FROM ticket WHERE digest=? AND expires>?",
          grant,
          now,
        )
      )
        return forbidden;
      if (count >= 8) return result(422);
      sql("DELETE FROM ticket WHERE digest=?", grant);
    }
    sql(
      "INSERT INTO member VALUES(?,?,?,?)",
      token,
      device,
      label,
      Number(!count),
    );
    return ok();
  }
  if (!self) return forbidden;
  if (action === "invite") {
    if (!self.admin) return forbidden;
    if (!id(grant)) return bad;
    sql("DELETE FROM ticket");
    sql("INSERT INTO ticket VALUES(?,?)", grant, now + 15 * 60000);
    return ok();
  }
  if (action === "cancel" && self.admin) {
    sql("DELETE FROM ticket");
    return ok();
  }
  if (action === "rename" && sealed(label, 512)) {
    sql("UPDATE member SET label=? WHERE token=?", label, token);
    return ok();
  }
  if (action === "remove" && id(device)) {
    if (!self.admin && self.device !== device) return forbidden;
    sql("DELETE FROM member WHERE device=? AND admin=0", device);
    if (self.admin) sql("DELETE FROM ticket");
    return ok();
  }
  if (action === "delete" && self.admin) {
    for (const table of ["ticket", "part", "record", "member"])
      sql("DELETE FROM " + table);
    return ok();
  }
  if (action === "poll") {
    const versions = Object.fromEntries(
      sql("SELECT channel,revision FROM record").map((r) => [
        r.channel,
        r.revision,
      ]),
    );
    return ok({
      state: versions.state,
      catalog: versions.catalog || 0,
      members: sql("SELECT device,label,admin FROM member ORDER BY rowid"),
    });
  }
  if (action === "get" && id(part)) {
    const row = one("SELECT cipher FROM part WHERE id=? AND active=1", part);
    return row ? ok(row) : result(404);
  }
  if (action === "put" && id(part) && sealed(cipher, 850000)) {
    if (one("SELECT id FROM part WHERE id=?", part)) return ok();
    if (
      one("SELECT COALESCE(SUM(bytes),0) AS size FROM part").size +
        cipher.length >
      400 * 1024 * 1024
    )
      return result(413);
    sql("INSERT INTO part VALUES(?,?,?,?,0)", part, cipher, cipher.length, now);
    return ok();
  }
  const validParts = () =>
    Array.isArray(parts) && parts.length <= 1500 && parts.every(id);
  if (action === "missing" && validParts()) {
    sql("DELETE FROM part WHERE active=0 AND created<?", now - 7 * 86400000);
    const have = new Set(sql("SELECT id FROM part").map((row) => row.id));
    return ok({ missing: parts.filter((p) => !have.has(p)) });
  }
  if (!["state", "catalog"].includes(channel)) return bad;
  if (action === "read") {
    const row = one(
      "SELECT revision,cipher FROM record WHERE channel=?",
      channel,
    );
    return row ? ok(row) : result(404);
  }
  if (action !== "commit" || !Number.isSafeInteger(rev) || !sealed(cipher))
    return bad;
  const current =
    one("SELECT revision FROM record WHERE channel=?", channel)?.revision || 0;
  if (rev !== current) return conflict;
  if (channel === "catalog") {
    if (!validParts() || !parts.length) return bad;
    const stored = new Map(
      sql("SELECT id,active FROM part").map((r) => [r.id, r.active]),
    );
    if (parts.some((k) => !stored.has(k))) return conflict;
    const keep = new Set(parts);
    for (const [k, active] of stored) {
      if (!active && keep.has(k)) sql("UPDATE part SET active=1 WHERE id=?", k);
      if (active && !keep.has(k)) sql("DELETE FROM part WHERE id=?", k);
    }
  }
  sql("INSERT OR REPLACE INTO record VALUES(?,?,?)", channel, rev + 1, cipher);
  return ok({ revision: rev + 1 });
}
