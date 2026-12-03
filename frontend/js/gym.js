/* ================= GYM TRACKER ================= */
/*GYM-ENGINE-START*/
/* Engine: pure functions. Everything is calculated from the habits + check-ins saved in the database. */
const gD = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const gS = (t) => new Date(t).toISOString().slice(0, 10);
const gAdd = (s, n) => gS(gD(s) + n * 864e5);
const gDiff = (a, b) => Math.round((gD(a) - gD(b)) / 864e5);
const gDow = (s) => new Date(gD(s)).getUTCDay();
const gMon = (s) => gAdd(s, -((gDow(s) + 6) % 7));
const gM1 = (s) => s.slice(0, 7) + "-01";
const gMEnd = (m) => gS(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0));
const gNextM = (m1) => gS(Date.UTC(+m1.slice(0, 4), +m1.slice(5, 7), 1));
const gyDay = (h) => ["daily", "weekdays", "interval"].includes(h.sched_type);

// Is the habit scheduled (or available, for weekly habits) on this date?
function gySched(h, d, x) {
  if (d < h.start_date || (h.end_date && d > h.end_date)) return false;
  const s = h.sched || {}, w = gDow(d);
  if (h.sched_type === "weekdays" || h.sched_type === "custom_week") return (s.days || []).includes(w);
  if (h.sched_type === "interval") return !!(x && x.IV && x.IV[h.id] && x.IV[h.id].dues.has(d)); // due dates follow your ticks (see gyIvInfo)
  return true; // daily, weekly_count
}
// Repeat-interval habits (weight, waist, any "every N days" habit): the first entry unlocks on the first due date,
// then every next entry unlocks N days AFTER the day you actually ticked. Until then the boxes stay locked.
// dues = due dates used for streaks. open = the day the next entry unlocks.
function gyIvInfo(h, C, t) {
  const every = (h.sched || {}).every || 7, ds = Object.keys(C).sort(), dues = new Set(), ful = new Map();
  let open = h.start_date; // the very first entry unlocks on the start date
  for (let g = 0; g < 2000; g++) {
    dues.add(open);
    const f = ds.find((d) => d >= open);
    if (!f) break;
    ful.set(open, f); // this due date was fulfilled by the entry on day f
    open = gAdd(f, every);
  }
  for (let d = gAdd(open, every), n = 0; n < 60; d = gAdd(d, every), n++) if (d > t) dues.add(d); // future due dates, so weeks/months stay "in progress"
  return { dues, open, ful };
}
// Can this date be ticked? Yes if it already has an entry (edit/clear), otherwise only when at least N days have passed since the previous entry (and N days remain before the next one).
function gyCanTick(h, d, x) {
  if (x.C[h.id]?.[d]) return true;
  if (d > x.today || d < h.start_date || (h.end_date && d > h.end_date)) return false;
  if (h.sched_type !== "interval") return true;
  const s = h.sched || {}, every = s.every || 7, ds = Object.keys(x.C[h.id] || {}), prev = ds.filter((k) => k < d).sort().pop(), next = ds.filter((k) => k > d).sort()[0];
  if (prev ? gDiff(d, prev) < every : d < h.start_date) return false;
  if (next && gDiff(next, d) < every) return false;
  return true;
}
// Context: check-ins indexed by habit/date. Only "done" check-ins exist: a day that is not ticked is a miss.
function gyCtx(H, K, t) {
  const C = {}; K.forEach((c) => { if (c.status === "done") (C[c.habit_id] = C[c.habit_id] || {})[c.check_date] = c; });
  const IV = {}; H.forEach((h) => { if (h.sched_type === "interval") IV[h.id] = gyIvInfo(h, C[h.id] || {}, t); });
  return { H, C, today: t, IV };
}
// Outcome of one scheduled day for a daily-type habit: done | fail | pending | null (not scheduled)
function gyOut(h, d, x) {
  if (!gySched(h, d, x)) return null;
  if (x.C[h.id]?.[d]) return "done";
  // repeat-interval habits: done once ticked (even a little late); missed only if still not ticked 3+ days after it unlocked
  if (h.sched_type === "interval") { const iv = x.IV[h.id]; if (iv && iv.ful.has(d)) return "done"; return gDiff(x.today, d) > 2 ? "fail" : "pending"; }
  return d >= x.today ? "pending" : "fail";
}
// Outcome of one Mon-Sun week for a weekly habit
function gyWeek(h, mon, x) {
  const s = h.sched || {}, av = [];
  for (let i = 0; i < 7; i++) { const d = gAdd(mon, i); if (gySched(h, d, x)) av.push(d); }
  if (!av.length) return null;
  let done = 0, rem = 0;
  av.forEach((d) => { if (x.C[h.id]?.[d]) done++; else if (d >= x.today) rem++; });
  const need = Math.min(s.target || 1, av.length);
  return { status: done >= need ? "ok" : done + rem < need ? "fail" : "pending", done, need, avail: av.length };
}
// Per habit: current streak, longest streak, completion %
function gyHabitStats(h, x) {
  const to = h.end_date && h.end_date < x.today ? h.end_date : x.today, r = { cur: 0, best: 0, done: 0, fail: 0, cd: 0, ce: 0, unit: gyDay(h) ? "day" : "week" };
  if (gyDay(h)) {
    for (let d = h.start_date; d <= to; d = gAdd(d, 1)) {
      const o = gyOut(h, d, x); if (!o) continue;
      if (o === "done") { r.cur++; r.best = Math.max(r.best, r.cur); r.done++; r.cd++; r.ce++; }
      else if (o === "fail") { r.cur = 0; r.fail++; r.ce++; }
    }
  } else {
    for (let m = gMon(h.start_date); m <= to; m = gAdd(m, 7)) {
      const w = gyWeek(h, m, x); if (!w) continue;
      if (w.status === "ok") { r.cur++; r.best = Math.max(r.best, r.cur); r.done++; r.cd += Math.min(w.done, w.need); r.ce += w.need; }
      else if (w.status === "fail") { r.cur = 0; r.fail++; r.cd += Math.min(w.done, w.need); r.ce += w.need; }
    }
  }
  r.pct = r.ce ? (r.cd / r.ce) * 100 : null;
  return r;
}
// Overall streak. A day is PERFECT only when every daily-type habit scheduled that day is ticked. One missed habit = a missed day.
function gyOverall(x) {
  const dh = x.H.filter(gyDay), r = { cur: 0, best: 0, days: 0, miss: 0, at: {}, first: null, comeback: null };
  if (!dh.length) return r;
  const first = dh.reduce((a, h) => (h.start_date < a ? h.start_date : a), "9999-99-99");
  for (let d = first; d <= x.today; d = gAdd(d, 1)) {
    const o = dh.map((h) => gyOut(h, d, x)).filter(Boolean); if (!o.length) continue;
    if (o.includes("fail")) { r.cur = 0; r.miss++; }
    else if (o.includes("pending")) continue;
    else { r.cur++; r.days++; r.best = Math.max(r.best, r.cur); if (!r.at[r.cur]) r.at[r.cur] = d; if (!r.first) r.first = d; if (r.cur === 7 && r.miss > 0 && !r.comeback) r.comeback = d; }
  }
  return r;
}
// Perfect / missed days inside a date range (today is not counted until every habit is ticked)
function gyDayTally(from, to, x) {
  const dh = x.H.filter(gyDay), r = { perfect: 0, miss: 0 };
  for (let d = from; d <= to; d = gAdd(d, 1)) {
    const o = dh.map((h) => gyOut(h, d, x)).filter(Boolean); if (!o.length) continue;
    if (o.includes("fail")) r.miss++; else if (!o.includes("pending")) r.perfect++;
  }
  return r;
}
// Everything in a date range. weekly habits count in a range when the Thursday of their week is inside it.
function gyRange(from, to, x, weekly = true) {
  const r = { done: 0, fail: 0, pend: 0, cd: 0, ce: 0 };
  x.H.forEach((h) => {
    if (gyDay(h)) {
      for (let d = from; d <= to; d = gAdd(d, 1)) {
        const o = gyOut(h, d, x); if (!o) continue;
        if (o === "done") { r.done++; r.cd++; r.ce++; } else if (o === "fail") { r.fail++; r.ce++; } else r.pend++;
      }
    } else if (weekly) {
      for (let m = gMon(from); m <= to; m = gAdd(m, 7)) {
        const th = gAdd(m, 3); if (th < from || th > to) continue;
        const w = gyWeek(h, m, x); if (!w) continue;
        if (w.status === "ok") { r.done++; r.cd += Math.min(w.done, w.need); r.ce += w.need; }
        else if (w.status === "fail") { r.fail++; r.cd += Math.min(w.done, w.need); r.ce += w.need; }
        else r.pend++;
      }
    }
  });
  r.pct = r.ce ? (r.cd / r.ce) * 100 : null;
  r.complete = r.done > 0 && r.fail === 0 && r.pend === 0;
  return r;
}
// Badges. Everything is calculated from the saved habits + check-ins, so edits and deletes are always reflected.
const gyPerfectDay = (d, x) => { const o = x.H.filter(gyDay).map((h) => gyOut(h, d, x)).filter(Boolean); return o.length > 0 && !o.includes("fail") && !o.includes("pending"); };
function gyBadges(x) {
  const B = { run: 0, n: { ticks: 0, values: 0 }, ov: gyOverall(x) }; GBADGE.forEach((b) => (B[b.k] = []));
  if (!x.H.length) return B;
  const first = x.H.reduce((a, h) => (h.start_date < a ? h.start_date : a), "9999-99-99"), t = x.today, ov = B.ov;
  for (let m = gMon(first); m <= t; m = gAdd(m, 7)) if (gyRange(m, gAdd(m, 6), x).complete) B.week.push({ from: m, to: gAdd(m, 6) });
  let run = [];
  for (let m = gM1(first); m <= t; m = gNextM(m)) {
    const to = gMEnd(m), r = gyRange(m, to, x);
    if (r.complete) { B.month.push({ from: m, to }); run.push(m); if (run.length === 12) { B.year.push({ from: run[0], to }); run = []; } }
    else if (m === gM1(t) && r.fail === 0) { /* current month still in progress */ }
    else run = [];
  }
  B.run = run.length;
  let wr = 0, prev = null; // 4 perfect weeks in a row
  B.week.forEach((w) => { wr = prev && gDiff(w.from, prev) === 7 ? wr + 1 : 1; prev = w.from; if (wr === 4) { B.weeks4.push({ from: gAdd(w.from, -21), to: w.to }); wr = 0; } });
  if (ov.first) B.first.push({ from: ov.first, to: ov.first });
  [[3, "s3"], [7, "s7"], [14, "s14"], [30, "s30"], [100, "s100"]].forEach(([n, k]) => { if (ov.at[n]) B[k].push({ from: ov.at[n], to: ov.at[n] }); });
  if (ov.comeback) B.comeback.push({ from: ov.comeback, to: ov.comeback });
  for (let d = first; d < t; d = gAdd(d, 1)) if (gDow(d) === 6 && gyPerfectDay(d, x) && gyPerfectDay(gAdd(d, 1), x)) B.weekend.push({ from: d, to: gAdd(d, 1) });
  const all = []; x.H.forEach((h) => Object.entries(x.C[h.id] || {}).forEach(([d, c]) => all.push([d, c.value != null])));
  all.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  [[100, "ticks100"], [500, "ticks500"]].forEach(([n, k]) => { if (all.length >= n) B[k].push({ from: all[n - 1][0], to: all[n - 1][0] }); });
  const vals = all.filter((a) => a[1]); if (vals.length >= 10) B.data.push({ from: vals[9][0], to: vals[9][0] });
  B.n = { ticks: all.length, values: vals.length };
  return B;
}
/*GYM-ENGINE-END*/

