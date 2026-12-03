import { parseArr, parseJson } from "../utils/json.js";

export const PATTERNS = ["Perfect Man", "Late Guest", "Ghost Shadow", "Left Over Eater"];
export const PD = ["FVG", "IFVG", "OB", "Breaker", "Mitigation Block", "Rejection Block", "Propulsion Block", "Liquidity", "Premium / Discount", "Old High / Low", "Other"];
// Each trade stores the confluences ticked on every timeframe BEFORE entering.
export const CONF = {
  "1D": ["SCB", "PDH/PDL taken"],
  "1H": ["SCB", "I.SMT", "E.SMT"],
  "15min": ["SCB", "I.SMT", "E.SMT"],
  "5min": ["SCB", "I.SMT", "E.SMT", "SMT", "IFVG"],
  "1min": ["I.SMT", "SMT", "MSS", "IFVG"],
};
export const COLS = "trade_date,direction,outcome,entry_price,exit_price,sl_price,tp_price,r_multiple,entry_time,close_time,duration_min,emotion,notes,sl_points,tp_points,planned_rr,mfe,mae,session,risk_pct,followed_plan,mistake,rating,screenshot,trade_type,confluences,entry_pattern,ny_gap_time,retracement,sl_pd_array,ath,inside_bar,inside_bar_tf,inside_bar_bias,invalidation,invalidation_types,reversal_time,reversal_gap_min,liq_point";
const COL_LIST = COLS.split(",");

// SQL is built once at start-up, not on every request
export const SQL = {
  list: "SELECT * FROM trades WHERE user_id=? ORDER BY entry_time DESC",
  insert: `INSERT INTO trades (user_id,${COLS}) VALUES (?,${COL_LIST.map(() => "?").join(",")})`,
  update: `UPDATE trades SET ${COL_LIST.map((c) => c + "=?").join(",")} WHERE id=? AND user_id=?`,
  remove: "DELETE FROM trades WHERE id=? AND user_id=?",
};

// Keeps only known timeframes / confluences, so bad data never gets saved
const cleanConf = (raw) => {
  const out = {};
  for (const [tf, list] of Object.entries(CONF)) {
    const got = raw && Array.isArray(raw[tf]) ? raw[tf] : [];
    const keep = list.filter((c) => got.includes(c));
    if (keep.length) out[tf] = keep;
  }
  return out;
};

// R multiple, duration and reversal gap are calculated here so they are always consistent
export function calc(t) {
  const num = (v) => (v === "" || v == null ? null : +v);
  const entry = +t.entry_price, exit = +t.exit_price, sl = num(t.sl_price);
  const move = t.direction === "BUY" ? exit - entry : entry - exit;
  const risk = sl != null ? Math.abs(entry - sl) : 0;
  const mins = (a, b) => Math.round((new Date(a) - new Date(b)) / 60000);
  const slp = sl != null ? +Math.abs(entry - sl).toFixed(2) : null;
  const tpp = num(t.tp_price) != null ? +Math.abs(+t.tp_price - entry).toFixed(2) : null;
  const isSL = t.outcome === "SL", ib = t.inside_bar ? 1 : 0, inv = t.invalidation ? 1 : 0, ret = isSL && t.retracement ? 1 : 0;
  const row = {
    trade_date: String(t.entry_time).slice(0, 10), direction: t.direction, outcome: t.outcome, entry_price: entry, exit_price: exit, sl_price: sl, tp_price: num(t.tp_price),
    r_multiple: risk ? +(move / risk).toFixed(2) : null, entry_time: t.entry_time, close_time: t.close_time, duration_min: Math.max(0, mins(t.close_time, t.entry_time)),
    emotion: t.emotion || "", notes: t.notes || "", sl_points: slp, tp_points: tpp, planned_rr: slp && tpp ? +(tpp / slp).toFixed(2) : null, mfe: num(t.mfe), mae: num(t.mae),
    session: t.session || "", risk_pct: num(t.risk_pct), followed_plan: t.followed_plan || "", mistake: t.mistake || "", rating: num(t.rating), screenshot: t.screenshot || "",
    trade_type: t.trade_type === "backtest" ? "backtest" : "forward", confluences: JSON.stringify(cleanConf(t.confluences)),
    entry_pattern: PATTERNS.includes(t.entry_pattern) ? t.entry_pattern : "", ny_gap_time: /^\d{2}:\d{2}$/.test(t.ny_gap_time || "") ? t.ny_gap_time : "",
    retracement: ret, sl_pd_array: ret && PD.includes(t.sl_pd_array) ? t.sl_pd_array : "", ath: t.ath ? 1 : 0,
    inside_bar: ib, inside_bar_tf: ib && ["1D", "1H", "15min"].includes(t.inside_bar_tf) ? t.inside_bar_tf : "", inside_bar_bias: ib && ["Yes", "No"].includes(t.inside_bar_bias) ? t.inside_bar_bias : "",
    invalidation: inv, invalidation_types: JSON.stringify(inv && Array.isArray(t.invalidation_types) ? ["I.SMT", "SMT"].filter((x) => t.invalidation_types.includes(x)) : []),
    reversal_time: t.reversal_time || "", reversal_gap_min: t.reversal_time ? mins(t.entry_time, t.reversal_time) : null, liq_point: String(t.liq_point || "").trim().slice(0, 120),
  };
  return COL_LIST.map((c) => row[c] ?? null);
}

export const valid = (t) => [t.direction === "BUY" || t.direction === "SELL", ["TP", "SL", "BE"].includes(t.outcome),
  t.entry_price !== "" && t.exit_price !== "" && Number.isFinite(+t.entry_price) && Number.isFinite(+t.exit_price),
  t.entry_time, t.close_time, new Date(t.close_time) >= new Date(t.entry_time)].every(Boolean);

export const tradeOut = (t) => ({ ...t, confluences: parseJson(t.confluences), invalidation_types: parseArr(t.invalidation_types) });
