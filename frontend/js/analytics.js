/* ---------- maths + charts ---------- */
const rv = (t) => t.r_multiple ?? 0, rs = (n) => sign(n) + "R";
const isFwd = (t) => (t.trade_type || "forward") === "forward", fwd = () => S.trades.filter(isFwd);
const CONF = { "1D": ["SCB", "PDH/PDL taken"], "1H": ["SCB", "I.SMT", "E.SMT"], "15min": ["SCB", "I.SMT", "E.SMT"], "5min": ["SCB", "I.SMT", "E.SMT", "SMT", "IFVG"], "1min": ["I.SMT", "SMT", "MSS", "IFVG"] };
const TFS = Object.keys(CONF);
const PATTERNS = ["Perfect Man", "Late Guest", "Ghost Shadow", "Left Over Eater"], PHASES = ["NY Manipulation", "NY Reversal", "NY Continuation", "NY Gap Time"], EMO = ["Neutral", "Over confident", "Fearful", "Greedy", "Revenge", "FOMO"];
const PD = ["FVG", "IFVG", "OB", "Breaker", "Mitigation Block", "Rejection Block", "Propulsion Block", "Liquidity", "Premium / Discount", "Old High / Low", "Other"];
const RRT = ["1", "2", "3", "4", "5"], reach = (t, k) => t.r_multiple != null && t.r_multiple >= +k;
const RRB = [["1", "1:1"], ["2", "1:2"], ["3", "1:3"], ["4", "1:4"], ["5+", "1:5+"], ["none", "No R:R"]];
const rrBucket = (t) => { const r = t.planned_rr; if (!r) return "none"; const n = Math.round(r); return n < 1 ? "1" : n >= 5 ? "5+" : String(n); };
const rrLabel = (t) => RRB.find((x) => x[0] === rrBucket(t))[1];
const lagBucket = (t) => { const m = t.reversal_gap_min; return m < 0 ? "Before reversal" : m <= 5 ? "0-5 min" : m <= 15 ? "5-15 min" : m <= 30 ? "15-30 min" : m <= 60 ? "30-60 min" : "60+ min"; };
const lagTxt = (t) => (t.reversal_gap_min == null ? "-" : `${dur(Math.abs(t.reversal_gap_min))} ${t.reversal_gap_min >= 0 ? "after" : "before"}`);
const flagList = (t) => [t.ath ? "ATH" : "", t.inside_bar ? `Inside bar${t.inside_bar_tf ? " " + t.inside_bar_tf : ""}${t.inside_bar_bias ? (t.inside_bar_bias === "Yes" ? " ✓ bias" : " ✗ bias") : ""}` : "", t.invalidation ? `Invalidation${(t.invalidation_types || []).length ? " " + t.invalidation_types.join("/") : ""}` : ""].filter(Boolean);
const flags = (t) => flagList(t).map((x) => `<span class="tag">${esc(x)}</span>`).join("");
const ppRange = (k) => { const d = new Date(); if (k === "today") return [today(), today()]; if (k === "month") return [dstr(new Date(d.getFullYear(), d.getMonth(), 1)), ""]; if (k === "all") return ["", ""]; d.setDate(d.getDate() - +k); return [dstr(d), ""]; };
const ppOn = (k) => { const [a, b] = ppRange(k); return S.f.from === a && S.f.to === b; };
const rf = (v) => (v === Infinity ? "∞" : v.toFixed(2));
// filter key = "timeframe|confluence". "15min|*" means: any confluence ticked on 15min
const cfHas = (r, k) => { const i = k.indexOf("|"), tf = k.slice(0, i), c = k.slice(i + 1), a = r.confluences?.[tf] || []; return c === "*" ? a.length > 0 : a.includes(c); };
// Journal filter: trade type tab + side + result + dates + confluences
function filtered(skipRR = false) {
  const { dir, out, from, to, pat, ph, emo, ath, ib, ibtf, ibb, inv, liq, rr } = S.f, { mode, sel } = S.jc, keys = [...sel], yn = (v, x) => !v || (v === "1" ? !!x : !x);
  return S.trades.filter((t) => (S.jt === "all" || (t.trade_type || "forward") === S.jt) && (!dir || t.direction === dir) && (!out || t.outcome === out) && (!from || t.trade_date >= from) && (!to || t.trade_date <= to)
    && (!pat || t.entry_pattern === pat) && (!ph || t.session === ph) && (!emo || t.emotion === emo) && yn(ath, t.ath) && yn(ib, t.inside_bar) && (!ibtf || t.inside_bar_tf === ibtf) && (!ibb || t.inside_bar_bias === ibb) && yn(inv, t.invalidation) && (!liq || t.liq_point === liq)
    && (skipRR || !rr.size || reach(t, Math.min(...[...rr].map(Number))))
    && (!keys.length || (mode === "all" ? keys.every((k) => cfHas(t, k)) : keys.some((k) => cfHas(t, k)))));
}
// Dashboard + calendar only count forward-testing trades, so backtests never mix with live results
function rangeTrades() {
  const base = fwd();
  if (S.range === "all") return base;
  const c = new Date(); c.setDate(c.getDate() - +S.range); const k = dstr(c);
  return base.filter((t) => t.trade_date >= k);
}