/* ---- UI ---- */
const GWD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], GORD = [1, 2, 3, 4, 5, 6, 0];
const gyNum = (v) => +(+v).toFixed(2);
const gyM = () => S.gy.m || today().slice(0, 7);
const gyX = () => gyCtx(S.habits, S.checkins, today());
const gyMonthName = (m) => new Date(m + "-01T12:00:00Z").toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });
const gyDays = (s) => GORD.filter((d) => (s.days || []).includes(d)).map((d) => GWD[d]);
const gyPct = (p) => (p == null ? "–" : Math.round(p) + "%");
function gyDesc(h) {
  const s = h.sched || {};
  return ({ daily: "Every day", weekdays: gyDays(s).join(" · "), weekly_count: `${s.target}× per week, any days`, custom_week: `${s.target} of ${gyDays(s).join("/")} each week`, interval: `First entry on the start date, then unlocks ${s.every} days after each tick` })[h.sched_type] || "Every day";
}
function gyShort(h) {
  const s = h.sched || {};
  const t = ({ daily: "daily", weekdays: gyDays(s).map((d) => d.slice(0, 2)).join(" "), weekly_count: `${s.target}×/week`, custom_week: `${s.target} of ${(s.days || []).length} days`, interval: `every ${s.every}d` })[h.sched_type] || "daily";
  return t + (h.kind === "value" && h.unit ? " · " + h.unit : "");
}

const GBADGE = [
  { k: "first", name: "First Step", tier: "bronze", glyph: "1", desc: "Complete your first perfect day (every habit ticked)", goal: 1 },
  { k: "s3", name: "Spark", tier: "bronze", glyph: "3", desc: "3 perfect days in a row", goal: 3, streak: 1 },
  { k: "s7", name: "Hot Streak", tier: "bronze", glyph: "7", desc: "7 perfect days in a row", goal: 7, streak: 1 },
  { k: "week", name: "Week Warrior", tier: "bronze", glyph: "7D", desc: "Finish every scheduled habit for a whole week" },
  { k: "weekend", name: "Weekend Warrior", tier: "bronze", glyph: "WW", desc: "Tick every habit on a Saturday and the Sunday after it" },
  { k: "ticks100", name: "Tick Machine", tier: "bronze", glyph: "100", desc: "Tick 100 boxes in total", goal: 100 },
  { k: "data", name: "Data Driven", tier: "bronze", glyph: "DD", desc: "Log 10 values (weight, waist…)", goal: 10 },
  { k: "s14", name: "Unstoppable", tier: "silver", glyph: "14", desc: "14 perfect days in a row", goal: 14, streak: 1 },
  { k: "comeback", name: "Comeback Kid", tier: "silver", glyph: "CK", desc: "Miss a day, then bounce back with a 7-day streak" },
  { k: "weeks4", name: "Power Month", tier: "silver", glyph: "4W", desc: "4 perfect weeks in a row" },
  { k: "month", name: "Monthly Master", tier: "silver", glyph: "1M", desc: "Complete a full calendar month with no missed days" },
  { k: "ticks500", name: "Tick Titan", tier: "silver", glyph: "500", desc: "Tick 500 boxes in total", goal: 500 },
  { k: "s30", name: "Iron Will", tier: "gold", glyph: "30", desc: "30 perfect days in a row", goal: 30, streak: 1 },
  { k: "s100", name: "Centurion", tier: "gold", glyph: "100", desc: "100 perfect days in a row", goal: 100, streak: 1 },
  { k: "year", name: "Annual Legend", tier: "gold", glyph: "1Y", desc: "Complete 12 months in a row" },
];
/* Progressive mission levels (kept alongside classic badges) */
const GLEVELS = [
  { n: 1,  name: "THE STARTER",          sub: "Month 1: Build the foundation.",                    unlock: "85% daily mission completion",   key: "l1" },
  { n: 2,  name: "THE DISCIPLINED",      sub: "Month 2: Establish consistent habits.",             unlock: "4 successful weeks",              key: "l2" },
  { n: 3,  name: "THE CONSISTENT",       sub: "Month 3: Follow your system even when motivation disappears.", unlock: "85% monthly completion", key: "l3" },
  { n: 4,  name: "THE WARRIOR",          sub: "Build strength and improve performance.",           unlock: "30 perfect days total",           key: "l4" },
  { n: 5,  name: "THE MACHINE",          sub: "Make your habits automatic.",                       unlock: "60-day overall streak",            key: "l5" },
  { n: 6,  name: "THE HALF-YEAR CHAMPION", sub: "Complete six months without abandoning the system.", unlock: "6 complete months",            key: "l6" },
  { n: 7,  name: "THE MENTAL BEAST",     sub: "Master your difficult days.",                       unlock: "Comeback after a miss + 14-day run", key: "l7" },
  { n: 8,  name: "THE CONSISTENCY KING", sub: "Maintain your habits through imperfect weeks.",     unlock: "8 perfect weeks total",           key: "l8" },
  { n: 9,  name: "THE ATHLETE",          sub: "Improve fitness and physical performance.",         unlock: "25 value logs (weight, cm…)",     key: "l9" },
  { n: 10, name: "THE FINISHER",         sub: "Stay committed when progress feels slow.",          unlock: "100 perfect days total",          key: "l10" },
  { n: 11, name: "THE UNBREAKABLE",      sub: "Protect your routines under pressure.",             unlock: "100-day overall streak",           key: "l11" },
  { n: 12, name: "THE TRANSFORMED",      sub: "Complete the full 365-day mission.",                unlock: "365 active days tracked",         key: "l12" },
];
function gyLevels(x) {
  const B = gyBadges(x), ov = B.ov, t = x.today;
  const first = x.H.length ? x.H.reduce((a, h) => (h.start_date < a ? h.start_date : a), "9999-99-99") : t;
  const daysTracked = Math.max(0, gDiff(t, first) + 1);
  // Rolling / period stats
  const last30from = gAdd(t, -29), r30 = gyRange(last30from, t, x, false);
  const mo = gyRange(gM1(t), gMEnd(t.slice(0, 7)), x);
  const dayPct = r30.ce ? (r30.cd / r30.ce) * 100 : 0;
  const monthPct = mo.ce ? (mo.cd / mo.ce) * 100 : 0;
  const perfectDays = (() => { let n = 0; for (let d = first; d <= t; d = gAdd(d, 1)) if (gyPerfectDay(d, x)) n++; return n; })();
  const ok = {
    l1: dayPct >= 85,
    l2: B.week.length >= 4,
    l3: monthPct >= 85 && mo.ce > 0,
    l4: perfectDays >= 30,
    l5: ov.best >= 60 || ov.cur >= 60,
    l6: B.month.length >= 6,
    l7: !!ov.comeback && (ov.cur >= 14 || ov.best >= 14),
    l8: B.week.length >= 8,
    l9: B.n.values >= 25,
    l10: perfectDays >= 100,
    l11: ov.best >= 100 || ov.cur >= 100,
    l12: daysTracked >= 365 && B.month.length >= 10,
  };
  // Sequential: unlock next only if previous is earned
  let max = 0;
  for (let i = 0; i < GLEVELS.length; i++) {
    if (ok[GLEVELS[i].key]) max = i + 1;
    else break;
  }
  return { ok, max, dayPct, monthPct, perfectDays, daysTracked, weekCount: B.week.length, monthCount: B.month.length, values: B.n.values, streak: ov.cur, best: ov.best };
}
function gyMedal(tier, glyph, locked, size = 84) {
  const c = { bronze: ["#f0b27a", "#9a5a22"], silver: ["#f3f6fa", "#8493a8"], gold: ["#ffe38a", "#c98a00"] }[tier], id = "gm" + ++gid;
  return `<svg viewBox="0 0 100 124" width="${size}" height="${Math.round(size * 1.24)}" style="${locked ? "filter:grayscale(1) opacity(.3)" : `filter:drop-shadow(0 6px 14px ${c[1]}99)`}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs><path d="M28 0h17l15 46H43zM72 0H55L40 46h17z" fill="#7c3aed"/><circle cx="50" cy="78" r="38" fill="url(#${id})"/><circle cx="50" cy="78" r="30" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3"/><text x="50" y="88" text-anchor="middle" font-size="${glyph.length > 2 ? 19 : glyph.length > 1 ? 25 : 32}" font-weight="700" fill="#2a1a00" font-family="DM Sans,sans-serif">${glyph}</text></svg>`;
}
const gyBadgeTotals = () => { const B = gyBadges(gyX()); return Object.fromEntries(GBADGE.map((b) => [b.k, B[b.k].length])); };

