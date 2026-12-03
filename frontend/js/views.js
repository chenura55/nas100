/* ---------- views ---------- */
// Advanced analysis: every journal field split into segments with win rate, expectancy and total R
function advCard(L) {
  if (!L.length) return "";
  const by = (f) => [...new Set(L.map(f).filter(Boolean))].sort().map((k) => [k, L.filter((t) => f(t) === k)]);
  const cf = TFS.flatMap((tf) => CONF[tf].map((c) => [`${tf} ${c}`, L.filter((t) => cfHas(t, tf + "|" + c))]));
  const secs = [
    ["Entry pattern", PATTERNS.map((p) => [p, L.filter((t) => t.entry_pattern === p)])],
    ["Inside bar", [["With inside bar", L.filter((t) => t.inside_bar)], ["No inside bar", L.filter((t) => !t.inside_bar)], ...["1D", "1H", "15min"].map((x) => ["IB on " + x, L.filter((t) => t.inside_bar && t.inside_bar_tf === x)]), ["IB supports bias", L.filter((t) => t.inside_bar && t.inside_bar_bias === "Yes")], ["IB against bias", L.filter((t) => t.inside_bar && t.inside_bar_bias === "No")]]],
    ["All-time high", [["At ATH", L.filter((t) => t.ath)], ["Not at ATH", L.filter((t) => !t.ath)]]],
    ["Invalidation", [["Invalidated", L.filter((t) => t.invalidation)], ["Not invalidated", L.filter((t) => !t.invalidation)], ["I.SMT", L.filter((t) => (t.invalidation_types || []).includes("I.SMT"))], ["SMT", L.filter((t) => (t.invalidation_types || []).includes("SMT"))]]],
    ["Emotion", EMO.map((e) => [e, L.filter((t) => t.emotion === e)])],
    ["NY phase", PHASES.map((e) => [e, L.filter((t) => t.session === e)])],
    ["Entry timing after reversal", ["Before reversal", "0-5 min", "5-15 min", "15-30 min", "30-60 min", "60+ min"].map((b) => [b, L.filter((t) => t.reversal_gap_min != null && lagBucket(t) === b)])],
    ["NY-end liquidity point", by((t) => t.liq_point)],
    ["SL reason (PD array)", by((t) => t.sl_pd_array)],
    ["Confluences", cf],
  ].map(([t, rows]) => [t, rows.filter((r) => r[1].length).map(([k, a]) => [k, a, stats(a)])]).filter((x) => x[1].length);
  const all = secs.flatMap(([t, rows]) => rows.filter((r) => r[1].length >= 3).map(([k, a, st]) => ({ t, k, st }))).sort((a, b) => b.st.exp - a.st.exp);
  const line = (x) => `<div class="ins"><b class="${cls(x.st.exp)}" style="min-width:64px">${rs(x.st.exp)}</b><span>${esc(x.k)} <span class="lbl">· ${x.t} · ${x.st.win.toFixed(0)}% win · ${x.st.n} trades</span></span></div>`;
  const best = all.filter((x) => x.st.exp > 0).slice(0, 4), worst = all.filter((x) => x.st.exp < 0).slice(-4).reverse();
  const row = ([k, a, st]) => `<div class="arow"><span title="${esc(k)}">${esc(k)}</span><span class="lbl">${st.n}×</span><b style="color:${wCol(st.win)}">${st.win.toFixed(0)}%</b><b class="${cls(st.exp)}">${rs(st.exp)}</b><b class="${cls(st.total)}">${rs(st.total)}</b></div>`;
  const hdr = `<div class="arow h"><span>Segment</span><span>Trades</span><span>Win</span><span>Exp.</span><span>Total</span></div>`;
  const reach = RRT.map((k) => { const n = L.filter((t) => t.r_multiple != null && t.r_multiple >= +k).length; return `<div class="arow" style="grid-template-columns:1fr 50px 60px"><span>Reached 1:${k}+</span><span class="lbl">${n}×</span><b>${((n / L.length) * 100).toFixed(0)}%</b></div>`; }).join("");
  return `<div class="lbl" style="margin:22px 0 -4px;font-size:15px;color:var(--text)"><b>Advanced analysis</b> <span class="lbl">· Exp. = expectancy (avg R per trade). Segments with 3+ trades are used for insights.</span></div>
  <div class="bkg"><div class="card"><div class="ct">Best edges</div>${best.length ? best.map(line).join("") : `<div class="empty sm">Not enough data yet</div>`}</div>
  <div class="card"><div class="ct">Weakest spots</div>${worst.length ? worst.map(line).join("") : `<div class="empty sm">Nothing losing yet</div>`}</div>
  <div class="card"><div class="ct">How far trades run (actual R)</div>${reach}</div>
  ${secs.map(([t, rows]) => `<div class="card"><div class="ct">${t}</div>${hdr}${rows.map(row).join("")}</div>`).join("")}</div>`;
}
function periodCard(L, st, label, margin) {
  const kv = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
  return `<div class="card" style="margin:${margin}"><div class="ct">Period summary · ${label}</div><div class="kv cmp">
    ${kv("Win rate", `<span class="${st.n ? (st.win >= 50 ? "up" : "dn") : ""}">${st.n ? st.win.toFixed(1) + "%" : "-"}</span>`)}${kv("Total trades", st.n)}
    ${kv("Buy trades", st.buys)}${kv("Sell trades", st.sells)}
    ${kv("Avg win R:R (actual)", st.avgWRR ? "1:" + st.avgWRR.toFixed(2) : "-")}${kv("Expectancy / trade", `<span class="${cls(st.exp)}">${rs(st.exp)}</span>`)}
    ${kv("Max win streak", `<span class="up">${st.ws}</span>`)}${kv("Max losing streak", `<span class="dn">${st.ls}</span>`)}
    ${kv("R:R factor", rf(st.rrf))}${kv("Avg entry after reversal", st.avgLag != null ? dur(Math.round(st.avgLag)) : "-")}</div>
    <p class="lbl" style="margin:10px 0 0">R:R factor = total planned R:R of winning trades ÷ total planned R:R of losing trades. Expectancy = (win% × avg win R) + (loss% × avg loss R).</p></div>`;
}
function dash() {
  const L = rangeTrades(), st = stats(L), tot = st.n || 1;
  const td = fwd().filter((t) => t.trade_date === today()), tp = td.reduce((a, t) => a + rv(t), 0);
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const gx = gyX(), gt = gyRange(today(), today(), gx, false), gtot = gt.done + gt.pend + gt.fail, gp = gtot ? (gt.done / gtot) * 100 : 0, gov = gyOverall(gx), gmo = gyRange(gM1(today()), gMEnd(today().slice(0, 7)), gx), gdt = gyDayTally(gM1(today()), today(), gx), nm = esc(S.user?.name || "trader");
  const rng = [["all", "All"], ["90", "90D"], ["30", "30D"], ["7", "7D"]].map(([k, l]) => `<button class="${S.range === k ? "on" : ""}" data-rg="${k}">${l}</button>`).join("");
  const wins = st.tp, loss = st.sl;
  const recent = fwd().slice(0, 5).map((t) => `<div class="rt"><span class="tag ${t.direction}">${t.direction}</span><div class="m"><b>${t.entry_price} → ${t.exit_price}</b><small>${t.trade_date} · ${dur(t.duration_min)}${t.setup ? " · " + esc(t.setup) : ""}</small></div><span class="tag ${t.outcome}">${t.outcome}</span><b class="${cls(rv(t))}" style="min-width:64px;text-align:right">${t.r_multiple != null ? rs(t.r_multiple) : "-"}</b></div>`).join("");
  const kv = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
  return `<div class="dash">
    <div class="card hero"><div class="ph" style="align-items:center"><div><div class="lbl">${greet}</div><h1>${nm}</h1></div><div class="rng">${rng}</div></div>
      <div class="hero-main"><div><div class="lbl">Total R</div><div class="huge ${st.total > 0 ? "up" : st.total < 0 ? "dn" : ""}">${rs(st.total)}</div>
        <div class="hchips"><span class="chip">${st.n} trades</span><span class="chip">Today <b class="${cls(tp)}">${rs(tp)}</b></span><span class="chip">${st.win.toFixed(0)}% win</span></div></div>
        <div class="spark">${curve(L, { mini: true })}</div></div></div>
    <div class="card pmc"><div class="ct">Habit tracker · ${nice(today()).split(",")[0]}</div><div class="pmr">${donut([{ v: gp / 100, c: gp >= 80 ? "#c6f432" : gp >= 50 ? "#38bdf8" : gt.fail ? "#f0627a" : "#7c3aed" }], gtot ? Math.round(gp) + "%" : "–", gtot ? `${gt.done}/${gtot} done` : S.habits.length ? "rest day" : "no habits", 112)}
      <div style="min-width:0"><div class="lbl">${!S.habits.length ? "Set up your habits" : !gtot ? "Nothing due today" : gp === 100 ? "Perfect day so far" : "Keep ticking today's habits"}</div><div style="margin:4px 0 12px"><b>${gov.cur}</b> <span class="lbl">day streak</span></div><button class="btn p" data-nav="gym">Open tracker</button></div></div></div></div>
  ${dashBadges(gx)}
  <div class="kpis">
    <div class="card kpi" style="--a:var(--lime)"><div class="lbl">Win rate</div><div class="big">${st.win.toFixed(1)}%</div><div class="lbl">${wins} wins · ${loss} losses</div></div>
    <div class="card kpi" style="--a:var(--p2)"><div class="lbl">Profit factor</div><div class="big">${st.pf === Infinity ? "∞" : st.pf.toFixed(2)}</div><div class="lbl">${rs(st.avgW)} / ${rs(st.avgL)}</div></div>
    <div class="card kpi" style="--a:var(--blue)"><div class="lbl">Average R</div><div class="big ${cls(st.avgR)}">${sign(st.avgR)}R</div><div class="lbl">Best ${rs(st.best)}</div></div>
    <div class="card kpi" style="--a:var(--lime)"><div class="lbl">Total R</div><div class="big ${cls(st.total)}">${rs(st.total)}</div><div class="lbl">Avg ${dur(st.avgDur)}</div></div>
    <div class="card kpi wide" style="--a:var(--red)"><div class="lbl">Max drawdown</div><div class="big dn">${st.dd ? "-" : ""}${st.dd.toFixed(2)}R</div><div class="lbl">Worst ${rs(st.worst)}</div></div></div>
  <div class="grid two" style="margin-bottom:16px">
    <div class="card"><div class="ph" style="align-items:center;margin-bottom:10px"><div class="ct" style="margin:0">Equity curve (R)</div><span class="lbl">Now <b class="${cls(st.total)}">${rs(st.total)}</b></span></div>${curve(L)}</div>
    <div class="card"><div class="ct">Outcomes</div><div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap">${donut([{ v: st.tp / tot, c: "#c6f432" }, { v: st.be / tot, c: "#38bdf8" }, { v: st.sl / tot, c: "#f0627a" }], st.n, "trades")}
      <div class="legend"><span><i style="background:var(--lime)"></i>TP ${st.tp}</span><span><i style="background:var(--blue)"></i>BE ${st.be}</span><span><i style="background:var(--red)"></i>SL ${st.sl}</span></div></div>
      <div class="kv" style="grid-template-columns:1fr;margin-top:12px">${kv("Avg win", `<span class="up">${rs(st.avgW)}</span>`)}${kv("Avg loss", `<span class="dn">${rs(st.avgL)}</span>`)}</div></div></div>
  <div class="grid two" style="margin-bottom:0">
    <div class="card"><div class="ph" style="align-items:center"><div class="ct">Recent trades</div><button class="pill sm" data-nav="journal">View all</button></div>${recent || `<div class="empty sm">No trades yet. Log your first one.</div>`}</div>
    <div class="card"><div class="ct">More insights</div><div class="kv" style="grid-template-columns:1fr">
      ${kv("Best / worst trade", `<span class="up">${rs(st.best)}</span> / <span class="dn">${rs(st.worst)}</span>`)}${kv("Max win / loss streak", `<span class="up">${st.ws}</span> / <span class="dn">${st.ls}</span>`)}
      ${kv("Avg SL / TP distance", `${st.avgSL.toFixed(1)} / ${st.avgTP.toFixed(1)} pts`)}${kv("Avg win / loss duration", `${dur(st.wDur)} / ${dur(st.lDur)}`)}
      ${kv("Avg MAE (heat taken)", `${st.avgMae.toFixed(1)} pts`)}${kv("Habit streak (now / best)", `<b>${gov.cur}</b> / ${gov.best} days`)}${kv("Habits this month", gyPct(gmo.pct))}${kv("Perfect / missed days (month)", `<span class="up">${gdt.perfect}</span> / <span class="dn">${gdt.miss}</span>`)}
      </div></div></div>
  ${periodCard(L, st, S.range === "all" ? "All time" : "Last " + S.range + " days", "16px 0 0")}
  ${gyTradeLink(gx, L, "16px 0 0")}
  <div class="bkg">${bk("By NY phase", group(L, (t) => t.session))}${bk("By weekday", group(L, (t) => DAYS[new Date(t.trade_date + "T00:00").getDay()]))}${bk("By entry pattern", group(L, (t) => t.entry_pattern))}${bk("By mistake", group(L.filter((t) => t.mistake), (t) => t.mistake))}${bk("By SL reason (PD array)", group(L.filter((t) => t.sl_pd_array), (t) => t.sl_pd_array))}${bk("By entry timing", group(L.filter((t) => t.reversal_gap_min != null), lagBucket))}${bk("By side", group(L, (t) => t.direction))}${bk("By liquidity point", group(L.filter((t) => t.liq_point), (t) => t.liq_point))}</div>
  ${advCard(L)}`;
}

