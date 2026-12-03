import { Router } from "express";
import { db } from "../db/client.js";
import { auth } from "../middleware/auth.js";
import { ah } from "../utils/http.js";
import { SQL, calc, valid, tradeOut } from "../services/trades.js";

const router = Router();
router.use(auth);

router.get("/", ah(async (req, res) => {
  const r = await db.execute({ sql: SQL.list, args: [req.uid] });
  res.json(r.rows.map(tradeOut));
}));

router.post("/", ah(async (req, res) => {
  if (!valid(req.body || {})) return res.status(400).json({ error: "Check direction, outcome, prices and times (close must be after entry)" });
  await db.execute({ sql: SQL.insert, args: [req.uid, ...calc(req.body)] });
  res.json({ ok: true });
}));

router.put("/:id(\\d+)", ah(async (req, res) => {
  if (!valid(req.body || {})) return res.status(400).json({ error: "Check direction, outcome, prices and times" });
  const r = await db.execute({ sql: SQL.update, args: [...calc(req.body), req.params.id, req.uid] });
  if (!r.rowsAffected) return res.status(404).json({ error: "Trade not found" });
  res.json({ ok: true });
}));

router.delete("/:id(\\d+)", ah(async (req, res) => {
  await db.execute({ sql: SQL.remove, args: [req.params.id, req.uid] });
  res.json({ ok: true });
}));

export default router;