function dashBadges(x) {
  if (!S.habits.length) return "";
  const B = gyBadges(x), L = gyLevels(x);
  const earnedLv = GLEVELS.filter((lv) => L.max >= lv.n);
  const earnedBg = GBADGE.filter((b) => B[b.k].length).map((b) => ({ b, n: B[b.k].length }));
  if (!earnedLv.length && !earnedBg.length) {
    return `<div class="card" style="margin-bottom:16px"><div class="ph" style="align-items:center"><div class="ct">Achievements</div><button class="pill sm" data-nav="gym" data-gtab="badges">View all</button></div>
      <div class="empty sm" style="padding:18px 0">${ico("trophy", "gold")} Tick every habit for a perfect day to earn your first badge</div></div>`;
  }
  const lvRow = earnedLv.length ? `<div class="lbl" style="margin:0 0 8px">Mission levels · ${L.max}/12</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">${earnedLv.map((lv) => `<span class="chip" style="background:#7c3aed33;border:1px solid #a78bfa55"><b>L${String(lv.n).padStart(2,"0")}</b>&nbsp;${lv.name}</span>`).join("")}</div>` : "";
  const bgRow = earnedBg.length ? `<div class="lbl" style="margin:0 0 8px">Badges earned · ${earnedBg.length}/${GBADGE.length}</div>
    <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end">${earnedBg.map(({ b, n }) => `<div style="text-align:center;width:72px" title="${esc(b.desc)}">${gyMedal(b.tier, b.glyph, false, 52)}<div style="font-size:11px;margin-top:4px;line-height:1.2;color:var(--text)">${esc(b.name)}${n > 1 ? ` ×${n}` : ""}</div></div>`).join("")}</div>` : "";
  return `<div class="card" style="margin-bottom:16px"><div class="ph" style="align-items:center"><div class="ct">Earned achievements</div><button class="pill sm" data-nav="gym" data-gtab="badges">View all</button></div>
    ${lvRow}${bgRow}</div>`;
}

// One tick box. Used in the sheet and the Today card.
function gyBtn(h, d, x, big, opt) {
  if (d > x.today) return ""; // locked: tomorrow's box only appears at 00:00 Sri Lanka time
  const c = x.C[h.id]?.[d], val = c && c.value != null ? gyNum(c.value) : "";
  let k = "", txt = "";
  if (c) { k = "done"; txt = val !== "" ? val : ico("check"); }
  else if (opt) { k = "opt"; txt = ico("plus"); }
  else if (gyOut(h, d, x) === "fail") { k = "miss"; txt = "·"; }
  if (!c && h.sched_type === "interval") { k += " ul"; txt = ico("lock-open"); } // unlocked and waiting for your entry
  return `<button class="gy-b ${k} ${big ? "big" : ""} ${String(val).length > 3 ? "sm" : ""}" data-gc="${h.id}|${d}">${txt}</button>`;
}

function gyToday(x) {
  const t = x.today, iv = (h) => h.sched_type === "interval", act = (h) => h.start_date <= t && (!h.end_date || h.end_date >= t);
  const items = x.H.filter((h) => (iv(h) ? !!x.C[h.id]?.[t] || gyCanTick(h, t, x) : gySched(h, t, x))), extra = x.H.filter((h) => h.kind === "value" && !iv(h) && !gySched(h, t, x) && act(h)), locked = x.H.filter((h) => iv(h) && act(h) && !items.includes(h));
  const lk = (h) => `<div class="gy-ti"><div class="m"><b>${esc(h.name)}</b><small>${esc(gyShort(h))} · Locked until ${x.IV[h.id].open}</small></div><button class="gy-b big lk" disabled>${ico("lock-closed")}</button></div>`;
  const sub = (h) => {
    if (!gyDay(h)) { const w = gyWeek(h, gMon(t), x); return w ? `${w.done}/${w.need} this week` : ""; }
    return `${ico("fire", "fire")} ${gyHabitStats(h, x).cur}-day streak`;
  };
  const outs = items.filter(gyDay).map((h) => gyOut(h, t, x)), left = outs.filter((o) => o !== "done").length;
  const note = outs.length ? (left ? ` · ${left} left for a perfect day` : " · Perfect day!") : "";
  return `<div class="card" style="margin-bottom:16px"><div class="ct">Today · ${nice(t).split(",")[0]} ${+t.slice(8)}${note}</div>${items.map((h) => `<div class="gy-ti"><div class="m"><b>${esc(h.name)}</b><small>${esc(gyShort(h))} · ${sub(h)}</small></div>${gyBtn(h, t, x, true)}</div>`).join("")}${extra.map((h) => `<div class="gy-ti"><div class="m"><b>${esc(h.name)}</b><small>Optional entry · not due today</small></div>${gyBtn(h, t, x, true, true)}</div>`).join("")}${locked.map(lk).join("")}${!items.length && !extra.length && !locked.length ? `<div class="empty sm">Nothing scheduled today. Enjoy your rest day ${ico("moon")}</div>` : ""}</div>`;
}

const gyViewToggle = () => (isMob() ? `<div style="margin:0 0 10px"><button class="pill sm on" id="gview">${S.gy.grid ? "Switch to day cards" : "Switch to table view"}</button></div>` : "");
// One tick box with its habit name, used inside the day cards. Returns "" when the habit does not apply that day.
function gyChip(h, d, x) {
  const due = gySched(h, d, x), done = !!x.C[h.id]?.[d];
  let b;
  if (h.sched_type === "interval") { if (d > x.today) return ""; b = done || gyCanTick(h, d, x) ? gyBtn(h, d, x, false, !due && !done) : due && x.IV[h.id]?.ful.has(d) ? `<button class="gy-b done ghost" disabled>${ico("check")}</button>` : `<button class="gy-b lk" disabled>${ico("lock-closed")}</button>`; }
  else if (due) b = gyBtn(h, d, x);
  else if (h.kind === "value") b = gyBtn(h, d, x, false, true);
  else return "";
  return `<div class="gy-ch"><span>${esc(h.name)}</span>${b}</div>`;
}
function gyCards(x, H, st, tally, first, last) {
  const t = x.today, dayH = H.filter(gyDay), u = (n, k) => `${n} ${k}${n === 1 ? "" : "s"}`;
  const sum = H.map((h) => { const a = st[h.id], m = gyHabitMonth(h, first, last, x); return `<div class="gy-er"><div style="flex:1;min-width:0"><b>${esc(h.name)}</b><div class="lbl">${esc(gyShort(h))}</div></div><div style="text-align:right"><b>${ico("fire", "fire")} ${u(a.cur, a.unit)}</b><div class="lbl">${m.done}/${m.total} ${m.unit}s this month</div></div></div>`; }).join("");
  let cards = "";
  for (let d = last < t ? last : t; d >= first; d = gAdd(d, -1)) {
    const dow = gDow(d), outs = dayH.map((h) => gyOut(h, d, x)).filter(Boolean), bad = outs.includes("fail"), good = outs.length && !bad && !outs.includes("pending"), med = dow === 0 && gyRange(gAdd(d, -6), d, x).complete, chips = H.map((h) => gyChip(h, d, x)).join("");
    if (!chips) continue;
    cards += `<div class="card gy-dc ${d === t ? "gy-dtoday" : ""} ${bad ? "gy-dmiss" : ""}"><div class="gy-dh"><b>${GWD[dow]} ${+d.slice(8)}${d === t ? ' <span class="lbl">· Today</span>' : ""}</b><span class="gy-ic">${bad ? ico("x-circle", "no") : good ? ico("check-circle", "ok") : ""}${med ? ico("trophy", "gold") : ""}</span></div><div class="gy-dg">${chips}</div></div>`;
  }
  return `<p class="lbl" style="margin:0 2px 10px">This month: <b class="up">${tally.perfect} perfect day${tally.perfect === 1 ? "" : "s"}</b> · <b class="dn">${tally.miss} missed day${tally.miss === 1 ? "" : "s"}</b>. A day counts as missed if even one habit is not ticked.</p>
    <div class="card" style="margin-bottom:12px"><div class="ct">Habit summary</div>${sum}</div>${cards || `<div class="card empty sm">Nothing to tick in this month yet</div>`}
    <p class="lbl" style="margin:10px 2px">Tap a box to tick it, tap again to clear. ${ico("lock-closed")} means that habit is still locked until its repeat interval has passed.</p>`;
}
function gyCell(h, d, x) {
  const due = gySched(h, d, x), done = !!x.C[h.id]?.[d];
  if (h.sched_type === "interval") {
    if (d > x.today) return x.IV[h.id]?.open === d ? `<td class="gy-off" title="Unlocks on this day">${ico("lock-closed")}<small>unlocks</small></td>` : `<td class="gy-off">–</td>`;
    if (done || gyCanTick(h, d, x)) return `<td>${gyBtn(h, d, x, false, !due && !done)}</td>`;
    if (due && x.IV[h.id]?.ful.has(d)) return `<td><button class="gy-b done ghost" disabled>${ico("check")}</button></td>`;
    return `<td class="gy-off" title="Locked until ${x.IV[h.id]?.open || ""}">${ico("lock-closed")}</td>`;
  }
  return due ? `<td>${gyBtn(h, d, x)}</td>` : h.kind === "value" ? `<td>${gyBtn(h, d, x, false, true)}</td>` : `<td class="gy-off">–</td>`;
}
// Done / scheduled count for one habit inside the shown month. Daily-type habits count days, weekly habits count weeks.
function gyHabitMonth(h, from, to, x) {
  const r = { done: 0, total: 0, unit: gyDay(h) ? "day" : "week" };
  if (gyDay(h)) { for (let d = from; d <= to; d = gAdd(d, 1)) { const o = gyOut(h, d, x); if (!o) continue; r.total++; if (o === "done") r.done++; } }
  else for (let m = gMon(from); m <= to; m = gAdd(m, 7)) { const th = gAdd(m, 3); if (th < from || th > to) continue; const w = gyWeek(h, m, x); if (!w) continue; r.total++; if (w.status === "ok") r.done++; }
  return r;
}
function gySheet(x) {
  const m = gyM(), first = m + "-01", last = gMEnd(m), t = x.today;
  const H = x.H.filter((h) => h.start_date <= last && (!h.end_date || h.end_date >= first));
  const nav = gyViewToggle() + `<div class="gy-mnav"><button class="pill" id="gprev">${ico("chevron-left")}</button><h2>${gyMonthName(m)}</h2><button class="pill" id="gnext">${ico("chevron-right")}</button></div>`;
  if (!H.length) return nav + `<div class="card empty">No habits are active in this month.<br><br><button class="btn p" data-gtp>Set up this month</button></div>`;
  const st = {}; H.forEach((h) => (st[h.id] = gyHabitStats(h, x)));
  const dayH = H.filter(gyDay), tally = gyDayTally(first, last < t ? last : t, x);
  if (isMob() && !S.gy.grid) return nav + gyCards(x, H, st, tally, first, last); // phones: one card per day instead of a wide table
  let rows = "";
  for (let d = first; d <= last; d = gAdd(d, 1)) {
    const dow = gDow(d), med = dow === 0 && d <= t && gyRange(gAdd(d, -6), d, x).complete;
    const outs = d <= t ? dayH.map((h) => gyOut(h, d, x)).filter(Boolean) : [], bad = outs.includes("fail"), good = outs.length && !bad && !outs.includes("pending");
    rows += `<tr class="${d === t ? "gy-today" : ""} ${dow === 0 ? "gy-sun" : ""} ${bad ? "gy-miss" : ""}" ${d === t ? 'id="gy-now"' : ""}><td><b>${+d.slice(8)}</b><small>${GWD[dow]}</small><span class="gy-ic">${bad ? ico("x-circle", "no") : good ? ico("check-circle", "ok") : ""}${med ? ico("trophy", "gold") : ""}</span></td>${H.map((h) => gyCell(h, d, x)).join("")}</tr>`;
  }
  const foot = (lab, f) => `<tr><td>${lab}</td>${H.map((h) => `<td>${f(h)}</td>`).join("")}</tr>`;
  return nav + `<p class="lbl" style="margin:0 2px 10px">This month: <b class="up">${tally.perfect} perfect day${tally.perfect === 1 ? "" : "s"}</b> · <b class="dn">${tally.miss} missed day${tally.miss === 1 ? "" : "s"}</b>. A day counts as missed if even one habit is not ticked.</p>
    <div class="gy-sheet"><table class="gy-t" style="width:max(100%,calc(var(--fw) + ${H.length} * var(--cw)))"><thead><tr><th>Day</th>${H.map((h) => `<th><div class="gy-hn">${esc(h.name)}</div><div class="gy-hs">${esc(gyShort(h))}</div></th>`).join("")}</tr></thead><tbody>${rows}</tbody>
    <tfoot>${foot("Summary", (h) => { const a = st[h.id], m = gyHabitMonth(h, first, last, x), u = (n, k) => `${n} ${k}${n === 1 ? "" : "s"}`; return `<div class="gy-ft"><b>${ico("fire", "fire")} ${u(a.cur, a.unit)}</b><span>Best ${u(a.best, a.unit)}</span><span>${m.done}/${m.total} ${m.unit}s done this month</span></div>`; })}</tfoot></table></div>
    <p class="lbl" style="margin:10px 2px">Tap a box to tick it, tap again to clear. If even one habit is not ticked on a scheduled day, the whole day is missed and every streak that habit had resets to 0. Repeat-interval habits (weight, waist…) stay locked until the whole interval has passed since the day you last ticked them, then they unlock.</p>`;
}