function calView() {
  const { y, m } = S.cal, days = new Date(y, m + 1, 0).getDate(), off = (new Date(y, m, 1).getDay() + 6) % 7, pre = `${y}-${String(m + 1).padStart(2, "0")}`;
  const by = {}; fwd().forEach((t) => { if (t.trade_date.startsWith(pre)) { const o = (by[t.trade_date] = by[t.trade_date] || { p: 0, n: 0 }); o.p += rv(t); o.n++; } });
  const vals = Object.values(by), tot = vals.reduce((a, o) => a + o.p, 0), cnt = vals.reduce((a, o) => a + o.n, 0), gd = vals.filter((o) => o.p > 0).length, rd = vals.filter((o) => o.p < 0).length;
  const arr = Array(off).fill(null); for (let d = 1; d <= days; d++) arr.push({ d, key: `${pre}-${String(d).padStart(2, "0")}` }); while (arr.length % 7) arr.push(null);
  let grid = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Week"].map((h) => `<div class="h ${h === "Week" ? "wk" : ""}">${h}</div>`).join("");
  for (let w = 0; w < arr.length; w += 7) {
    const wk = arr.slice(w, w + 7); let wp = 0, wn = 0;
    grid += wk.map((c) => { if (!c) return `<div class="cd blank"></div>`; const x = by[c.key]; if (x) { wp += x.p; wn += x.n; }
      return `<div class="cd ${x ? (x.p > 0 ? "win" : x.p < 0 ? "loss" : "be") : ""}" ${x ? `data-day="${c.key}"` : ""}><span class="dnum">${c.d}</span>${x ? `<b>${rs(x.p)}</b><small>${x.n} trade${x.n > 1 ? "s" : ""}</small>` : ""}</div>`; }).join("");
    grid += `<div class="cd wk"><span class="dnum">Week ${w / 7 + 1}</span>${wn ? `<b class="${cls(wp)}">${rs(wp)}</b><small>${wn} trade${wn > 1 ? "s" : ""}</small>` : ""}</div>`;
  }
  const name = new Date(y, m, 1).toLocaleString("en", { month: "long", year: "numeric" });
  return `<div style="display:flex;align-items:center;gap:12px;margin-bottom:6px"><button class="pill" id="cp">${ico("chevron-left")}</button><h1 style="margin:0;font-size:28px;flex:1;text-align:center">${name}</h1><button class="pill" id="cn">${ico("chevron-right")}</button></div>
  <p class="sub" style="text-align:center">Total <b class="${cls(tot)}">${rs(tot)}</b> · ${cnt} trades · ${gd} green · ${rd} red. Tap a day to open its trades.</p><div class="card"><div class="cal">${grid}</div></div>`;
}

