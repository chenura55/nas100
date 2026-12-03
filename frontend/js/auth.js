/* ---------- auth + shell ---------- */
function authView() {
  const reg = S.mode === "register";
  $("#app").innerHTML = `<div class="auth card"><div class="logo" style="margin-bottom:18px"><i></i>NasLog</div><h1 style="font-size:28px">${reg ? "Create account" : "Welcome back"}</h1><p class="sub">NAS100 trading journal</p>
  ${reg ? `<input id="nm" placeholder="Name" autocomplete="name">` : ""}<input id="em" type="email" placeholder="Email" autocomplete="email"><input id="pw" type="password" placeholder="Password (6+ characters)" autocomplete="${reg ? "new-password" : "current-password"}">
  <div class="err" id="err"></div><button class="btn p" style="width:100%;padding:13px" id="go">${reg ? "Sign up" : "Log in"}</button>
  <p class="sub" style="margin:14px 0 0;text-align:center"><a href="#" id="sw" style="color:var(--p2)">${reg ? "Have an account? Log in" : "New here? Create an account"}</a></p></div>`;
  $("#sw").onclick = (e) => { e.preventDefault(); S.mode = reg ? "login" : "register"; authView(); };
  const go = async () => {
    try {
      const d = await api("/api/auth/" + S.mode, "POST", { name: $("#nm")?.value, email: $("#em").value, password: $("#pw").value });
      S.token = localStorage.token = d.token; S.user = d.user; localStorage.user = JSON.stringify(d.user); load();
    } catch (e) { $("#err").textContent = e.message; }
  };
  $("#go").onclick = go; $("#pw").onkeydown = (e) => { if (e.key === "Enter") go(); };
}

const VIEWS = ["dashboard", "calendar", "gym", "journal"], vlabel = (v) => (v === "gym" ? "Habit tracker" : v[0].toUpperCase() + v.slice(1));
const go = (v) => { S.view = v; render(); window.scrollTo({ top: 0, left: 0, behavior: "instant" }); };