function gyHero(x) {
  const t = x.today, ov = gyOverall(x), mon = gMon(t), first = x.H.reduce((a, h) => (h.start_date < a ? h.start_date : a), "9999-99-99");
  const wk = gyRange(mon, gAdd(mon, 6), x), mo = gyRange(gM1(t), gMEnd(t.slice(0, 7)), x), all = first <= t ? gyRange(first, t, x) : { pct: null };
  const ring = (r, lab) => { const tot = r.done + r.pend + r.fail, p = tot ? r.done / tot : 0; return `<div style="text-align:center">${donut([{ v: p, c: r.fail ? "#f0627a" : "#c6f432" }], Math.round(p * 100) + "%", "", 96)}<div class="lbl" style="color:#ffffffb3;margin-top:2px">${lab}</div></div>`; };
  return `<div class="card hero gy-hero"><div><div class="lbl">Current streak</div><div class="huge" style="margin-top:4px">${ico("fire", "fire")} ${ov.cur}<span style="font-size:20px;font-weight:500;opacity:.8"> day${ov.cur === 1 ? "" : "s"}</span></div>
    <div class="hchips"><span class="chip">Longest ${ov.best}</span><span class="chip">Perfect days ${ov.days}</span><span class="chip">Missed days ${ov.miss}</span><span class="chip">Consistency ${gyPct(all.pct)}</span></div></div>
    <div class="gy-rings">${ring(wk, "This week")}${ring(mo, "This month")}</div></div>`;
}

const gyBars = (items) => `<div class="gy-bars">${items.map((i) => `<div class="gy-bc"><div class="gy-bt">${i.v == null ? "" : Math.round(i.v)}</div><div class="gy-bw"><div class="gy-bf" style="height:${i.v == null ? 0 : Math.max(i.v, 3)}%;background:${i.v == null ? "transparent" : scCol(i.v)}"></div></div><div class="gy-bl">${i.l}</div></div>`).join("")}</div>`;

function gyHeat(x) {
  const t = x.today, mon = gMon(t); let cells = "";
  for (let d = gAdd(mon, -7 * 25); d <= gAdd(mon, 6); d = gAdd(d, 1)) {
    if (d > t) { cells += "<i></i>"; continue; }
    const outs = x.H.filter(gyDay).map((h) => gyOut(h, d, x)).filter(Boolean), l = !outs.length ? "" : outs.includes("fail") ? "l1" : outs.includes("pending") ? "l3" : "l4";
    cells += `<i class="${l}" title="${d}: ${!outs.length ? "nothing scheduled" : l === "l1" ? "missed day" : l === "l3" ? "in progress" : "perfect day"}"></i>`;
  }
  return `<div class="gy-hwrap"><div class="gy-heat">${cells}</div></div><div class="lbl" style="margin-top:8px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">Last 26 weeks (Mon–Sun) <span class="gy-lg"><i style="background:#f0627a66"></i>Missed day</span><span class="gy-lg"><i style="background:#38bdf8cc"></i>In progress</span><span class="gy-lg"><i style="background:var(--lime)"></i>Perfect day</span></div>`;
}

function gyLine(pts, unit) {
  if (pts.length < 2) return "";
  const vs = pts.map((p) => p.v), mn = Math.min(...vs), mx = Math.max(...vs), r = mx - mn || 1, W = 300, H = 70;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * W).toFixed(1)},${(H - 8 - ((p.v - mn) / r) * (H - 16)).toFixed(1)}`).join(" ");
  const ch = vs[vs.length - 1] - vs[0];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="70" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="#a78bfa" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg><div class="lbl">${gyNum(vs[0])} → <b style="color:var(--text)">${gyNum(vs[vs.length - 1])} ${esc(unit || "")}</b> (${ch > 0 ? "+" : ""}${gyNum(ch)}) · ${pts.length} records</div>`;
}

// Compares trading results on days when every daily habit was done vs days with a miss
function gyTradeLink(x, L, margin) {
  const by = {}; L.forEach((t) => (by[t.trade_date] = by[t.trade_date] || []).push(t));
  const hi = [], lo = [];
  Object.keys(by).forEach((d) => { if (d >= today()) return; const r = gyRange(d, d, x, false); if (!r.ce) return; (r.fail === 0 && r.done > 0 ? hi : lo).push(d); });
  const g = (days) => { const tr = days.flatMap((d) => by[d]), p = tr.reduce((a, t) => a + rv(t), 0); return { d: days.length, avg: days.length ? p / days.length : null, win: tr.length ? (tr.filter((t) => t.outcome === "TP").length / tr.length) * 100 : null }; };
  const A = g(hi), B = g(lo);
  if (!A.d && !B.d) return "";
  const c = (title, o) => `<div class="card"><div class="lbl">${title}</div><div class="big ${o.avg != null ? cls(o.avg) : ""}">${o.avg != null ? rs(o.avg) + " / day" : "-"}</div><p class="lbl" style="margin:8px 0 0">${o.d} traded day${o.d === 1 ? "" : "s"} · win rate ${o.win != null ? o.win.toFixed(0) + "%" : "-"}</p></div>`;
  return `<div class="bkg" style="margin:${margin}"><div class="lbl" style="grid-column:1/-1;margin-bottom:-6px">Do your habits affect your trading? (days with daily habits and trades)</div>${c("All habits done days", A)}${c("Missed a habit days", B)}</div>`;
}

