import { createHash, createHmac, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";

const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const base32 = (buf) => [...buf].map((b) => b.toString(2).padStart(8, "0")).join("").match(/.{5}/g).map((c) => A[parseInt(c, 2)]).join("");
const sha = (s) => createHash("sha256").update(s).digest("hex");
function totp(hex, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", Buffer.from(hex, "hex")).update(msg).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
}

export function security(app, db, { auth, csrf, limit }) {
  db.exec("CREATE TABLE IF NOT EXISTS security(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, totp TEXT, totp_on INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0, recovery TEXT)");
  const row = (id) => db.prepare("SELECT * FROM security WHERE user_id=?").get(id);
  function check(id, code) {
    const s = row(id), now = Math.floor(Date.now() / 30000);
    if (!s?.totp) return false;
    const step = [now - 1, now, now + 1].find((t) => t > s.last && totp(s.totp, t) === code);
    if (step === undefined) return false;
    db.prepare("UPDATE security SET last=? WHERE user_id=?").run(step, id);
    return true;
  }
  async function reauth(req, res, next) {
    const u = db.prepare("SELECT hash FROM users WHERE id=?").get(req.uid);
    if (typeof req.body?.password !== "string" || !(await bcrypt.compare(req.body.password, u.hash)))
      return res.status(401).json({ error: "Parol noto'g'ri" });
    db.prepare("INSERT OR IGNORE INTO security(user_id) VALUES(?)").run(req.uid);
    next();
  }
  const guard = [limit, auth, csrf];
  app.post("/api/recovery", ...guard, reauth, (req, res) => {
    const code = randomBytes(16).toString("hex");
    db.prepare("UPDATE security SET recovery=? WHERE user_id=?").run(sha(code), req.uid);
    res.json({ code });
  });
  app.post("/api/2fa/setup", ...guard, reauth, (req, res) => {
    if (row(req.uid).totp_on) return res.status(400).json({ error: "2FA allaqachon yoqilgan" });
    const secret = randomBytes(20), key = base32(secret);
    db.prepare("UPDATE security SET totp=?, last=0 WHERE user_id=?").run(secret.toString("hex"), req.uid);
    res.json({ key, uri: `otpauth://totp/WebDars?secret=${key}&issuer=WebDars` });
  });
  app.post("/api/2fa/enable", ...guard, (req, res) => {
    if (!check(req.uid, req.body?.code)) return res.status(400).json({ error: "Kod noto'g'ri" });
    db.prepare("UPDATE security SET totp_on=1 WHERE user_id=?").run(req.uid);
    res.json({});
  });
  app.post("/api/reset", limit, async (req, res) => {
    const r = z.strictObject({ email: z.email().max(254), recovery: z.string().length(32), password: z.string().min(12).refine((p) => Buffer.byteLength(p) <= 72) }).safeParse(req.body);
    const u = r.success && db.prepare("SELECT u.id FROM users u JOIN security s ON s.user_id=u.id WHERE u.email=? AND s.recovery=?").get(r.data.email.toLowerCase(), sha(r.data.recovery));
    if (!u) return res.status(400).json({ error: "Ma'lumotlar noto'g'ri" });
    db.prepare("UPDATE users SET hash=? WHERE id=?").run(await bcrypt.hash(r.data.password, 12), u.id);
    db.prepare("UPDATE security SET recovery=NULL, totp=NULL, totp_on=0 WHERE user_id=?").run(u.id);
    db.prepare("DELETE FROM sessions WHERE user_id=?").run(u.id);
    res.json({});
  });
  return (id, code) => Boolean(row(id)?.totp_on) && !check(id, code);
}
