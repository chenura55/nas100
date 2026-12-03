function render() {
  if (!S.token) return authView();
  const app = $("#app"), sy = window.scrollY, hs = [...document.querySelectorAll(".chips")].map((c) => c.scrollLeft);
  app.style.minHeight = app.offsetHeight + "px"; // the page never shrinks while it is redrawn, so the scroll position cannot jump
  const list = filtered(), st = stats(list);
  const nav = VIEWS.map((v) => `<button class="pill ${S.view === v ? "on" : ""}" data-nav="${v}">${vlabel(v)}</button>`).join("");
  const tabs = VIEWS.map((v) => `<button class="${S.view === v ? "on" : ""}" data-nav="${v}">${ICON[v]}<span>${v === "gym" ? "Habits" : vlabel(v)}</span></button>`).join("");
  const head = `<div class="top"><div class="logo"><i></i>NasLog</div><div class="nav">${nav}</div><button class="btn p addbtn ${["dashboard", "gym"].includes(S.view) ? "nomob" : ""}" id="add">+ New trade</button><button class="pill outb" id="out" title="Log out">${ICON.out}<span>Log out</span></button></div>`;
  const body = S.view === "dashboard" ? dash() : S.view === "calendar" ? calView() : S.view === "gym" ? gymView() : journalView(list, st);
  $("#app").innerHTML = head + body + `<nav class="tabbar">${tabs}</nav>`;
  document.querySelectorAll("[data-nav]").forEach((b) => (b.onclick = () => { if (b.dataset.gtab) S.gy.tab = b.dataset.gtab; go(b.dataset.nav); }));
  document.querySelectorAll("[data-rg]").forEach((b) => (b.onclick = () => { S.range = b.dataset.rg; render(); }));
  $("#out").onclick = logout; $("#add").onclick = () => openForm();
  document.querySelectorAll("[data-jt]").forEach((b) => (b.onclick = () => { S.jt = b.dataset.jt; render(); }));
  document.querySelectorAll("[data-fk]").forEach((b) => (b.onclick = () => { const k = b.dataset.fk; S.jc.sel.has(k) ? S.jc.sel.delete(k) : S.jc.sel.add(k); render(); }));
  document.querySelectorAll("[data-fm]").forEach((b) => (b.onclick = () => { S.jc.mode = b.dataset.fm; render(); }));
  if ($("#jco")) $("#jco").onclick = () => { S.jc.open = !S.jc.open; render(); };
  if ($("#cp")) { $("#cp").onclick = () => { if (--S.cal.m < 0) { S.cal.m = 11; S.cal.y--; } render(); }; $("#cn").onclick = () => { if (++S.cal.m > 11) { S.cal.m = 0; S.cal.y++; } render(); }; }
  document.querySelectorAll("[data-day]").forEach((c) => (c.onclick = () => { S.f = { ...F0(), from: c.dataset.day, to: c.dataset.day }; S.jt = "forward"; S.jc.sel = new Set(); go("journal"); }));
  document.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => openForm(S.trades.find((t) => t.id == b.dataset.e))));
  document.querySelectorAll("[data-d]").forEach((b) => (b.onclick = async () => { if (await ask("Delete this trade?", "This can't be undone.")) { await api("/api/trades/" + b.dataset.d, "DELETE"); await load(); toast("Trade deleted"); } }));
  document.querySelectorAll("[data-ff]").forEach((el) => (el.onchange = () => { S.f[el.dataset.ff] = el.value; render(); }));
  document.querySelectorAll("[data-pp]").forEach((b) => (b.onclick = () => { [S.f.from, S.f.to] = ppRange(b.dataset.pp); render(); }));
  document.querySelectorAll("[data-rr]").forEach((b) => (b.onclick = () => { const k = b.dataset.rr; S.f.rr = new Set(S.f.rr.has(k) ? [] : [k]); render(); }));
  if ($("#mfo")) $("#mfo").onclick = () => { S.mf = !S.mf; render(); };
  if ($("#clearF")) $("#clearF").onclick = () => { S.f = F0(); S.jc.sel = new Set(); render(); };
  if ($("#exportJ")) $("#exportJ").onclick = () => exportJournalXlsx(list, st);
  if (S.view === "gym") gyBind();
  document.querySelectorAll(".chips").forEach((c, i) => { if (hs[i]) c.scrollLeft = hs[i]; });
  window.scrollTo({ top: sy, left: 0, behavior: "instant" });
  app.style.minHeight = "";
}