function gyInsights(x) {
  const t = x.today, mon = gMon(t), first = x.H.reduce((a, h) => (h.start_date < a ? h.start_date : a), "9999-99-99");
  const td = gyRange(t, t, x, false), wk = gyRange(mon, gAdd(mon, 6), x), mo = gyRange(gM1(t), gMEnd(t.slice(0, 7)), x), all = first <= t ? gyRange(first, t, x) : { pct: null }, ov = gyOverall(x);
  const months = []; if (first <= t) for (let m = gM1(first); m <= t; m = gNextM(m)) months.push({ m, r: gyRange(m, gMEnd(m), x), dt: gyDayTally(m, gMEnd(m) < t ? gMEnd(m) : t, x) });
  const best = months.filter((o) => o.r.ce).sort((a, b) => b.r.pct - a.r.pct || b.r.ce - a.r.ce)[0];
  const kp = (a, b, c, col) => `<div class="card kpi" style="--a:${col}"><div class="lbl">${a}</div><div class="big">${b}</div><div class="lbl">${c}</div></div>`;
  const wb = [], mb = [];
  for (let i = 11; i >= 0; i--) { const m = gAdd(mon, -7 * i); wb.push({ l: m.slice(5).replace("-", "/"), v: gyRange(m, gAdd(m, 6), x).pct }); }
  for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1 - i, 1)), m1 = gS(d); mb.push({ l: d.toLocaleDateString("en", { month: "short", timeZone: "UTC" }), v: gyRange(m1, gMEnd(m1), x).pct }); }
  const perf = x.H.map((h) => { const r = gyHabitStats(h, x); return `<div class="gy-hp"><div><b>${esc(h.name)}</b><div class="lbl">${esc(gyShort(h))}</div></div><div class="bar slim"><span style="width:${r.pct || 0}%;background:${scCol(r.pct || 0)}"></span></div><b style="text-align:right">${gyPct(r.pct)}</b>
    <div class="st"><span>${ico("fire", "fire")} ${r.cur} ${r.unit}${r.cur === 1 ? "" : "s"}</span><span>Longest ${r.best}</span><span>Done ${r.cd}/${r.ce}</span><span>Missed ${r.fail}</span></div></div>`; }).join("");
  const hist = [...months].reverse().map(({ m, r, dt }) => `<div class="gy-hp" style="grid-template-columns:110px 1fr 48px"><b>${new Date(m + "T12:00:00Z").toLocaleDateString("en", { month: "short", year: "numeric", timeZone: "UTC" })}${r.complete ? " " + ico("trophy", "gold") : ""}</b><div class="bar slim"><span style="width:${r.pct || 0}%;background:${scCol(r.pct || 0)}"></span></div><b style="text-align:right">${gyPct(r.pct)}</b><div class="st"><span>Perfect days ${dt.perfect}</span><span>Missed days ${dt.miss}</span><span>Done ${r.cd}/${r.ce}</span></div></div>`).join("");
  const trend = x.H.filter((h) => h.kind === "value").map((h) => ({ h, pts: S.checkins.filter((c) => c.habit_id === h.id && c.status === "done" && c.value != null).sort((a, b) => (a.check_date < b.check_date ? -1 : 1)).map((c) => ({ d: c.check_date, v: +c.value })) })).filter((o) => o.pts.length >= 2);
  return `<div class="kpis">${kp("Today", gyPct(td.pct), `${td.cd}/${td.ce} done`, "var(--lime)")}${kp("This week", gyPct(wk.pct), `${wk.cd}/${wk.ce} done`, "var(--blue)")}${kp("This month", gyPct(mo.pct), `${mo.cd}/${mo.ce} done`, "var(--p2)")}${kp("All time", gyPct(all.pct), `${all.cd || 0}/${all.ce || 0} done`, "var(--lime)")}${kp("Missed days", ov.miss, "any habit not ticked", "var(--red)")}
    ${kp("Current streak", ov.cur + " <span class='lbl'>days</span>", "perfect days in a row", "var(--p2)")}${kp("Longest streak", ov.best + " <span class='lbl'>days</span>", `${ov.days} perfect days total`, "var(--p2)")}${kp("Best month", best ? gyPct(best.r.pct) : "–", best ? gyMonthName(best.m.slice(0, 7)) : "no data yet", "var(--lime)")}</div>
  ${gyTradeLink(x, fwd(), "0 0 16px")}
  <div class="card" style="margin-bottom:16px"><div class="ct">Calendar heatmap</div>${gyHeat(x)}</div>
  <div class="grid two" style="grid-template-columns:1fr 1fr;margin-bottom:16px"><div class="card"><div class="ct">Weekly completion (last 12 weeks, week start)</div>${gyBars(wb)}</div><div class="card"><div class="ct">Monthly progress (last 12 months)</div>${gyBars(mb)}</div></div>
  <div class="card" style="margin-bottom:16px"><div class="ct">Habit-by-habit performance</div>${perf || `<div class="empty sm">No habits yet</div>`}</div>
  ${trend.length ? `<div class="bkg" style="margin:0 0 16px">${trend.map((o) => `<div class="card"><div class="ct">${esc(o.h.name)} trend</div>${gyLine(o.pts, o.h.unit)}</div>`).join("")}</div>` : ""}
  <div class="card"><div class="ct">Historical performance</div>${hist || `<div class="empty sm">No history yet</div>`}</div>`;
}

function gyBadgesView(x) {
  const B = gyBadges(x), t = x.today, mon = gMon(t), ov = B.ov, wk = gyRange(mon, gAdd(mon, 6), x), mo = gyRange(gM1(t), gMEnd(t.slice(0, 7)), x);
  const fr = (r) => { const n = r.done + r.pend + r.fail; return [r.done, n || 1]; };
  let pw = 0, nx = gAdd(mon, -7); for (let i = B.week.length - 1; i >= 0; i--) { if (B.week[i].from === nx) { pw++; nx = gAdd(nx, -7); } else break; }
  const REP = ["week", "month", "weeks4", "year"];
  const P = (b) => {
    if (b.k === "week") { const [a, n] = fr(wk); return [a, n, `${a}/${n} done this week${wk.fail ? " · missed, next week is a fresh start" : ""}`]; }
    if (b.k === "month") { const [a, n] = fr(mo); return [a, n, `${a}/${n} done this month${mo.fail ? " · missed, try next month" : ""}`]; }
    if (b.k === "year") return [B.run, 12, `${B.run}/12 months in a row`];
    if (b.k === "weeks4") return [Math.min(pw, 4), 4, `${Math.min(pw, 4)}/4 perfect weeks in a row`];
    if (b.streak) return [Math.min(ov.cur, b.goal), b.goal, `${ov.cur}/${b.goal} day streak now (best ${ov.best})`];
    if (b.k === "first") return [Math.min(ov.days, 1), 1, "Tick every habit due today"];
    if (b.k === "comeback") return ov.miss ? [Math.min(ov.cur, 7), 7, `${Math.min(ov.cur, 7)}/7 days since your last miss`] : [0, 7, "Needs a missed day first, then a 7-day run"];
    if (b.k === "weekend") return [B.weekend.length ? 1 : 0, 1, "Perfect Saturday + Sunday"];
    if (b.k === "data") return [Math.min(B.n.values, 10), 10, `${B.n.values}/10 values logged`];
    return [Math.min(B.n.ticks, b.goal), b.goal, `${B.n.ticks}/${b.goal} ticks`];
  };
  const rows = GBADGE.map((b) => { const cnt = B[b.k].length, [a, n, txt] = P(b), pct = !REP.includes(b.k) && cnt ? 100 : n ? (a / n) * 100 : 0; return { b, cnt, pct, txt }; });
  const got = rows.filter((r) => r.cnt).length, next = rows.filter((r) => !r.cnt && r.pct > 0).sort((a, c) => c.pct - a.pct)[0] || rows.find((r) => !r.cnt);
  const cards = rows.map(({ b, cnt, pct, txt }) => `<div class="card gy-bg">${gyMedal(b.tier, b.glyph, !cnt, 72)}<div style="min-width:0"><h3>${b.name}</h3><div class="n">${cnt ? (REP.includes(b.k) ? `Earned ×${cnt}` : "Earned") : "Not earned yet"}</div><div class="lbl" style="margin:6px 0">${b.desc}</div><div class="bar slim" style="margin:8px 0"><span style="width:${pct}%;background:${cnt ? "var(--lime)" : "var(--p2)"}"></span></div><div class="lbl">${cnt && !REP.includes(b.k) ? "Completed" : txt}</div></div></div>`).join("");
  const earned = GBADGE.flatMap((b) => B[b.k].map((e) => ({ ...b, ...e }))).sort((a, c) => (a.to < c.to ? 1 : -1)).slice(0, 40);
  const lab = (e) => e.k === "week" ? `Week of ${e.from}` : e.k === "month" ? gyMonthName(e.from.slice(0, 7)) : e.k === "year" ? `${gyMonthName(e.from.slice(0, 7))} → ${gyMonthName(e.to.slice(0, 7))}` : e.k === "weeks4" || e.k === "weekend" ? `${e.from} → ${e.to}` : e.to;
  const nb = next ? `<div class="card" style="margin-bottom:16px;display:flex;gap:16px;align-items:center">${gyMedal(next.b.tier, next.b.glyph, true, 64)}<div style="min-width:0;flex:1"><div class="lbl">Next badge · ${got}/${GBADGE.length} earned</div><h3 style="margin:2px 0 4px">${next.b.name}</h3><div class="lbl">${next.b.desc}</div><div class="bar slim" style="margin:8px 0"><span style="width:${next.pct}%;background:var(--p2)"></span></div><div class="lbl">${next.txt}</div></div></div>` : `<div class="card" style="margin-bottom:16px;text-align:center">${ico("trophy", "gold")} You earned every badge. Legend!</div>`;
  const L = gyLevels(x);
  const lvCards = GLEVELS.map((lv) => {
    const earned = L.max >= lv.n, current = L.max + 1 === lv.n;
    return `<div class="card"><div class="lv-num ${earned ? "on" : ""} ${current ? "cur" : ""}">${String(lv.n).padStart(2, "0")}</div><div style="min-width:0;flex:1"><h3>LEVEL ${String(lv.n).padStart(2, "0")} — ${lv.name}</h3><div class="lbl">${lv.sub}</div><span class="unlock ${earned ? "on" : ""}">${earned ? "✓ Unlocked" : "Unlock: " + lv.unlock}</span></div>${earned ? ico("check-circle", "ok") : ico("lock-closed")}</div>`;
  }).join("");
  const lvHead = `<div class="card" style="margin-bottom:16px"><div class="ct">Mission levels · ${L.max}/12 unlocked</div><p class="lbl" style="margin:0">Progressive levels. Each one unlocks only after the previous level is earned. These are achievement levels — not permission to crash-diet.</p></div><div class="gy-lv">${lvCards}</div>`;
  return `${lvHead}<div class="card" style="margin:8px 0 16px"><div class="ct">Classic badges · ${got}/${GBADGE.length} earned</div></div>${nb}<div class="gy-bgs">${cards}</div><div class="card"><div class="ct">Earned badges</div>${earned.map((e) => `<div class="gy-er">${gyMedal(e.tier, e.glyph, false, 34)}<div style="flex:1"><b>${e.name}</b><div class="lbl">${lab(e)}</div></div><span class="lbl">${e.to > t ? t : e.to}</span></div>`).join("") || `<div class="empty sm">${ico("trophy", "gold")} Tick every habit for one day to earn your first badge</div>`}</div>
  <p class="lbl" style="margin:12px 2px">Rules: a perfect day means every habit due that day is ticked. Weeks and months count only when no day was missed. A repeat-interval habit (weight, waist…) counts as done once you tick it, and as missed only if it is still not ticked 3 days after it unlocked.</p>`;
}

