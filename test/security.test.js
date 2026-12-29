import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(process.env, { NODE_ENV: "test", DB_FILE: ":memory:", JWT_SECRET: "a".repeat(32), CSRF_SECRET: "b".repeat(32), ORIGIN: "http://localhost:3000" });
const { app } = await import("../server.js");

test("himoya tekshiruvlari", async (t) => {
  const s = app.listen(0); t.after(() => s.close());
  const url = `http://127.0.0.1:${s.address().port}/api`;
  const post = (path, body, headers = {}) => fetch(url + path, { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", ...headers }, body: JSON.stringify(body) });
  const creds = { email: "a@b.uz", password: "juda-uzun-parol-1" };
  assert.equal((await post("/register", creds, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/login", { email: "' OR 1=1 --", password: creds.password })).status, 400);
  const reg = await post("/register", creds);
  const cookie = reg.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/);
  assert.equal((await post("/logout", {}, { Cookie: cookie.split(";")[0] })).status, 403);
});
