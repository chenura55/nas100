// ExcelJS is big, so it is only downloaded the first time the user exports
const XL_SRC = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
let _xl;
const loadExcel = () => window.ExcelJS ? Promise.resolve(true) : (_xl ||= new Promise((ok) => {
  const s = document.createElement("script");
  s.src = XL_SRC; s.onload = () => ok(true); s.onerror = () => { _xl = null; ok(false); };
  document.head.appendChild(s);
}));

async function exportJournalXlsx(list, st) {
  if (!(await loadExcel())) return toast("Excel library failed to load. Check internet and refresh.", "error");
  if (!list.length) return toast("No trades to export", "error");
  const L = [...list].sort((a, b) => (a.entry_time < b.entry_time ? -1 : 1)), wb = new ExcelJS.Workbook(); wb.creator = "NasLog"; wb.created = new Date();
  const edge = { style: "thin", color: { argb: "FFE3DFF1" } }, grid = { top: edge, left: edge, bottom: edge, right: edge };
  const G = { f: "FFDCFCE7", c: "FF166534" }, R = { f: "FFFEE2E2", c: "FF991B1B" }, B = { f: "FFDBEAFE", c: "FF1E40AF" };
  const paint = (cell, t) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: t.f } }; cell.font = { bold: true, color: { argb: t.c } }; };
  const head = (ws) => { const h = ws.getRow(1); h.height = 30; h.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF7C3AED" } }; c.alignment = { vertical: "middle", horizontal: "center", wrapText: true }; c.border = grid; }); };
  const cf = (t) => TFS.filter((tf) => (t.confluences?.[tf] || []).length).map((tf) => tf + ": " + t.confluences[tf].join(", ")).join("\n");
  const C = [["Date", "d", 12], ["Type", "ty", 10], ["Side", "sd", 8], ["Result", "oc", 9], ["Entry", "en", 11], ["Exit", "ex", 11], ["SL", "sl", 11], ["TP", "tp", 11], ["SL pts", "slp", 9], ["TP pts", "tpp", 9], ["Plan RR", "prr", 9], ["R", "r", 9], ["MFE", "mfe", 9], ["MAE", "mae", 9],
    ["Entry time", "et", 17], ["Close time", "ct", 17], ["Duration", "du", 11], ["Rev. lag", "lg", 14], ["NY phase", "ph", 18], ["Pattern", "pt", 16], ["Confluences", "cf", 34], ["Flags", "fl", 26], ["SL reason", "sr", 18], ["Liquidity pt", "lq", 16], ["Plan?", "pl", 8], ["Mistake", "mi", 16], ["Emotion", "em", 14], ["Rating", "rt", 8], ["Screenshot", "sc", 24], ["Notes", "nt", 40]];
  const w1 = wb.addWorksheet("Trades", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  w1.columns = C.map(([header, key, width]) => ({ header, key, width }));
  L.forEach((t) => w1.addRow({ d: t.trade_date, ty: (t.trade_type || "forward") === "backtest" ? "Backtest" : "Forward", sd: t.direction, oc: t.outcome, en: t.entry_price, ex: t.exit_price, sl: t.sl_price ?? "", tp: t.tp_price ?? "", slp: t.sl_points ?? "", tpp: t.tp_points ?? "", prr: t.planned_rr ? "1:" + t.planned_rr : "", r: t.r_multiple ?? "", mfe: t.mfe ?? "", mae: t.mae ?? "",
    et: fmtT(t.entry_time), ct: fmtT(t.close_time), du: dur(t.duration_min), lg: t.reversal_gap_min == null ? "" : lagTxt(t), ph: t.session || "", pt: t.entry_pattern || "", cf: cf(t), fl: flagList(t).join(", "), sr: t.sl_pd_array || "", lq: t.liq_point || "", pl: t.followed_plan || "", mi: t.mistake || "", em: t.emotion || "", rt: t.rating ? t.rating + "/5" : "", sc: t.screenshot || "", nt: t.notes || "" }));
  head(w1);
  const left = [C.findIndex((c) => c[1] === "cf") + 1, C.findIndex((c) => c[1] === "fl") + 1, C.findIndex((c) => c[1] === "nt") + 1, C.findIndex((c) => c[1] === "sc") + 1];
  w1.eachRow((r, n) => { if (n < 2) return; r.eachCell({ includeEmpty: true }, (c, i) => { c.border = grid; c.alignment = { vertical: "middle", horizontal: left.includes(i) ? "left" : "center", wrapText: left.includes(i) }; });
    const t = L[n - 2], rc = r.getCell("r"); if (typeof rc.value === "number") { rc.numFmt = "+0.00;-0.00;0.00"; rc.font = { bold: true, color: { argb: rc.value > 0 ? G.c : rc.value < 0 ? R.c : B.c } }; }
    paint(r.getCell("sd"), t.direction === "BUY" ? G : R); paint(r.getCell("oc"), t.outcome === "TP" ? G : t.outcome === "SL" ? R : B); });
  w1.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: C.length } };

  const keys = [...S.jc.sel], from = S.f.from || L[0].trade_date, to = S.f.to || L[L.length - 1].trade_date;
  const filt = [S.jt === "all" ? "" : S.jt === "forward" ? "Forward testing" : "Backtesting", S.f.dir, S.f.out, S.f.pat, S.f.ph, [...S.f.rr].map((k) => "reached 1:" + k + "+").join(""), keys.length ? (S.jc.mode === "all" ? "ALL: " : "ANY: ") + keys.map((k) => k.replace("|*", "").replace("|", " ")).join(", ") : ""].filter(Boolean).join(" · ") || "No filters";
  const w2 = wb.addWorksheet("Summary"); w2.columns = [{ header: "Metric", key: "a", width: 30 }, { header: "Value", key: "b", width: 40 }];
  [["Trader", S.user?.name || "Trader"], ["Period", from + "  to  " + to], ["Filter", filt], ["Trades", st.n], ["Win rate", st.n ? st.win.toFixed(1) + "%" : "-"], ["TP / SL / BE", `${st.tp} / ${st.sl} / ${st.be}`], ["Buy / Sell", `${st.buys} / ${st.sells}`], ["Total R", rs(st.total)], ["Average R", rs(st.avgR)], ["Expectancy / trade", rs(st.exp)], ["Profit factor", st.pf === Infinity ? "∞" : st.pf.toFixed(2)], ["R:R factor", rf(st.rrf)],
    ["Avg win R:R (actual)", st.avgWRR ? "1:" + st.avgWRR.toFixed(2) : "-"], ["Max drawdown", (st.dd ? "-" : "") + st.dd.toFixed(2) + "R"], ["Max win streak", st.ws], ["Max losing streak", st.ls], ["Avg duration", dur(st.avgDur)], ["Avg entry after reversal", st.avgLag != null ? dur(Math.round(st.avgLag)) : "-"], ["Exported", new Date().toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })]].forEach(([a, b]) => w2.addRow({ a, b }));
  head(w2); w2.eachRow((r, n) => { if (n > 1) { r.eachCell((c, i) => { c.border = grid; c.alignment = { vertical: "middle", horizontal: "left", wrapText: true }; if (i === 1) c.font = { bold: true }; }); } });
  const tr = w2.getRow(9); if (tr.getCell(1).value === "Total R") paint(tr.getCell(2), st.total >= 0 ? G : R);

  const buf = await wb.xlsx.writeBuffer(), url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), a = document.createElement("a");
  a.href = url; a.download = `NasLog_Journal_${from}_${to}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast("Excel file downloaded");
}

async function exportGymXlsx() {
  if (!(await loadExcel())) return toast("Excel library failed to load. Check internet and refresh.", "error");
  const x = gyX(), m = gyM(), first = m + "-01", last = gMEnd(m), H = x.H.filter((h) => h.start_date <= last && (!h.end_date || h.end_date >= first));
  if (!H.length) return toast("No habits in this month to export", "error");
  const wb = new ExcelJS.Workbook(); wb.creator = "NasLog"; wb.created = new Date();
  const edge = { style: "thin", color: { argb: "FFE3DFF1" } }, grid = { top: edge, left: edge, bottom: edge, right: edge };
  const tone = (p) => (p >= 80 ? { f: "FFDCFCE7", c: "FF166534" } : p >= 50 ? { f: "FFDBEAFE", c: "FF1E40AF" } : { f: "FFFEE2E2", c: "FF991B1B" });
  const paint = (cell, t) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: t.f } }; cell.font = { bold: true, color: { argb: t.c } }; };
  const sheet = (name, cols) => {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] }); ws.columns = cols; const h = ws.getRow(1); h.height = 40;
    h.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF7C3AED" } }; c.alignment = { vertical: "middle", horizontal: "center", wrapText: true }; c.border = grid; });
    return ws;
  };
  const style = (ws) => ws.eachRow((r, n) => { if (n > 1) r.eachCell({ includeEmpty: true }, (c) => { c.border = grid; c.alignment = { vertical: "middle", horizontal: "center" }; }); });
  const cellOf = (h, d) => { if (!gySched(h, d, x)) { const e = x.C[h.id]?.[d]; return e && e.value != null ? gyNum(e.value) : "–"; } const c = x.C[h.id]?.[d]; if (c?.status === "done") return c.value != null ? gyNum(c.value) : "✓"; return gyDay(h) && d < x.today ? "✗" : ""; };

  const w1 = sheet(gyMonthName(m), [{ header: "Date", key: "d", width: 13 }, { header: "Day", key: "w", width: 8 }, ...H.map((h, i) => ({ header: h.name, key: "h" + i, width: Math.min(24, Math.max(13, h.name.length * 0.9)) })), { header: "Score", key: "s", width: 10 }, { header: "Day result", key: "res", width: 13 }]);
  const scores = [];
  for (let d = first; d <= last; d = gAdd(d, 1)) {
    const r = d <= x.today ? gyRange(d, d, x, false) : null, tot = r ? r.done + r.fail + r.pend : 0, sc = tot ? (r.done / tot) * 100 : null, outs = d <= x.today ? x.H.filter(gyDay).map((h) => gyOut(h, d, x)).filter(Boolean) : [], o = { d, w: GWD[gDow(d)], s: sc == null ? "" : sc / 100, res: outs.includes("fail") ? "Missed" : outs.length && !outs.includes("pending") ? "Perfect" : "" };
    H.forEach((h, i) => (o["h" + i] = cellOf(h, d))); scores.push(sc); w1.addRow(o).getCell(H.length + 3).numFmt = "0%";
  }
  style(w1);
  w1.eachRow((r, n) => { if (n > 1) { r.eachCell((c) => { if (c.value === "✓") c.font = { bold: true, color: { argb: "FF166534" } }; else if (c.value === "✗") c.font = { bold: true, color: { argb: "FF991B1B" } }; else if (c.value === "S") c.font = { bold: true, color: { argb: "FF1E40AF" } }; }); if (scores[n - 2] != null) paint(r.getCell(H.length + 3), tone(scores[n - 2])); const dr = r.getCell(H.length + 4); if (dr.value === "Missed") paint(dr, tone(0)); else if (dr.value === "Perfect") paint(dr, tone(100)); } });

  const w2 = sheet("Habits", [{ header: "Habit", key: "n", width: 28 }, { header: "Schedule", key: "s", width: 30 }, { header: "Streak", key: "c", width: 10 }, { header: "Longest", key: "b", width: 10 }, { header: "Done", key: "d", width: 10 }, { header: "Missed", key: "f", width: 10 }, { header: "Completion", key: "p", width: 13 }]);
  x.H.forEach((h) => { const r = gyHabitStats(h, x); w2.addRow({ n: h.name, s: gyDesc(h), c: r.cur, b: r.best, d: r.cd, f: r.fail, p: r.pct == null ? "" : r.pct / 100 }).getCell("p").numFmt = "0%"; });
  style(w2); w2.eachRow((r, n) => { if (n > 1) { const p = r.getCell("p").value; if (typeof p === "number") paint(r.getCell("p"), tone(p * 100)); } });

  const buf = await wb.xlsx.writeBuffer(), url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), a = document.createElement("a");
  a.href = url; a.download = `NasLog_Habit_Tracker_${m}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast("Excel file downloaded");
}