function gyHabitsTab(x) {
  const t = x.today, row = (h, drag) => { const r = gyHabitStats(h, x), status = h.end_date && h.end_date < t ? `Ended ${h.end_date}` : h.start_date > t ? `Starts ${h.start_date}` : "Active";
    return `<div class="gy-hr" data-hid="${h.id}">${drag ? '<span class="drag" title="Hold and drag to reorder" aria-label="Reorder">⠿</span>' : ""}<div class="m"><b>${esc(h.name)}</b> ${h.kind === "value" ? `<span class="tag">${esc(h.unit || "value")}</span>` : ""}<div class="lbl">${esc(gyDesc(h))} · ${h.start_date} → ${h.end_date || "ongoing"}</div></div><span class="tag">${status}</span><span class="lbl">${ico("fire", "fire")} ${r.cur} · best ${r.best}</span>${drag ? '<span class="ord"><button type="button" data-gup="' + h.id + '" title="Move up">▲</button><button type="button" data-gdn="' + h.id + '" title="Move down">▼</button></span>' : ""}<span><button class="x" data-ghe="${h.id}">Edit</button><button class="x" data-ghd="${h.id}">Delete</button></span></div>`; };
  const act = x.H.filter((h) => !h.end_date || h.end_date >= t), old = x.H.filter((h) => h.end_date && h.end_date < t);
  return `<div class="card" style="margin-bottom:16px" id="gy-act"><div class="ct">Active habits <span class="lbl">· ⠿ drag or ▲▼ to reorder</span></div>${act.map((h) => row(h, true)).join("") || `<div class="empty sm">No active habits</div>`}</div>${old.length ? `<div class="card"><div class="ct">Ended habits (history is kept)</div>${old.map((h) => row(h, false)).join("")}</div>` : ""}
  <p class="lbl" style="margin:12px 2px">Tip: hold ⠿ and drag, or use ▲ ▼, to change habit order. Order is saved for the sheet and Today view too.</p>`;
}

function gymView() {
  const x = gyX();
  const head = `<div class="ph"><div><h1>Habit <span>tracker</span></h1><p class="sub">${nice(today())}</p></div><div style="display:flex;gap:8px"><button class="btn g" id="gxl" title="Download this month as an Excel file">${ico("arrow-down-tray")}Export Excel</button><button class="btn g" data-gtp>Templates</button><button class="btn p" data-gah>+ Habit</button></div></div>`;
  if (!S.habits.length) return head + `<div class="card empty" style="padding:44px 20px"><div style="color:var(--p2)">${ico("bolt", "big")}</div><h2 style="margin:8px 0">Build your habit tracker</h2><p class="lbl" style="max-width:380px;margin:0 auto 18px">Track gym, food, water, weight, your premarket routine and anything else. Start from a template or create your own habits with custom schedules.</p><button class="btn p" data-gtp>Choose a template</button> <button class="btn g" data-gah>Add a habit</button></div>`;
  const tabs = [["sheet", "Sheet"], ["insights", "Insights"], ["badges", "Achievements"], ["habits", "Habits"]].map(([k, l]) => `<button class="${S.gy.tab === k ? "on" : ""}" data-gt="${k}">${l}</button>`).join("");
  const body = { sheet: () => gyToday(x) + gySheet(x), insights: () => gyInsights(x), badges: () => gyBadgesView(x), habits: () => gyHabitsTab(x) }[S.gy.tab]();
  return head + gyHero(x) + `<div class="gy-seg">${tabs}</div>` + body;
}

/* ---- actions ---- */
const gyReload = async () => { const [h, k] = await Promise.all([api("/api/habits"), api("/api/checkins")]); S.habits = h; S.checkins = k.filter((c) => c.status === "done"); };

function gyConfetti() {
  const root = document.createElement("div");
  root.className = "nl-celeb";
  root.innerHTML = '<div class="flash"></div><div class="ring"></div>';
  const colors = ["#7c3aed", "#a78bfa", "#c6f432", "#38bdf8", "#fbbf24", "#f0627a", "#e9e0ff", "#fff"];
  const n = 48;
  for (let i = 0; i < n; i++) {
    const p = document.createElement("div");
    p.className = "p";
    const ang = (Math.PI * 1.15) * (i / (n - 1)) - Math.PI * 0.075 - Math.PI / 2; // upward fan from bottom
    const dist = 140 + Math.random() * 220;
    const tx = Math.cos(ang) * dist * (0.7 + Math.random() * 0.6);
    const ty = Math.sin(ang) * dist - 40 - Math.random() * 80;
    p.style.setProperty("--tx", tx.toFixed(1) + "px");
    p.style.setProperty("--ty", ty.toFixed(1) + "px");
    p.style.background = colors[i % colors.length];
    p.style.width = (6 + Math.random() * 8) + "px";
    p.style.height = (6 + Math.random() * 10) + "px";
    p.style.borderRadius = Math.random() > 0.5 ? "50%" : "2px";
    p.style.animationDelay = (Math.random() * 0.12) + "s";
    p.style.animationDuration = (0.9 + Math.random() * 0.5) + "s";
    root.appendChild(p);
  }
  // second burst a bit higher
  for (let i = 0; i < 24; i++) {
    const p = document.createElement("div");
    p.className = "p";
    const ang = Math.random() * Math.PI * 2;
    const dist = 80 + Math.random() * 160;
    p.style.setProperty("--tx", (Math.cos(ang) * dist).toFixed(1) + "px");
    p.style.setProperty("--ty", (-80 - Math.random() * 180).toFixed(1) + "px");
    p.style.left = (30 + Math.random() * 40) + "%";
    p.style.bottom = (8 + Math.random() * 10) + "%";
    p.style.background = colors[i % colors.length];
    p.style.width = (4 + Math.random() * 6) + "px";
    p.style.height = (4 + Math.random() * 6) + "px";
    p.style.borderRadius = "50%";
    p.style.animationDelay = (0.05 + Math.random() * 0.2) + "s";
    root.appendChild(p);
  }
  document.body.appendChild(root);
  setTimeout(() => root.remove(), 1600);
}

async function gyCelebrate(list, level) {
  gyConfetti();
  if (!window.Swal) return;
  if (level) {
    await Swal.fire({
      ...SW,
      customClass: { popup: "nl-pop nl-celeb-pop", confirmButton: "nl-ok" },
      showCancelButton: false,
      confirmButtonText: "Let's go!",
      timer: 10000,
      timerProgressBar: true,
      html: `<div style="text-align:center">
        <div class="nl-medal-wrap" style="font-size:56px;line-height:1;margin-bottom:8px">🏆</div>
        <div class="lbl">Level ${String(level.n).padStart(2, "0")} unlocked</div>
        <h2 class="nl-celeb-title" style="margin:6px 0 8px;font-size:26px">${level.name}</h2>
        <p style="margin:0;color:var(--mute)">${level.sub}</p>
        <div class="chip" style="margin-top:14px;background:#c6f43222;color:var(--lime)">${level.unlock}</div>
      </div>`,
    });
    return;
  }
  if (!list || !list.length) return;
  const b = list[list.length - 1];
  const extra = list.length > 1 ? `<div class="lbl" style="margin-top:10px">+${list.length - 1} more badge${list.length > 2 ? "s" : ""} earned</div>` : "";
  await Swal.fire({
    ...SW,
    customClass: { popup: "nl-pop nl-celeb-pop", confirmButton: "nl-ok" },
    showCancelButton: false,
    confirmButtonText: "Keep going",
    timer: 10000,
    timerProgressBar: true,
    html: `<div style="text-align:center">
      <div class="nl-medal-wrap">${gyMedal(b.tier, b.glyph, false, 128)}</div>
      <div class="lbl" style="margin-top:10px">Badge unlocked</div>
      <h2 class="nl-celeb-title" style="margin:6px 0 8px;font-size:24px">${b.name}</h2>
      <p style="margin:0;color:var(--mute)">${b.desc}</p>${extra}
    </div>`,
  });
}

async function gySet(h, d, status, value) {
  const before = gyBadgeTotals();
  const beforeLv = gyLevels(gyX()).max;
  try { await api("/api/checkins", "PUT", { habit_id: h.id, date: d, status: status || "", value: value ?? null }); } catch (e) { return toast(e.message, "error"); }
  const i = S.checkins.findIndex((c) => c.habit_id === h.id && c.check_date === d);
  if (i >= 0) S.checkins.splice(i, 1);
  if (status) S.checkins.push({ habit_id: h.id, check_date: d, status, value: status === "done" && value != null ? +value : null });
  const a = S.gy.anchor; S.gy.anchor = null;
  const ctx = !a ? "" : a.closest(".gy-sheet") ? ".gy-sheet " : a.closest(".gy-dc") ? ".gy-dc " : ".gy-ti ", key = a ? a.dataset.gc : null, inSheet = !!(a && a.closest(".gy-sheet")), top0 = a && a.isConnected ? a.getBoundingClientRect().top : null, boxTop0 = inSheet ? a.closest(".gy-sheet").getBoundingClientRect().top : 0;
  const box = $(".gy-sheet"); if (box) S.gy.sc = [box.scrollTop, box.scrollLeft];
  render();
  if (key != null && top0 != null) { // anchor: the box you tapped stays at the same spot on screen, whatever changed above it
    const n = document.querySelector(ctx + `[data-gc="${key}"]`);
    if (n) {
      if (inSheet) { const bx = n.closest(".gy-sheet"); bx.scrollTop += n.getBoundingClientRect().top - bx.getBoundingClientRect().top - (top0 - boxTop0); S.gy.sc = [bx.scrollTop, bx.scrollLeft]; }
      const dy = n.getBoundingClientRect().top - top0; if (Math.abs(dy) > 0.5) window.scrollBy({ top: dy, left: 0, behavior: "instant" });
    }
  }
  const after = gyBadgeTotals(), won = GBADGE.filter((b) => after[b.k] > before[b.k]);
  const afterLv = gyLevels(gyX()).max;
  if (afterLv > beforeLv) {
    const lv = GLEVELS[afterLv - 1];
    await gyCelebrate(won, lv);
  } else if (won.length) {
    await gyCelebrate(won);
  }
}

