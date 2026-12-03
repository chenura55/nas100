export const SCHEDS = ["daily", "weekdays", "weekly_count", "custom_week", "interval"];
export const HCOLS = "name,kind,unit,sched_type,sched,start_date,end_date,skips_per_month";
const HLIST = HCOLS.split(",");
export const HINS = `INSERT INTO habits (user_id,${HCOLS},position) VALUES (?,${HLIST.map(() => "?").join(",")},?)`;
export const HUPD = `UPDATE habits SET ${HLIST.map((c) => c + "=?").join(",")} WHERE id=? AND user_id=?`;

export const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
export const clampInt = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export const addDays = (s, n) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10);

// Habits only store the schedule. Streaks, completion rates and badges are calculated in the app from the saved records.
export function cleanHabit(b) {
  const name = String(b.name || "").trim().slice(0, 60);
  if (!name) return { error: "Give the habit a name" };
  if (!isDate(b.start_date)) return { error: "Pick a valid start date" };
  const end = b.end_date ? b.end_date : null;
  if (end && (!isDate(end) || end < b.start_date)) return { error: "End date must be on or after the start date" };
  const type = SCHEDS.includes(b.sched_type) ? b.sched_type : "daily", s = b.sched || {};
  const days = [...new Set((Array.isArray(s.days) ? s.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  let sched = {};
  if (type === "weekdays") { if (!days.length) return { error: "Pick at least one weekday" }; sched = { days }; }
  else if (type === "weekly_count") sched = { target: clampInt(s.target, 1, 7, 3) };
  else if (type === "custom_week") { if (!days.length) return { error: "Pick at least one weekday" }; sched = { days, target: clampInt(s.target, 1, days.length, days.length) }; }
  else if (type === "interval") sched = { every: clampInt(s.every, 2, 365, 7), anchor: isDate(s.anchor) ? s.anchor : b.start_date };
  const kind = b.kind === "value" ? "value" : "check";
  return { row: [name, kind, kind === "value" ? String(b.unit || "").trim().slice(0, 12) : "", type, JSON.stringify(sched), b.start_date, end, 0] };
}
