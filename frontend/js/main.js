
// Day rollover: when the date changes in Sri Lanka (00:00), tomorrow's boxes unlock even if the page stays open
let _day = today();
const dayCheck = () => { const t = today(); if (t === _day || document.querySelector(".swal2-container")) return; _day = t; if (S.token) render(); };
let _mob = isMob(); addEventListener("resize", () => { const m = isMob(); if (m !== _mob) { _mob = m; if (S.token && !document.querySelector(".swal2-container")) render(); } });
setInterval(dayCheck, 15000); document.addEventListener("visibilitychange", () => { if (!document.hidden) dayCheck(); }); addEventListener("focus", dayCheck);

S.token ? load().catch(authView) : authView();