function stats(list) {
  const n = list.length, w = list.filter((t) => t.outcome === "TP"), l = list.filter((t) => t.outcome === "SL");
  const total = list.reduce((a, t) => a + rv(t), 0), gp = list.filter((t) => rv(t) > 0).reduce((a, t) => a + rv(t), 0), gl = Math.abs(list.filter((t) => rv(t) < 0).reduce((a, t) => a + rv(t), 0));
  const ch = [...list].reverse(); let c = 0, pk = 0, dd = 0, ws = 0, ls = 0, cw = 0, cl = 0;
  ch.forEach((t) => { c += rv(t); pk = Math.max(pk, c); dd = Math.max(dd, pk - c); if (t.outcome === "TP") { cw++; cl = 0; } else if (t.outcome === "SL") { cl++; cw = 0; } else { cw = 0; cl = 0; } ws = Math.max(ws, cw); ls = Math.max(ls, cl); });
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), pl = list.filter((t) => t.followed_plan), rl = list.filter((t) => t.r_multiple != null);
  const rrs = (a) => a.filter((t) => t.planned_rr).map((t) => t.planned_rr), sum = (a) => a.reduce((x, y) => x + y, 0);
  const aW = avg(w.filter((t) => t.r_multiple != null).map(rv)), aL = avg(l.filter((t) => t.r_multiple != null).map(rv)), sW = sum(rrs(w)), sL = sum(rrs(l)), lag = list.filter((t) => t.reversal_gap_min != null).map((t) => t.reversal_gap_min);
  return {
    exp: n ? (w.length / n) * aW + (l.length / n) * aL : 0, avgWRR: aW, rrf: sL ? sW / sL : sW ? Infinity : 0, avgLag: lag.length ? avg(lag) : null,
    buys: list.filter((t) => t.direction === "BUY").length, sells: list.filter((t) => t.direction === "SELL").length,
    n, total, dd, ws, ls, best: Math.max(0, ...list.map(rv)), worst: Math.min(0, ...list.map(rv)),
    adh: pl.length ? (pl.filter((t) => t.followed_plan === "Yes").length / pl.length) * 100 : null, prr: avg(list.filter((t) => t.planned_rr).map((t) => t.planned_rr)),
    wDur: Math.round(avg(w.map((t) => t.duration_min))), lDur: Math.round(avg(l.map((t) => t.duration_min))),
    avgSL: avg(list.filter((t) => t.sl_points).map((t) => t.sl_points)), avgTP: avg(list.filter((t) => t.tp_points).map((t) => t.tp_points)), avgMae: avg(list.filter((t) => t.mae != null).map((t) => t.mae)),
    win: n ? (w.length / n) * 100 : 0, pf: gl ? gp / gl : gp ? Infinity : 0,
    avgW: avg(w.filter((t) => t.r_multiple != null).map(rv)), avgL: avg(l.filter((t) => t.r_multiple != null).map(rv)),
    avgDur: n ? Math.round(list.reduce((a, t) => a + t.duration_min, 0) / n) : 0, avgR: avg(rl.map((t) => t.r_multiple)),
    tp: w.length, sl: l.length, be: n - w.length - l.length,
  };
}

let gid = 0;
function curve(list, o = {}) {
  const pts = [...list].reverse(); let c = 0; const ys = [0, ...pts.map((t) => (c += rv(t)))];
  if (ys.length < 2) return `<div class="empty sm" style="color:inherit;opacity:.7">Log a trade to see your curve</div>`;
  const W = 600, H = o.mini ? 90 : 230, pad = o.mini ? 8 : 16, min = Math.min(0, ...ys), max = Math.max(0, ...ys), r = max - min || 1, id = "g" + ++gid;
  const X = (i) => (i / (ys.length - 1)) * W, Y = (v) => H - pad - ((v - min) / r) * (H - pad * 2);
  const d = ys.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const col = o.mini ? "#fff" : ys[ys.length - 1] >= 0 ? "#c6f432" : "#f0627a";
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".35"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
  ${o.mini ? "" : `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="#555" stroke-dasharray="4" vector-effect="non-scaling-stroke"/>`}<path d="${d} L${W},${H} L0,${H}Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${o.mini ? 2 : 2.5}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

function donut(parts, center, sub, size = 120) {
  const R = 44, C = 2 * Math.PI * R; let off = 0;
  const segs = parts.filter((p) => p.v > 0).map((p) => { const len = Math.min(1, p.v) * C, s = `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${p.c}" stroke-width="12" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 60 60)"/>`; off += len; return s; }).join("");
  return `<svg viewBox="0 0 120 120" width="${size}" height="${size}" style="flex:none"><circle cx="60" cy="60" r="${R}" fill="none" stroke="var(--card2)" stroke-width="12"/>${segs}<text x="60" y="${sub ? 60 : 66}" text-anchor="middle" fill="#f4f4f6" font-size="22" font-weight="600">${center}</text>${sub ? `<text x="60" y="77" text-anchor="middle" fill="#8e8e9a" font-size="10">${sub}</text>` : ""}</svg>`;
}

function group(list, kf) {
  const m = {}; list.forEach((t) => { const k = kf(t) || "-"; (m[k] = m[k] || []).push(t); });
  return Object.entries(m).map(([k, a]) => ({ k, n: a.length, w: (a.filter((t) => t.outcome === "TP").length / a.length) * 100, p: a.reduce((s, t) => s + rv(t), 0) })).sort((a, b) => b.p - a.p);
}
const bk = (title, rows) => `<div class="card"><div class="ct">${title}</div>${rows.length ? rows.map((r) => `<div class="brow"><span class="bn">${esc(r.k)}</span><span class="lbl">${r.n}×</span><div class="bar slim"><span style="width:${r.w}%;background:${wCol(r.w)}"></span></div><b>${r.w.toFixed(0)}%</b><b class="${cls(r.p)} bp">${rs(r.p)}</b></div>`).join("") : `<div class="empty sm">No data yet</div>`}</div>`;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

