import { Router } from "express";
import { db } from "../db/client.js";
import { auth } from "../middleware/auth.js";
import { ah } from "../utils/http.js";
import { parseJson } from "../utils/json.js";
import { isDate, addDays } from "../services/habits.js";

const router = Router();
router.use(auth);

// A day unlocks at 00:00 Sri Lanka time
const SL_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" });

router.get("/", ah(async (req, res) => {
  const r = await db.execute({ sql: "SELECT habit_id,check_date,status,value FROM habit_checkins WHERE user_id=?", args: [req.uid] });
  res.json(r.rows);
}));

// status "done" ticks the day, an empty status clears it (there is no skip: not ticked = missed)
router.put("/", ah(async (req, res) => {
  const { date, status, value } = req.body || {};
  const habit_id = Number(req.body?.habit_id);
  if (!isDate(date)) return res.status(400).json({ error: "Invalid date" });
  if (!Number.isInteger(habit_id) || habit_id < 1) return res.status(404).json({ error: "Habit not found" });
  if (date > SL_DAY.format(new Date())) return res.status(400).json({ error: "This day unlocks at 00:00 Sri Lanka time" });
  if (status && status !== "done") return res.status(400).json({ error: "Invalid status" });

  const h = await db.execute({ sql: "SELECT id,sched_type,sched,start_date,end_date FROM habits WHERE id=? AND user_id=?", args: [habit_id, req.uid] });
  if (!h.rows.length) return res.status(404).json({ error: "Habit not found" });

  // Repeat-interval habits (weight, waist...): a new entry unlocks only N days after the previous entry
  const hb = h.rows[0];
  if (status === "done" && hb.sched_type === "interval") {
    const sc = parseJson(hb.sched), every = Math.max(1, +sc.every || 7), anchor = hb.start_date; // first entry unlocks on the start date
    const ex = (await db.execute({ sql: "SELECT check_date FROM habit_checkins WHERE habit_id=? AND user_id=? AND status='done'", args: [habit_id, req.uid] })).rows.map((r) => r.check_date).sort();
    if (hb.end_date && date > hb.end_date) return res.status(400).json({ error: "This habit has ended" });
    if (!ex.includes(date)) {
      const prev = ex.filter((x) => x < date).pop(), next = ex.find((x) => x > date), unlock = prev ? addDays(prev, every) : anchor;
      if (date < unlock) return res.status(400).json({ error: `Locked. This unlocks on ${unlock}` });
      if (next && addDays(date, every) > next) return res.status(400).json({ error: `Too close to your next entry on ${next}` });
    }
  }

  if (!status) {
    await db.execute({ sql: "DELETE FROM habit_checkins WHERE habit_id=? AND check_date=? AND user_id=?", args: [habit_id, date, req.uid] });
  } else {
    const v = value === "" || value == null || !Number.isFinite(+value) ? null : +value;
    await db.execute({
      sql: `INSERT INTO habit_checkins (user_id,habit_id,check_date,status,value) VALUES (?,?,?,?,?)
            ON CONFLICT(habit_id,check_date) DO UPDATE SET status=excluded.status,value=excluded.value`,
      args: [req.uid, habit_id, date, status, v],
    });
  }
  res.json({ ok: true });
}));

export default router;
