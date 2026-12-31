import { DatabaseSync } from "node:sqlite";
import { initFamily, familyRequest } from "../household/family-store.mjs";
import assert from "node:assert/strict";
export function fixture() {
  const db = new DatabaseSync(":memory:");
  const sql = (q, ...args) => db.prepare(q).all(...args);
  initFamily(sql);
  const calls = [];
  function post(headers, body, time) {
    const m = JSON.parse(body);
    assert.doesNotMatch(
      body,
      /Puhelin|Synkkatesti|Banaani|Yksityinen|data:image/i,
    );
    calls.push(m.action);
    return familyRequest(sql, headers.authorization.slice(7), m, time);
  }
  return {
    post,
    calls,
    sql,
    send: async (url, init) => {
      const { status, data } = post(
        { authorization: init.headers.Authorization },
        init.body,
      );
      return new Response(JSON.stringify(data), { status });
    },
  };
}