function journalView(list, st) {
  const f = S.jc, keys = [...f.sel], on = (k) => (f.sel.has(k) ? "on" : "");
  const sel = (k, all, opts) => `<select data-ff="${k}"><option value="">${all}</option>${opts.map(([v, l]) => `<option value="${v}" ${S.f[k] === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const base = filtered(true), mfc = ["pat", "ph", "emo", "ath", "ib", "ibtf", "ibb", "inv", "liq"].filter((k) => S.f[k]).length;
  const ppBtns = [["today", "Today"], ["7", "7D"], ["30", "30D"], ["90", "90D"], ["month", "This month"], ["all", "All time"]].map(([k, l]) => `<button class="pill sm ${ppOn(k) ? "on" : ""}" data-pp="${k}">${l}</button>`).join("");
  const rrChips = RRT.map((k) => `<button class="pill sm ${S.f.rr.has(k) ? "on" : ""}" data-rr="${k}">1:${k}+ <span style="opacity:.55">${base.filter((t) => reach(t, k)).length}</span></button>`).join("");
  const moreP = S.mf ? `<div class="card" style="margin-bottom:14px"><div class="filters" style="margin:0">${sel("pat", "Entry pattern", PATTERNS.map((x) => [x, x]))}${sel("ph", "NY phase", PHASES.map((x) => [x, x]))}${sel("emo", "Emotion", EMO.map((x) => [x, x]))}${sel("ath", "ATH: any", [["1", "At ATH"], ["0", "Not at ATH"]])}${sel("ib", "Inside bar: any", [["1", "Inside bar"], ["0", "No inside bar"]])}${sel("ibtf", "IB timeframe", [["1D", "1D"], ["1H", "1H"], ["15min", "15min"]])}${sel("ibb", "IB bias: any", [["Yes", "Supports bias"], ["No", "Doesn't support"]])}${sel("inv", "Invalidation: any", [["1", "Invalidated"], ["0", "Not invalidated"]])}${sel("liq", "Liquidity point", [...new Set(S.trades.map((t) => t.liq_point).filter(Boolean))].sort().map((x) => [esc(x), esc(x)]))}</div></div>` : "";
  const periodLbl = S.f.from || S.f.to ? `${S.f.from || "start"} → ${S.f.to || "today"}` : "All time";
  const cnt = (k) => S.trades.filter((t) => k === "all" || (t.trade_type || "forward") === k).length;
  const tabs = [["all", "All"], ["forward", "Forward testing"], ["backtest", "Backtesting"]].map(([k, l]) => `<button class="pill ${S.jt === k ? "on" : ""}" data-jt="${k}">${l} <span style="opacity:.55">${cnt(k)}</span></button>`).join("");
  const ty = (t) => ((t.trade_type || "forward") === "backtest" ? "Backtest" : "Forward");
  const cfTags = (t) => TFS.filter((tf) => (t.confluences?.[tf] || []).length).map((tf) => `<span class="tag"><b style="color:var(--p2);margin-right:4px">${tf}</b>${t.confluences[tf].map(esc).join(" · ")}</span>`).join("");
  const rtxt = (t) => (t.r_multiple != null ? rs(t.r_multiple) : "-");
  const kp = (a, b, c, col, x = "") => `<div class="card kpi ${x}" style="--a:${col}"><div class="lbl">${a}</div><div class="big">${b}</div><div class="lbl">${c}</div></div>`;
  const rows = list.map((t) => `<tr><td>${t.trade_date}</td><td><span class="tag">${ty(t)}</span></td><td><span class="tag ${t.direction}">${t.direction}</span></td><td><span class="tag ${t.outcome}">${t.outcome}</span></td>
      <td>${t.entry_price}</td><td>${t.exit_price}</td><td>${t.sl_price ?? "-"}</td><td>${t.tp_price ?? "-"}</td><td>${t.sl_points ?? "-"}</td><td>${t.tp_points ?? "-"}</td><td>${t.planned_rr ? "1:" + t.planned_rr : "-"}</td>
      <td class="${cls(t.r_multiple)}">${rtxt(t)}</td><td>${t.mfe ?? "-"}</td><td>${t.mae ?? "-"}</td>
      <td>${fmtT(t.entry_time)}</td><td>${fmtT(t.close_time)}</td><td>${dur(t.duration_min)}</td><td>${lagTxt(t)}</td><td>${esc(t.session)}</td><td>${esc(t.entry_pattern)}</td>
      <td style="white-space:normal;min-width:240px"><div class="tfl">${cfTags(t)}</div></td><td style="white-space:normal;min-width:130px"><div class="tfl">${flags(t)}</div></td><td>${esc(t.sl_pd_array)}</td><td>${esc(t.liq_point)}</td><td>${esc(t.followed_plan)}</td><td>${esc(t.mistake)}</td><td>${esc(t.emotion)}</td><td>${t.rating ? t.rating + "/5" : ""}</td>
      <td>${safeUrl(t.screenshot) ? `<a href="${safeUrl(t.screenshot)}" target="_blank" rel="noopener" style="color:var(--p2)">View</a>` : ""}<button class="x" data-e="${t.id}">Edit</button><button class="x" data-d="${t.id}">Delete</button></td></tr>`).join("");
  const mc = list.map((t) => `<div class="card mcard"><div class="r1"><span><span class="tag">${ty(t)}</span> <span class="tag ${t.direction}">${t.direction}</span> <span class="tag ${t.outcome}">${t.outcome}</span></span><b class="${cls(t.r_multiple)}">${rtxt(t)}</b></div>
      <div class="lbl">${t.trade_date} · ${fmtT(t.entry_time).slice(6)}–${fmtT(t.close_time).slice(6)} · ${dur(t.duration_min)}</div>
      <div class="g2"><div><span class="lbl">Entry → Exit</span><br>${t.entry_price} → ${t.exit_price}</div><div><span class="lbl">SL / TP pts</span><br>${t.sl_points ?? "-"} / ${t.tp_points ?? "-"}</div>
      <div><span class="lbl">Plan RR</span><br>${t.planned_rr ? "1:" + t.planned_rr : "-"}</div><div><span class="lbl">MFE / MAE</span><br>${t.mfe ?? "-"} / ${t.mae ?? "-"}</div></div>
      <div class="tfl" style="margin-bottom:8px">${cfTags(t)}${flags(t)}</div>
      <div class="lbl">${[t.session, t.entry_pattern, t.reversal_gap_min != null ? "Rev " + lagTxt(t) : "", t.sl_pd_array ? "SL: " + t.sl_pd_array : "", t.liq_point ? "Liq: " + t.liq_point : "", t.followed_plan ? "Plan: " + t.followed_plan : "", t.mistake, t.emotion].filter(Boolean).map(esc).join(" · ")}</div>
      <div style="margin-top:8px">${safeUrl(t.screenshot) ? `<a href="${safeUrl(t.screenshot)}" target="_blank" rel="noopener" style="color:var(--p2);margin-right:14px">Screenshot</a>` : ""}<button class="x" data-e="${t.id}">Edit</button> <button class="x" data-d="${t.id}">Delete</button></div></div>`).join("");
  const frows = TFS.map((tf) => `<div class="cfr"><button class="cc tfa sm ${on(tf + "|*")}" data-fk="${tf}|*">${tf}</button>${CONF[tf].map((c) => `<button class="cc sm ${on(tf + "|" + c)}" data-fk="${tf}|${esc(c)}">${esc(c)}</button>`).join("")}</div>`).join("");
  const panel = f.open ? `<div class="card" style="margin-bottom:14px"><div class="ph" style="align-items:center"><div class="ct" style="margin:0">Filter by confluence</div>
      <div class="seg m"><button type="button" class="${f.mode === "all" ? "on" : ""}" data-fm="all">All</button><button type="button" class="${f.mode === "any" ? "on" : ""}" data-fm="any">Any</button></div></div>
      <p class="lbl" style="margin:8px 0 6px">Tap confluences one by one and the win rate above updates. <b>All</b> = every selected one was present (e.g. 15min SCB + 1H SCB). <b>Any</b> = at least one. Tapping a timeframe name = any confluence on that timeframe.</p>${frows}</div>` : "";
  const active = keys.length && !f.open ? `<div class="lbl" style="margin:-4px 0 12px">Confluence filter (${f.mode === "all" ? "ALL" : "ANY"}): ${keys.map((k) => esc(k.replace("|*", " (any)").replace("|", " "))).join(" · ")}</div>` : "";
  return `<div class="ph"><div><h1>Journal</h1><p class="sub">${st.n} trades · <b class="${cls(st.total)}">${rs(st.total)}</b> · ${st.win.toFixed(0)}% win rate · avg ${dur(st.avgDur)}</p></div>
    <button class="btn g" id="exportJ" ${list.length ? "" : "disabled"} title="Export the filtered trades to an Excel file">${ico("arrow-down-tray")}Export Excel</button></div>
    <div class="chips" style="margin:0 0 14px">${tabs}</div>
    <div class="kpis">${kp("Win rate", `<span class="${st.n ? (st.win >= 50 ? "up" : "dn") : ""}">${st.n ? st.win.toFixed(1) + "%" : "-"}</span>`, `${st.tp} TP · ${st.sl} SL · ${st.be} BE`, "var(--lime)")}${kp("Trades", st.n, `of ${S.trades.length} total`, "var(--p2)")}${kp("Total R", `<span class="${cls(st.total)}">${rs(st.total)}</span>`, "matching filter", "var(--blue)")}${kp("Expectancy", `<span class="${cls(st.exp)}">${rs(st.exp)}</span>`, `per trade · Avg R ${sign(st.avgR)}`, "var(--blue)")}${kp("Profit factor", st.pf === Infinity ? "∞" : st.pf.toFixed(2), `Max DD ${st.dd ? "-" : ""}${st.dd.toFixed(2)}R`, "var(--p2)", "wide")}</div>
    ${periodCard(list, st, periodLbl, "0 0 16px")}
    <div class="filters">${sel("dir", "Buy & Sell", [["BUY", "BUY"], ["SELL", "SELL"]])}${sel("out", "TP, SL & BE", [["TP", "TP"], ["SL", "SL"], ["BE", "BE"]])}
    <input type="date" data-ff="from" value="${S.f.from}" title="From date"><input type="date" data-ff="to" value="${S.f.to}" title="To date">
    <button class="pill sm ${keys.length || f.open ? "on" : ""}" id="jco">Confluences${keys.length ? " (" + keys.length + ")" : ""}</button>
    <button class="pill sm ${mfc || S.mf ? "on" : ""}" id="mfo">More filters${mfc ? " (" + mfc + ")" : ""}</button>
    <button class="pill sm" id="clearF" title="Clear all filters">Clear</button></div>
    <div class="chips" style="margin:0 0 10px">${ppBtns}</div>
    <div class="chips" style="margin:0 0 12px"><span class="lbl" style="align-self:center" title="Actual result. 1:2+ includes every trade that closed at 2R or more (1:2, 1:3, 1:4…)">Reached R:R</span>${rrChips}</div>${moreP}${panel}${active}
    <div class="card scroll tbl">${rows ? `<table><tr><th>Date</th><th>Type</th><th>Side</th><th>Result</th><th>Entry</th><th>Exit</th><th>SL</th><th>TP</th><th>SL pts</th><th>TP pts</th><th>Plan RR</th><th>R</th><th>MFE</th><th>MAE</th><th>Entry time</th><th>Close time</th><th>Duration</th><th>Rev. lag</th><th>NY phase</th><th>Pattern</th><th>Confluences</th><th>Flags</th><th>SL reason</th><th>Liquidity pt</th><th>Plan?</th><th>Mistake</th><th>Emotion</th><th>Rating</th><th></th></tr>${rows}</table>` : `<div class="empty">${S.trades.length ? "No trades match these filters." : "No trades yet. Log your first NAS100 trade with “New trade”."}</div>`}</div><div class="mc">${mc || `<div class="card empty">${S.trades.length ? "No trades match these filters." : "No trades yet. Tap “New trade”."}</div>`}</div>`;
}

/* ---------- entry confluences ---------- */
function cbody() {
  const M = S.cfm;
  $("#cb").innerHTML = TFS.map((tf) => { const n = M.data[tf].size, open = M.open === tf;
    return `<button type="button" class="tfh ${open ? "open" : ""}" data-ot="${tf}"><b>${tf}</b>${n ? `<span class="n">${n} ticked</span>` : ""}<span class="lbl">${ico(open ? "chevron-up" : "chevron-down")}</span></button>${open ? `<div class="cchips">${CONF[tf].map((c) => `<button type="button" class="cc ${M.data[tf].has(c) ? "on" : ""}" data-cc="${tf}|${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}`; }).join("");
  document.querySelectorAll("[data-ot]").forEach((b) => (b.onclick = () => { M.open = M.open === b.dataset.ot ? null : b.dataset.ot; cbody(); }));
  document.querySelectorAll("[data-cc]").forEach((b) => (b.onclick = () => { const i = b.dataset.cc.indexOf("|"), tf = b.dataset.cc.slice(0, i), c = b.dataset.cc.slice(i + 1), set = M.data[tf]; set.has(c) ? set.delete(c) : set.add(c); cbody(); }));
}

/* ---------- trade popup ---------- */
function formHtml() {
  const n = (id, l, ph = "") => `<div><label>${l}</label><input id="${id}" type="number" step="0.01" inputmode="decimal" placeholder="${ph}"></div>`;
  const o = (a) => a.map((x) => `<option>${x}</option>`).join("");
  return `<div class="f">
  <div class="full"><label>Trade type</label><div class="seg ty" id="ty"><button type="button" data-v="forward">Forward testing</button><button type="button" data-v="backtest">Backtesting</button></div></div>
  <div><label>Side</label><div class="seg" id="sd"><button type="button" data-v="BUY">Buy</button><button type="button" data-v="SELL">Sell</button></div></div>
  <div><label>Result</label><div class="seg" id="oc"><button type="button" data-v="TP">TP</button><button type="button" data-v="SL">SL</button><button type="button" data-v="BE">BE</button></div></div>
  ${n("ep", "Entry price")}${n("xp", "Exit price")}${n("sp", "Stop loss (SL) price")}${n("tp", "Take profit (TP) price")}
  <div><label>Entry date</label><input id="ed" type="date"></div><div><label>Entry time</label><input id="et" type="time"></div>
  <div><label>Close time</label><input id="ct" type="time"></div><div><label>Market reversal time</label><input id="rv" type="time"></div>
  <div class="full"><label>NY phase</label><select id="se"><option value="">-</option>${o(PHASES)}</select></div>
  <div><label>Emotion</label><select id="em"><option value="">-</option>${o(EMO)}</select></div><div><label>Followed my plan?</label><select id="fp"><option value="">-</option><option>Yes</option><option>No</option></select></div>
  ${n("mf", "Max move in favour (MFE, pts)", "Best price reached after entry")}${n("ma", "Max move against (MAE, pts)", "Worst drawdown after entry")}
  ${n("rk", "Risk % of account")}<div><label>Execution rating</label><select id="rt"><option value="">-</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></div>
  <div><label>Mistake</label><select id="mi"><option value="">None</option><option>Early entry</option><option>Late entry</option><option>Moved SL</option><option>Cut winner early</option><option>Over-risked</option><option>Overtrading</option><option>No setup</option><option>Revenge trade</option></select></div><div><label>Screenshot link</label><input id="sc" placeholder="TradingView / image URL"></div>
  <div class="full"><label>NY session-end liquidity point (where the trade grew)</label><input id="lq" list="lql" maxlength="120" placeholder="e.g. PDH, Asia low, equal highs…"><datalist id="lql">${["PDH", "PDL", "PWH", "PWL", "Asia high", "Asia low", "London high", "London low", "NY AM high", "NY AM low", "Equal highs", "Equal lows", "Session high", "Session low", "Old high", "Old low"].map((x) => `<option value="${x}">`).join("")}</datalist></div>
  <div class="full" id="xb"></div>
  <div class="full"><label>Entry confluences</label><div id="cb"></div></div>
  <div class="full"><label>Notes</label><textarea id="nt" rows="3" placeholder="Why did you take it? What would you change?"></textarea></div>
  <div class="full live" id="lv"></div></div>`;
}

// Entry pattern, market context, invalidation and SL reason. All tick based, state lives in S.xs
function xbody() {
  const X = S.xs, tk = (k, l, on) => `<button type="button" class="tk ${on ? "on" : ""}" data-x="${k}"><i>${ico("check")}</i>${esc(l)}</button>`, two = (k, a, cur) => `<div class="tks">${a.map((c) => tk(k + "|" + c, c, cur === c)).join("")}</div>`;
  $("#xb").innerHTML = `<div class="sec"><div class="lbl">Entry pattern</div>${two("pat", PATTERNS, X.pat)}</div>
  <div class="sec"><div class="lbl">Market context</div>${tk("ath", "Market at all-time high (ATH)", X.ath)}${tk("ib", "Inside bar present", X.ib)}
    ${X.ib ? `<div class="sub2"><div class="lbl">Inside bar timeframe</div>${two("ibtf", ["1D", "1H", "15min"], X.ibtf)}<div class="lbl">Does it support the bias?</div><div class="tks">${tk("ibb|Yes", "Supports bias", X.ibb === "Yes")}${tk("ibb|No", "Doesn't support bias", X.ibb === "No")}</div></div>` : ""}
    ${tk("inv", "Invalidation", X.inv)}${X.inv ? `<div class="sub2"><div class="tks">${["I.SMT", "SMT"].map((c) => tk("it|" + c, c, X.it.has(c))).join("")}</div></div>` : ""}</div>
  ${X.o === "SL" ? `<div class="sec"><div class="lbl">Stop loss reason</div>${tk("ret", "Retracement came after my entry", X.ret)}${X.ret ? `<div class="sub2"><div class="lbl">PD array that caused the SL</div>${two("pd", PD, X.pd)}</div>` : ""}</div>` : ""}`;
  document.querySelectorAll("[data-x]").forEach((b) => (b.onclick = () => {
    const i = b.dataset.x.indexOf("|"), k = i < 0 ? b.dataset.x : b.dataset.x.slice(0, i), c = i < 0 ? "" : b.dataset.x.slice(i + 1);
    if (k === "it") X.it.has(c) ? X.it.delete(c) : X.it.add(c); else if (["pat", "ibtf", "ibb", "pd"].includes(k)) X[k] = X[k] === c ? "" : c; else X[k] = !X[k];
    xbody();
  }));
}

async function openForm(t) {
  if (!window.Swal) return noSwal();
  S.editing = t?.id || null;
  const v = (S.xs = { d: t?.direction || "BUY", o: t?.outcome || "TP", t: t?.trade_type || (S.jt === "backtest" ? "backtest" : "forward"), pat: t?.entry_pattern || "", ath: !!t?.ath, ib: !!t?.inside_bar, ibtf: t?.inside_bar_tf || "", ibb: t?.inside_bar_bias || "", inv: !!t?.invalidation, it: new Set(t?.invalidation_types || []), ret: !!t?.retracement, pd: t?.sl_pd_array || "" });
  S.cfm = { open: null, data: Object.fromEntries(TFS.map((tf) => [tf, new Set(t?.confluences?.[tf] || [])])) };
  const res = await Swal.fire({
    ...pop("nl-form"), title: t ? "Edit trade" : "New trade", html: formHtml(), confirmButtonText: "Save trade",
    didOpen: () => {
      const set = (id, val) => ($("#" + id).value = val ?? "");
      set("ep", t?.entry_price); set("xp", t?.exit_price); set("sp", t?.sl_price); set("tp", t?.tp_price);
      set("ed", t ? t.entry_time.slice(0, 10) : today()); set("et", t?.entry_time?.slice(11, 16)); set("ct", t?.close_time?.slice(11, 16)); set("rv", t?.reversal_time?.slice(11, 16));
      set("lq", t?.liq_point); set("se", t?.session); set("em", t?.emotion); set("fp", t?.followed_plan); set("mf", t?.mfe); set("ma", t?.mae); set("rk", t?.risk_pct); set("rt", t?.rating); set("mi", t?.mistake); set("sc", t?.screenshot); set("nt", t?.notes);
      const live = () => {
        const e = +$("#ep").value, x = +$("#xp").value, s = $("#sp").value, p = (v.d === "BUY" ? x - e : e - x), d = $("#ed").value, dt = (tm) => (d && tm ? new Date(d + "T" + tm) : null);
        const en = dt($("#et").value), cl = dt($("#ct").value), rvt = dt($("#rv").value), m = en && cl ? (cl - en) / 60000 : NaN, lag = en && rvt ? Math.round((en - rvt) / 60000) : null;
        const ok = $("#ep").value && $("#xp").value, sl = +s, tpv = $("#tp").value, slp = s ? Math.abs(e - sl) : null, tpp = tpv ? Math.abs(+tpv - e) : null;
        $("#lv").innerHTML = `<div><div class="lbl">Entry → SL</div><b>${slp != null ? slp.toFixed(1) + " pts" : "-"}</b></div><div><div class="lbl">Entry → TP</div><b>${tpp != null ? tpp.toFixed(1) + " pts" : "-"}</b></div><div><div class="lbl">Planned RR</div><b>${slp && tpp ? "1:" + (tpp / slp).toFixed(2) : "-"}</b></div><div><div class="lbl">R result</div><b>${ok && s && slp ? sign(p / slp) + "R" : "-"}</b></div><div><div class="lbl">Duration</div><b>${m >= 0 ? dur(Math.round(m)) : "-"}</b></div><div><div class="lbl">Entry vs reversal</div><b>${lag != null ? dur(Math.abs(lag)) + (lag >= 0 ? " after" : " before") : "-"}</b></div>`;
      };
      const seg = (id, key) => { const el = $("#" + id), paint = () => el.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v[key])); el.querySelectorAll("button").forEach((b) => (b.onclick = () => { v[key] = b.dataset.v; paint(); live(); xbody(); })); paint(); };
      seg("sd", "d"); seg("oc", "o"); seg("ty", "t"); cbody(); xbody(); ["ep", "xp", "sp", "tp", "ed", "et", "ct", "rv"].forEach((i) => ($("#" + i).oninput = live)); live();
    },
    preConfirm: async () => {
      const g = (id) => $("#" + id).value, d = g("ed"), at = (tm) => (d && tm ? `${d}T${tm}` : "");
      const body = { direction: v.d, outcome: v.o, entry_price: g("ep"), exit_price: g("xp"), sl_price: g("sp"), tp_price: g("tp"), entry_time: at(g("et")), close_time: at(g("ct")), reversal_time: at(g("rv")), session: g("se"), liq_point: g("lq"), emotion: g("em"), followed_plan: g("fp"), mfe: g("mf"), mae: g("ma"), risk_pct: g("rk"), rating: g("rt"), mistake: g("mi"), screenshot: g("sc"), notes: g("nt"), trade_type: v.t,
        entry_pattern: v.pat, ath: v.ath, inside_bar: v.ib, inside_bar_tf: v.ibtf, inside_bar_bias: v.ibb, invalidation: v.inv, invalidation_types: [...v.it], retracement: v.ret, sl_pd_array: v.pd, confluences: Object.fromEntries(TFS.map((tf) => [tf, [...S.cfm.data[tf]]])) };
      try { await api("/api/trades" + (S.editing ? "/" + S.editing : ""), S.editing ? "PUT" : "POST", body); return true; }
      catch (e) { Swal.showValidationMessage(e.message); return false; }
    },
  });
  if (res.isConfirmed) { await load(); toast(S.editing ? "Trade updated" : "Trade saved"); }
}

