import { Router } from "express";
import { db } from "../db/client.js";
import { auth } from "../middleware/auth.js";
import { ah } from "../utils/http.js";
import { parseJson } from "../utils/json.js";
import { cleanHabit, HINS, HUPD } from "../services/habits.js";

const router = Router();
router.use(auth);

const habitOut = (h) => ({ ...h, sched: parseJson(h.sched) });
const nextPos = async (uid) => (await db.execute({ sql: "SELECT COALESCE(MAX(position),0)+1 AS p FROM habits WHERE user_id=?", args: [uid] })).rows[0].p;

router.get("/", ah(async (req, res) => {
  const r = await db.execute({ sql: "SELECT * FROM habits WHERE user_id=? ORDER BY position,id", args: [req.uid] });
  res.json(r.rows.map(habitOut));
}));

router.post("/", ah(async (req, res) => {
  const c = cleanHabit(req.body || {});
  if (c.error) return res.status(400).json({ error: c.error });
  await db.execute({ sql: HINS, args: [req.uid, ...c.row, await nextPos(req.uid)] });
  res.json({ ok: true });
}));

router.post("/bulk", ah(async (req, res) => {
  const list = (Array.isArray(req.body?.habits) ? req.body.habits : []).slice(0, 20), cleaned = list.map(cleanHabit);
  const bad = cleaned.find((c) => c.error);
  if (!list.length || bad) return res.status(400).json({ error: bad ? bad.error : "Nothing to add" });
  const p = Number(await nextPos(req.uid));
  await db.batch(cleaned.map((c, i) => ({ sql: HINS, args: [req.uid, ...c.row, p + i] })), "write");
  res.json({ ok: true, added: cleaned.length });
}));

router.put("/reorder", ah(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  if (!ids.length) return res.status(400).json({ error: "No habit order provided" });
  const own = await db.execute({ sql: "SELECT id FROM habits WHERE user_id=?", args: [req.uid] });
  const set = new Set(own.rows.map((r) => Number(r.id)));
  if (ids.some((id) => !set.has(id))) return res.status(400).json({ error: "Invalid habit id" });
  await db.batch(ids.map((id, i) => ({ sql: "UPDATE habits SET position=? WHERE id=? AND user_id=?", args: [i + 1, id, req.uid] })), "write");
  res.json({ ok: true });
}));

// (\\d+) means "reorder" and "bulk" can never be mistaken for a habit id
router.put("/:id(\\d+)", ah(async (req, res) => {
  const c = cleanHabit(req.body || {});
  if (c.error) return res.status(400).json({ error: c.error });
  await db.execute({ sql: HUPD, args: [...c.row, req.params.id, req.uid] });
  res.json({ ok: true });
}));

router.delete("/:id(\\d+)", ah(async (req, res) => {
  await db.batch([
    { sql: "DELETE FROM habit_checkins WHERE habit_id=? AND user_id=?", args: [req.params.id, req.uid] },
    { sql: "DELETE FROM habits WHERE id=? AND user_id=?", args: [req.params.id, req.uid] },
  ], "write");
  res.json({ ok: true });
}));

export default router;