async function gyTap(hid, d) {
  const h = S.habits.find((x) => x.id === hid); if (!h) return;
  if (d > today()) return toast("This day unlocks at 00:00 Sri Lanka time", "error");
  const c = S.checkins.find((k) => k.habit_id === hid && k.check_date === d);
  if (h.sched_type === "interval" && !c) { const x = gyX(); if (!gyCanTick(h, d, x)) return toast("Locked until " + (x.IV[h.id]?.open || "later"), "error"); }
  if (h.kind === "value") return gyValue(h, d, c);
  gySet(h, d, c ? null : "done");
}

// Value habits (weight, waist…). Same popup style as the other forms, with a plain text box that always accepts typing.
async function gyValue(h, d, c) {
  if (!window.Swal) return noSwal();
  const base = pop("nl-form");
  const res = await Swal.fire({ ...base, customClass: { ...base.customClass, denyButton: "nl-cancel" }, title: h.name, confirmButtonText: "Save", showDenyButton: !!c, denyButtonText: "Clear",
    html: `<div class="f"><div class="full lbl">${nice(d)}</div><div class="full"><label>Value${h.unit ? " (" + esc(h.unit) + ")" : ""}</label><input id="gv" type="text" inputmode="decimal" autocomplete="off" placeholder="e.g. 72.5" value="${c?.value != null ? gyNum(c.value) : ""}"></div></div>`,
    didOpen: () => { const i = $("#gv"); i.focus(); i.select(); i.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); Swal.clickConfirm(); } }; },
    preConfirm: () => { const v = $("#gv").value.trim().replace(",", "."); if (v === "" || !Number.isFinite(+v)) { Swal.showValidationMessage("Enter a number"); return false; } return +v; } });
  if (res.isConfirmed) gySet(h, d, "done", res.value);
  else if (res.isDenied) gySet(h, d, null);
}

/* ---- habit form ---- */
const PRE = ["Check economic calendar", "Mark key levels", "Mark HTF bias", "Review last trades", "Set max daily loss", "Read my trading rules", "Breathing / meditation"];
const GSCHED = [["daily", "Every day", "Counts every single day"], ["weekdays", "Selected weekdays", "Pick the days, e.g. Mon · Wed · Fri"], ["weekly_count", "Days per week", "Do it N times a week on any days"], ["custom_week", "Custom weekly schedule", "Pick available days and how many you must complete"], ["interval", "Custom repeat interval", "First entry on the start date, then unlocks N days after each tick, e.g. weigh-in every 7 days"]];

async function gyHabitForm(h) {
  if (!window.Swal) return noSwal();
  const m = gyM(), dflt = m === today().slice(0, 7) ? today() : m + "-01", s = h?.sched || {};
  const st = { kind: h?.kind || "check", type: h?.sched_type || "daily", days: new Set(s.days || [1, 2, 3, 4, 5]), target: s.target || 3, every: s.every || 7, anchor: s.anchor || "" };
  const html = `<div class="f"><div class="full"><label>Habit name</label><input id="hn" maxlength="60" placeholder="e.g. Gym, No junk food, Water 4.5L, Weight" value="${esc(h?.name || "")}"></div>
    <div class="full"><label>What do you record?</label><div class="seg ty" id="hk"><button type="button" data-v="check">Tick (done / not done)</button><button type="button" data-v="value">Value (weight, cm…)</button></div></div>
    <div class="full" id="hu"><label>Unit</label><input id="hun" maxlength="12" placeholder="kg, cm, L" value="${esc(h?.unit || "")}"></div>
    <div class="full"><label>Schedule</label><div class="gy-opts" id="hs">${GSCHED.map(([k, n, d]) => `<button type="button" data-s="${k}"><b>${n}</b><small>${d}</small></button>`).join("")}</div></div>
    <div class="full gy-det" id="hd"></div>
    <div class="full"><button type="button" class="pill sm" id="hadv" style="margin:0">${h ? "Dates" : "Dates (optional · defaults to today, ongoing)"}</button></div>
    <div class="full" id="hdates" style="display:${h ? "grid" : "none"};grid-template-columns:1fr 1fr;gap:12px">
      <div><label>Starts</label><input type="date" id="hst" value="${h?.start_date || dflt}"></div>
      <div><label>Ends (optional)</label><input type="date" id="hen" value="${h?.end_date || ""}"></div>
      <div class="full chips" style="margin:0;grid-column:1/-1"><button type="button" class="pill sm" id="hmo">This month only</button><button type="button" class="pill sm" id="hon">Ongoing</button></div>
    </div>
    </div>`;
  const res = await Swal.fire({ ...pop("nl-form"), title: h ? "Edit habit" : "New habit", html, confirmButtonText: h ? "Save changes" : "Add habit",
    didOpen: () => {
      const det = () => {
        const dc = [...GORD].map((d) => `<button type="button" class="cc sm ${st.days.has(d) ? "on" : ""}" data-wd="${d}">${GWD[d]}</button>`).join("");
        const tg = (max) => `<select id="htg">${Array.from({ length: max }, (_, i) => `<option ${i + 1 === Math.min(st.target, max) ? "selected" : ""}>${i + 1}</option>`).join("")}</select>`;
        const n = Math.max(1, st.days.size);
        $("#hd").innerHTML = { daily: `<div class="lbl">This habit is due every day. Miss a day and the streak resets.</div>`,
          weekdays: `<div class="lbl">Due on these days only. Other days never break the streak.</div><div class="cchips" style="padding:0">${dc}</div>`,
          weekly_count: `<div class="lbl">How many days per week (any days)?</div>${tg(7)}<div class="lbl">The week counts when you reach this number. Missing it resets the weekly streak.</div>`,
          custom_week: `<div class="lbl">Days you can do it</div><div class="cchips" style="padding:0">${dc}</div><div class="lbl">Must complete at least</div>${tg(n)}<div class="lbl">of those days each week.</div>`,
          interval: `<div class="lbl">Repeat every (days)</div><input type="number" id="hev" min="2" max="365" value="${st.every}" inputmode="numeric"><div class="lbl">${ico("lock-open")} Your first entry unlocks on the start date. After you tick it, the next one stays locked ${ico("lock-closed")} for ${st.every || "N"} days and then unlocks again. This works for any Tick or Value habit.</div>` }[st.type];
        document.querySelectorAll("[data-wd]").forEach((b) => (b.onclick = () => { const d = +b.dataset.wd; st.days.has(d) ? st.days.delete(d) : st.days.add(d); det(); }));
        if ($("#htg")) $("#htg").onchange = () => (st.target = +$("#htg").value);
        if ($("#hev")) $("#hev").oninput = () => (st.every = +$("#hev").value);
        if ($("#han")) $("#han").onchange = () => (st.anchor = $("#han").value);
      };
      const paint = () => { document.querySelectorAll("#hk button").forEach((b) => b.classList.toggle("on", b.dataset.v === st.kind)); document.querySelectorAll("#hs button").forEach((b) => b.classList.toggle("on", b.dataset.s === st.type)); $("#hu").hidden = st.kind !== "value"; };
      document.querySelectorAll("#hk button").forEach((b) => (b.onclick = () => { st.kind = b.dataset.v; paint(); }));
      document.querySelectorAll("#hs button").forEach((b) => (b.onclick = () => { st.type = b.dataset.s; paint(); det(); }));
      $("#hmo").onclick = () => { $("#hst").value = m + "-01"; $("#hen").value = gMEnd(m); $("#hdates").style.display = "grid"; };
      $("#hon").onclick = () => { $("#hen").value = ""; };
      if ($("#hadv")) $("#hadv").onclick = () => { const box = $("#hdates"); box.style.display = box.style.display === "none" ? "grid" : "none"; };
      paint(); det();
    },
    preConfirm: async () => {
      const body = { name: $("#hn").value, kind: st.kind, unit: $("#hun").value, sched_type: st.type, sched: { days: [...st.days], target: st.target, every: st.every, anchor: st.anchor || $("#hst").value }, start_date: $("#hst").value, end_date: $("#hen").value || null };
      try { await api("/api/habits" + (h ? "/" + h.id : ""), h ? "PUT" : "POST", body); await gyReload(); return true; } catch (e) { Swal.showValidationMessage(e.message); return false; }
    } });
  if (res.isConfirmed) { render(); toast(h ? "Habit updated" : "Habit added"); }
}

