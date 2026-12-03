import { Router } from "express";
import bcrypt from "bcryptjs";
import { db } from "../db/client.js";
import { signToken } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { ah } from "../utils/http.js";

const router = Router();
// 20 attempts per 15 minutes per IP stops password guessing without bothering normal users
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Compared against when the email does not exist, so response time does not reveal which emails are registered
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

router.post("/register", limiter, ah(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (typeof email !== "string" || !EMAIL.test(email.trim()) || email.length > 120) return res.status(400).json({ error: "Enter a valid email address" });
  if (typeof password !== "string" || password.length < 6 || password.length > 128) return res.status(400).json({ error: "Email and a 6+ character password required" });
  const cleanName = String(name || "").trim().slice(0, 60);
  const mail = email.trim().toLowerCase();
  try {
    const r = await db.execute({ sql: "INSERT INTO users (name,email,password_hash) VALUES (?,?,?)", args: [cleanName, mail, await bcrypt.hash(password, 10)] });
    res.json(signToken({ id: Number(r.lastInsertRowid), name: cleanName, email: mail }));
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e?.message))) return res.status(409).json({ error: "Email already registered" });
    throw e;
  }
}));

router.post("/login", limiter, ah(async (req, res) => {
  const { email = "", password = "" } = req.body || {};
  const r = await db.execute({ sql: "SELECT id,name,email,password_hash FROM users WHERE email=?", args: [String(email).trim().toLowerCase()] });
  const u = r.rows[0];
  const ok = await bcrypt.compare(String(password), u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) return res.status(401).json({ error: "Wrong email or password" });
  res.json(signToken(u));
}));

export default router;
