import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import { security } from "./security.js";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { DatabaseSync } from "node:sqlite";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { appendFile, mkdirSync } from "node:fs";
import { lessons } from "./lessons.js";

const { JWT_SECRET = "", CSRF_SECRET = "", ORIGIN = process.env.RENDER_EXTERNAL_URL || "http://localhost:3000",
  PORT = 3000, HOST = "127.0.0.1", NODE_ENV, DB_FILE = "data.db" } = process.env;
if (JWT_SECRET.length < 32 || CSRF_SECRET.length < 32) throw new Error("Maxfiy kalitlar kamida 32 belgi bo'lsin");
const PROD = NODE_ENV === "production";
const COOKIE = PROD ? "__Host-sid" : "sid";
const cookieOpts = { httpOnly: true, secure: true, sameSite: "strict", path: "/" };
const HOUR = 3600_000;

const db = new DatabaseSync(DB_FILE);
db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS progress(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, lesson_id INTEGER NOT NULL, PRIMARY KEY(user_id, lesson_id));`);
mkdirSync("logs", { recursive: true });
const DUMMY = bcrypt.hashSync(randomUUID(), 12);

export const app = express();
if (PROD) app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: PROD ? [] : null } } }));
app.use(cors({ origin: ORIGIN, credentials: true }));
app.use(rateLimit({ windowMs: 60_000, limit: 200 }));
app.use((req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.get("origin") !== ORIGIN)
    return res.status(403).json({ error: "Ruxsat yo'q" });
  next();
});
app.use(express.json({ limit: "10kb" }), cookieParser());

const csrfFor = (sid) => createHmac("sha256", CSRF_SECRET).update(sid).digest("hex");
function auth(req, res, next) {
  const deny = () => res.status(401).json({ error: "Avval tizimga kiring" });
  let jti;
  try { ({ jti } = jwt.verify(req.cookies[COOKIE], JWT_SECRET, { algorithms: ["HS256"] })); } catch { return deny(); }
  const s = db.prepare("SELECT user_id FROM sessions WHERE id=? AND expires>?").get(jti, Date.now());
  if (!s) return deny();
  req.sid = jti; req.uid = s.user_id; next();
}
function csrf(req, res, next) {
  const a = Buffer.from(req.get("x-csrf-token") ?? ""), b = Buffer.from(csrfFor(req.sid));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(403).json({ error: "CSRF tokeni noto'g'ri" });
  next();
}
function startSession(res, uid) {
  const sid = randomUUID();
  db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(sid, uid, Date.now() + HOUR);
  const token = jwt.sign({}, JWT_SECRET, { algorithm: "HS256", jwtid: sid, expiresIn: "1h" });
  res.cookie(COOKIE, token, { ...cookieOpts, maxAge: HOUR }).json({ csrf: csrfFor(sid) });
}

const Creds = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(12).refine((p) => Buffer.byteLength(p) <= 72),
});
const authLimit = () => rateLimit({ windowMs: 15 * 60_000, limit: 10 });
const bad = (res) => res.status(400).json({ error: "Email yoki parol formati noto'g'ri (parol: kamida 12 belgi)" });

const blocked = security(app, db, { auth, csrf, limit: authLimit() });

app.post("/api/register", authLimit(), async (req, res) => {
  const r = Creds.safeParse(req.body);
  if (!r.success) return bad(res);
  const hash = await bcrypt.hash(r.data.password, 12);
  const out = db.prepare("INSERT OR IGNORE INTO users(email,hash) VALUES(?,?)").run(r.data.email.toLowerCase(), hash);
  if (!out.changes) return res.status(400).json({ error: "Ro'yxatdan o'tib bo'lmadi" });
  startSession(res, out.lastInsertRowid);
});
app.post("/api/login", authLimit(), async (req, res) => {
  const r = Creds.extend({ code: z.string().regex(/^\d{6}$/).optional() }).safeParse(req.body);
  if (!r.success) return bad(res);
  const u = db.prepare("SELECT id,hash FROM users WHERE email=?").get(r.data.email.toLowerCase());
  const ok = await bcrypt.compare(r.data.password, u?.hash ?? DUMMY);
  if (!u || !ok) return res.status(401).json({ error: "Email yoki parol noto'g'ri" });
  if (blocked(u.id, r.data.code)) return res.status(401).json({ error: "2FA kodi noto'g'ri yoki kiritilmagan" });
  startSession(res, u.id);
});
app.post("/api/logout", auth, csrf, (req, res) => {
  db.prepare("DELETE FROM sessions WHERE id=?").run(req.sid);
  res.clearCookie(COOKIE, cookieOpts).json({});
});
app.get("/api/me", auth, (req, res) => {
  const done = db.prepare("SELECT lesson_id FROM progress WHERE user_id=?").all(req.uid).map((x) => x.lesson_id);
  res.set("Cache-Control", "no-store").json({ csrf: csrfFor(req.sid), done });
});
app.get("/api/lessons", auth, (req, res) => res.json(lessons.map(({ answer, ...l }) => l)));
app.post("/api/lessons/:id/answer", auth, csrf, (req, res) => {
  const lesson = lessons.find((l) => String(l.id) === req.params.id);
  const r = z.strictObject({ choice: z.int().min(0).max(5) }).safeParse(req.body);
  if (!lesson || !r.success) return res.status(400).json({ error: "Noto'g'ri so'rov" });
  const correct = r.data.choice === lesson.answer;
  if (correct) db.prepare("INSERT OR IGNORE INTO progress VALUES(?,?)").run(req.uid, lesson.id);
  res.json({ correct });
});

// O'quvchi kodi alohida, izolyatsiya qilingan (opaque origin) sahifada ishlaydi
app.get("/sandbox.html", (req, res) => {
  res.set("Content-Security-Policy", "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'self'");
  res.send(`<!doctype html><meta charset="utf-8"><script>addEventListener("message",e=>{if(e.source!==parent)return;document.open();document.write(e.data);document.close()},{once:true})</script>`);
});
app.use(express.static("public"));
app.use((req, res) => res.status(404).json({ error: "Topilmadi" }));
app.use((err, req, res, next) => {
  const id = randomUUID();
  appendFile("logs/error.log", JSON.stringify({ id, time: new Date().toISOString(), path: req.path, stack: err.stack }) + "\n", () => {});
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).json({ error: status === 500 ? "Ichki xatolik" : "Noto'g'ri so'rov", id });
});
if (NODE_ENV !== "test") app.listen(PORT, HOST, () => console.log(ORIGIN));