/* ---- templates ---- */
async function gyBulk(list, msg) {
  try { await api("/api/habits/bulk", "POST", { habits: list.map((h) => ({ kind: "check", sched: {}, ...h })) }); await gyReload(); render(); toast(msg); } catch (e) { toast(e.message, "error"); }
}
async function gyTemplates() {
  if (!window.Swal) return noSwal();
  const m = gyM(), pm = gM1(gAdd(m + "-01", -1));
  const pick = await new Promise((resolve) => Swal.fire({ ...pop(), allowOutsideClick: true, showCloseButton: true, showCancelButton: false, showConfirmButton: false, title: "Templates",
    html: `<div class="gy-tp"><button data-t="p28"><b>28-Day Gym &amp; Health</b><small>Gym · No junk foods · Water 4.5L daily, plus Weight &amp; WM every 7 days (first entry on day 1, then unlocks 7 days after each tick)</small></button>
      <button data-t="flex"><b>Flexible Fitness</b><small>Workout 4× a week · Stretching 3 of Mon–Sat · 10k steps · Sleep 8h · Weekly weigh-in</small></button>
      <button data-t="pre"><b>Premarket routine</b><small>Your pre-trading checklist as habits: calendar, key levels, HTF bias, review… due Mon–Fri</small></button>
      <button data-t="copy"><b>Copy from last month</b><small>Bring last month's habits into ${gyMonthName(m)} and customise them</small></button>
      <button data-t="blank"><b>Custom habit</b><small>Choose any schedule yourself</small></button></div>`,
    didOpen: () => document.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { resolve(b.dataset.t); Swal.close(); })), willClose: () => resolve(null) }));
  if (!pick) return;
  if (pick === "blank") return gyHabitForm();
  if (pick === "p28") {
    const first = m === today().slice(0, 7) ? today() : m + "-01";
    const r = await Swal.fire({ ...pop(), allowOutsideClick: true, title: "28-Day Gym & Health", confirmButtonText: "Create habits",
      html: `<div class="f"><div class="full lbl">Creates Gym, No Junk Foods, Water 4.5L (daily) and Weight &amp; WM (first entry on day 1, then each unlocks 7 days after your last tick). You can edit any of them afterwards.</div><div class="full"><label>Day 1 (start date)</label><input type="date" id="t1" value="${first}"></div>
      <label class="full" style="display:flex;gap:10px;align-items:center;color:var(--text)"><input type="checkbox" id="t2" checked style="width:20px;height:20px"> End after day 28 (untick to keep it going)</label></div>`,
      preConfirm: () => ({ start: $("#t1").value, end: $("#t2").checked }) });
    if (!r.isConfirmed || !r.value.start) return;
    const s = r.value.start, e = r.value.end ? gAdd(s, 27) : null, a7 = s, base = { start_date: s, end_date: e };
    S.gy.m = s.slice(0, 7);
    return gyBulk([{ name: "Gym", sched_type: "daily" }, { name: "No Junk Foods", sched_type: "daily" }, { name: "Water 4.5L", sched_type: "daily" },
      { name: "Weight", kind: "value", unit: "kg", sched_type: "interval", sched: { every: 7, anchor: a7 } }, { name: "WM (waist)", kind: "value", unit: "cm", sched_type: "interval", sched: { every: 7, anchor: a7 } }].map((h) => ({ ...base, ...h })), "28-day tracker created");
  }
  if (pick === "flex") {
    const s = m === today().slice(0, 7) ? today() : m + "-01";
    S.gy.m = s.slice(0, 7);
    return gyBulk([{ name: "Workout", sched_type: "weekly_count", sched: { target: 4 } }, { name: "Stretching", sched_type: "custom_week", sched: { days: [1, 2, 3, 4, 5, 6], target: 3 } }, { name: "10k steps", sched_type: "daily" }, { name: "Sleep 8h", sched_type: "daily" },
      { name: "Weigh-in", kind: "value", unit: "kg", sched_type: "interval", sched: { every: 7, anchor: s } }].map((h) => ({ start_date: s, ...h })), "Flexible Fitness created");
  }
  if (pick === "pre") {
    const r = await Swal.fire({ ...pop(), allowOutsideClick: true, title: "Premarket routine", confirmButtonText: "Create habits",
      html: `<div class="f"><div class="full lbl">Tick the activities you want. They are due Mon–Fri. You can edit or delete any of them later in the Habits tab.</div><div class="full">${PRE.map((x, i) => `<label class="chk" style="display:flex;color:var(--text);font-size:15px"><input type="checkbox" data-pre="${i}" checked><span>${esc(x)}</span></label>`).join("")}</div><div class="full"><label>Start date</label><input type="date" id="t1" value="${today()}"></div></div>`,
      preConfirm: () => { const sel = [...document.querySelectorAll("[data-pre]")].filter((c) => c.checked).map((c) => PRE[+c.dataset.pre]); if (!sel.length) { Swal.showValidationMessage("Pick at least one activity"); return false; } return { sel, start: $("#t1").value }; } });
    if (!r.isConfirmed || !r.value.start) return;
    S.gy.m = r.value.start.slice(0, 7);
    return gyBulk(r.value.sel.map((name) => ({ name, sched_type: "weekdays", sched: { days: [1, 2, 3, 4, 5] }, start_date: r.value.start })), "Premarket routine created");
  }
  if (pick === "copy") {
    const first = m + "-01", last = gMEnd(m), pl = gMEnd(pm.slice(0, 7));
    const src = S.habits.filter((h) => h.start_date <= pl && (!h.end_date || h.end_date >= pm) && h.end_date && h.end_date < first);
    if (!src.length) return toast("Nothing to copy. Habits that are still running continue automatically.", "error");
    return gyBulk(src.map((h) => ({ name: h.name, kind: h.kind, unit: h.unit, sched_type: h.sched_type, start_date: first, end_date: last,
      sched: h.sched_type === "interval" ? { ...h.sched, anchor: gAdd(first, Math.max(0, gDiff(h.sched.anchor || h.start_date, h.start_date))) } : h.sched })), `${src.length} habit${src.length > 1 ? "s" : ""} copied to ${gyMonthName(m)}`);
  }
}

function gyBind() {
  document.querySelectorAll("[data-gt]").forEach((b) => (b.onclick = () => { S.gy.tab = b.dataset.gt; S.gy.sc = null; render(); }));
  document.querySelectorAll("[data-gah]").forEach((b) => (b.onclick = () => gyHabitForm()));
  document.querySelectorAll("[data-gtp]").forEach((b) => (b.onclick = () => gyTemplates()));
  document.querySelectorAll("[data-ghe]").forEach((b) => (b.onclick = () => gyHabitForm(S.habits.find((h) => h.id == b.dataset.ghe))));
  document.querySelectorAll("[data-ghd]").forEach((b) => (b.onclick = async () => { const h = S.habits.find((x) => x.id == b.dataset.ghd); if (await ask(`Delete “${h.name}”?`, "All of its check-ins are deleted too. To keep the history, set an end date instead.")) { await api("/api/habits/" + h.id, "DELETE"); await gyReload(); render(); toast("Habit deleted"); } }));
  document.querySelectorAll("[data-gc]").forEach((b) => (b.onclick = () => { const [id, d] = b.dataset.gc.split("|"); S.gy.anchor = b; gyTap(+id, d); }));
  const mv = (n) => { const d = new Date(Date.UTC(+gyM().slice(0, 4), +gyM().slice(5, 7) - 1 + n, 1)); S.gy.m = gS(d).slice(0, 7); S.gy.sc = null; render(); };
  if ($("#gxl")) $("#gxl").onclick = exportGymXlsx;
  if ($("#gview")) $("#gview").onclick = () => { S.gy.grid = !S.gy.grid; S.gy.sc = null; render(); };
  if ($("#gprev")) { $("#gprev").onclick = () => mv(-1); $("#gnext").onclick = () => mv(1); }
  const box = $(".gy-sheet");
  if (box) { if (S.gy.sc) { box.scrollTop = S.gy.sc[0]; box.scrollLeft = S.gy.sc[1]; } else if ($("#gy-now")) box.scrollTop = Math.max(0, $("#gy-now").offsetTop - 130); }
  // Reorder active habits: pointer-drag on ⠿ handle + ▲/▼ buttons (works on mobile too)
  const list = $("#gy-act");
  if (list) {
    const rows = () => [...list.querySelectorAll(".gy-hr[data-hid]")];
    const saveOrder = async () => {
      const ids = rows().map((r) => +r.dataset.hid);
      const ended = S.habits.filter((h) => h.end_date && h.end_date < today()).map((h) => +h.id);
      try {
        await api("/api/habits/reorder", "PUT", { ids: [...ids, ...ended] });
        // keep local order in sync without full reload flicker
        const map = new Map(S.habits.map((h) => [+h.id, h]));
        S.habits = [...ids, ...ended].map((id) => map.get(id)).filter(Boolean).concat(S.habits.filter((h) => !ids.includes(+h.id) && !ended.includes(+h.id)));
        toast("Order saved");
      } catch (err) { toast(err.message, "error"); await gyReload(); render(); }
    };
    const moveBy = async (id, dir) => {
      const rs = rows();
      const i = rs.findIndex((r) => +r.dataset.hid === +id);
      if (i < 0) return;
      const j = i + dir;
      if (j < 0 || j >= rs.length) return;
      if (dir < 0) list.insertBefore(rs[i], rs[j]);
      else list.insertBefore(rs[j], rs[i]);
      await saveOrder();
    };
    list.querySelectorAll("[data-gup]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); moveBy(b.dataset.gup, -1); }));
    list.querySelectorAll("[data-gdn]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); moveBy(b.dataset.gdn, 1); }));

    let dragEl = null, startY = 0, moved = false, startOrder = "";
    const clearOver = () => rows().forEach((r) => r.classList.remove("drag-over"));
    const onMove = (e) => {
      if (!dragEl) return;
      const y = e.clientY ?? (e.touches && e.touches[0]?.clientY);
      if (y == null) return;
      if (Math.abs(y - startY) > 4) moved = true;
      e.preventDefault();
      clearOver();
      const others = rows().filter((r) => r !== dragEl);
      let target = null, before = true;
      for (const r of others) {
        const rect = r.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        if (y < mid) { target = r; before = true; break; }
        target = r; before = false;
      }
      if (target) {
        target.classList.add("drag-over");
        if (before) list.insertBefore(dragEl, target);
        else list.insertBefore(dragEl, target.nextSibling);
      }
    };
    const onUp = async (e) => {
      if (!dragEl) return;
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      dragEl.classList.remove("dragging");
      clearOver();
      const endOrder = rows().map((r) => r.dataset.hid).join(",");
      const el = dragEl;
      dragEl = null;
      if (moved && endOrder !== startOrder) await saveOrder();
      else if (!moved) { /* tap on handle — ignore */ }
    };
    list.querySelectorAll(".gy-hr .drag").forEach((handle) => {
      handle.onpointerdown = (e) => {
        if (e.button != null && e.button !== 0) return;
        const row = handle.closest(".gy-hr");
        if (!row) return;
        dragEl = row;
        startY = e.clientY;
        moved = false;
        startOrder = rows().map((r) => r.dataset.hid).join(",");
        row.classList.add("dragging");
        try { handle.setPointerCapture(e.pointerId); } catch {}
        window.addEventListener("pointermove", onMove, true);
        window.addEventListener("pointerup", onUp, true);
        window.addEventListener("pointercancel", onUp, true);
        e.preventDefault();
        e.stopPropagation();
      };
    });
  }
}

