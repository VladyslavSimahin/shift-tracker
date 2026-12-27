"use strict";
/* Вход (почта/телефон + пароль), облачная синхронизация, подписка Premium. */
const CFG = Object.assign({supabaseUrl:"", supabaseAnonKey:"", price:"₪19 / мес"}, window.APP_CONFIG || {});
const Cloud = {on: !!(CFG.supabaseUrl && CFG.supabaseAnonKey), sb:null, user:null, sub:null, ready:false,
  mode:"login", f:{email:"", pass:""}, msg:"", err:"", busy:false, recovery:false, dirty:false,
  native: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())};
try { Cloud.sub = JSON.parse(localStorage.getItem("shifts.sub")); } catch {}
const gated = () => Cloud.on && !Cloud.user && !localStorage.getItem("shifts.guest") && !localStorage.getItem("shifts.hasAcct");
const getLS = () => +localStorage.getItem("shifts.sync") || 0;
const setLS = t => localStorage.setItem("shifts.sync", String(t));

/* ---- тариф ---- */
function isPremium() { return !!Cloud.px; }          // true только если сервер отдал premium-модуль (см. Cloud.syncPx)
const BENEFITS = ["Несколько работ с разными ставками", "Сверка с расчётным листком (תלוש) и письмо в бухгалтерию", "Авто-время шабата и праздников (Hebcal) + проверка и правка", "Статистика: недели, месяцы, год, из чего сложилась зарплата", "Импорт данных из файла (JSON и CSV)"];

/* ---- вспомогательное ---- */
function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
const tr = m => ({"Invalid login credentials":"Неверная почта или пароль","User already registered":"Такой пользователь уже есть — войдите","Email not confirmed":"Почта не подтверждена — проверьте письмо",
  "Token has expired or is invalid":"Код неверный или устарел","New password should be different from the old password.":"Новый пароль должен отличаться от старого","Password should be at least 6 characters":"Пароль слишком короткий"}[m] || m);
const goStripe = u => { if (!/^https:\/\/(checkout|billing)\.stripe\.com\//.test(String(u))) throw new Error("Некорректный адрес оплаты"); location.href = u; };
async function callFn(name, body) {
  const {data:{session}} = await Cloud.sb.auth.getSession();
  if (!session) throw new Error("Сначала войдите в аккаунт");
  const r = await fetch(`${CFG.supabaseUrl}/functions/v1/${name}`, {method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer " + session.access_token, apikey:CFG.supabaseAnonKey}, body:JSON.stringify(body || {})});
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Ошибка " + r.status); return j;
}

/* ---- инициализация ---- */
/* Premium-код не лежит на сайте: сервер отдаёт его по JWT только при активной подписке (функция premium-bundle).
   Без модуля платные функции физически отсутствуют в приложении — флагом в DevTools их не включить. */
const PXKEY = "shifts.px";
async function runPx(code) {
  const u = URL.createObjectURL(new Blob([code], {type:"text/javascript"}));
  try { await loadScript(u); } finally { URL.revokeObjectURL(u); }
}
Cloud.bootPx = async () => {                 // офлайн-запуск из кэша (кэш есть только у тех, кому сервер уже выдавал код)
  try { const c = JSON.parse(localStorage.getItem(PXKEY)); if (c && typeof c.code === "string" && c.exp > Date.now()) { Cloud.pxUid = c.uid; await runPx(c.code); return; } } catch {}
  localStorage.removeItem(PXKEY);
};
Cloud.syncPx = async () => {
  const s = Cloud.sub, subOn = !!s && ["active","trialing"].includes(s.status) && new Date(s.current_period_end) > Date.now() - 2*864e5;
  const on = subOn || Cloud.isAdmin === true;        // администратор: Premium всегда
  if (Cloud.pxUid && Cloud.user && Cloud.pxUid !== Cloud.user.id) { localStorage.removeItem(PXKEY); return location.reload(); }
  if (!on) { const had = Cloud.px; localStorage.removeItem(PXKEY); if (had) location.reload(); return; }
  try {
    const {data, error} = await Cloud.sb.rpc("get_premium_code");      // сервер проверяет подписку/админа и отдаёт код
    if (error || typeof data !== "string" || data.length < 1000) throw new Error(error ? error.message : "код ещё не загружен в базу");
    const exp = Cloud.isAdmin ? Date.now() + 14*864e5 : new Date(s.current_period_end).getTime() + 2*864e5;
    localStorage.setItem(PXKEY, JSON.stringify({code:data, exp, uid:Cloud.user.id}));
    if (!Cloud.px) { await runPx(data); render(); }
  } catch (e) { Cloud.err = "Не удалось загрузить Premium: " + (e.message || e); console.warn(e); }
};
Cloud.init = async () => {
  if (!Cloud.on) { if (CFG.devPremium) { try { await loadScript("premium.js"); } catch {} } return; }   // devPremium — только для локальной разработки
  await Cloud.bootPx(); if (Cloud.px) render();
  try { await loadScript("vendor/supabase.min.js"); }
  catch { Cloud.err = "Нет связи с сервером — работаем офлайн"; return; }
  Cloud.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true}});
  Cloud.sb.auth.onAuthStateChange((ev, session) => {
    Cloud.user = session ? session.user : null; if (session) localStorage.setItem("shifts.hasAcct", "1");
    if (ev === "PASSWORD_RECOVERY") { Cloud.recovery = true; S.tab = "auth"; }
    setTimeout(async () => { if (Cloud.user) await Cloud.afterLogin(); else { Cloud.sub = null; localStorage.removeItem("shifts.sub"); } Cloud.ready = true; render(); }, 0);
  });
  let lastSync = 0;
  document.addEventListener("visibilitychange", async () => { if (document.hidden || !Cloud.user) return; Cloud.pull();
    if (Date.now() - lastSync > 10*60*1000) { lastSync = Date.now(); if (await Cloud.fetchSub()) { await Cloud.syncPx(); render(); } } });
  const q = new URLSearchParams(location.search);
  if (q.get("checkout") === "success") {
    history.replaceState({}, "", location.pathname); Cloud.msg = "Оплата прошла — активируем Premium…";
    for (let i = 0; i < 10; i++) { await new Promise(r => setTimeout(r, 2000)); if (Cloud.user) { await Cloud.fetchSub(); await Cloud.syncPx(); if (isPremium()) { Cloud.msg = "Premium активирован. Спасибо!"; break; } } }
    render();
  } else if (q.get("checkout") === "cancel") history.replaceState({}, "", location.pathname);
};
Cloud.afterLogin = async () => { try { const r = await Cloud.sb.rpc("is_admin"); Cloud.isAdmin = r.data === true; } catch { Cloud.isAdmin = false; }
  const ok = await Cloud.fetchSub(); if (ok) await Cloud.syncPx(); await Cloud.pull(); };
Cloud.fetchSub = async () => {
  const {data, error} = await Cloud.sb.from("subscriptions").select("status,current_period_end,cancel_at_period_end").eq("user_id", Cloud.user.id).maybeSingle();
  if (error) return false;                       // офлайн/ошибка — оставляем прежний статус и кэш
  Cloud.sub = data || null; localStorage.setItem("shifts.sub", JSON.stringify(Cloud.sub)); return true;
};

/* ---- синхронизация (вся база одной записью, побеждает более новая) ---- */
let pushT;
Cloud.queuePush = () => { if (!Cloud.user || Cloud.adopting) return; Cloud.dirty = true; clearTimeout(pushT); pushT = setTimeout(Cloud.flush, 1500); };
Cloud.flush = async () => {
  clearTimeout(pushT); if (!Cloud.user || !Cloud.sb || !Cloud.dirty) return;
  const t = db.updatedAt || Date.now();
  const {error} = await Cloud.sb.from("user_data").upsert({user_id:Cloud.user.id, data:{...db, sab:{}}, updated_at:new Date(t).toISOString()});
  if (!error) { Cloud.dirty = false; setLS(t); Cloud.err = ""; } else Cloud.err = /PREMIUM_REQUIRED/.test(error.message || "") ? "Несколько работ и сверка синхронизируются только с Premium" : "Не удалось синхронизировать данные";
};
Cloud.pull = async () => {
  if (!Cloud.user) return;
  const {data, error} = await Cloud.sb.from("user_data").select("data,updated_at").eq("user_id", Cloud.user.id).maybeSingle();
  if (error) return;
  const localT = db.updatedAt || 0;
  if (!data) { if (anyShifts() || localT) { Cloud.dirty = true; await Cloud.flush(); } return; }
  const cloudT = Date.parse(data.updated_at);
  if (cloudT === getLS() || cloudT === localT) return;
  const unsynced = localT > getLS();
  let take = false;
  if (!anyShifts()) take = true;
  else if (cloudT > localT) take = !unsynced || confirm("В облаке есть более новые данные, а на этом устройстве — несохранённые изменения.\n\nОК — взять данные из облака.\nОтмена — оставить данные устройства и загрузить их в облако.");
  if (take) {
    Cloud.adopting = true; const sab = db.sab;
    db = migrate(data.data); db.sab = sab; db.updatedAt = cloudT;
    localStorage.setItem(KEY, JSON.stringify(db)); setLS(cloudT); Cloud.adopting = false;
    S.job = "all"; S.sjob = S.rjob = S.setJob = null; render();
  } else { Cloud.dirty = true; await Cloud.flush(); }
};

/* ---- действия ---- */
Cloud.act = async (a) => {
  const [k, v] = a.split(":");
  const done = () => { Cloud.busy = false; render(); };
  if (k === "authgo") { Cloud.err = ""; Cloud.msg = ""; S.tab = "auth"; return render(); }
  if (k === "mode") { Cloud.mode = v; Cloud.err = Cloud.msg = ""; return render(); }
  if (k === "skip") { Cloud.recovery = false; localStorage.setItem("shifts.guest", "1"); return go("now"); }
  if (k === "paywall") { S.payWhy = v || ""; S.tab = "paywall"; return render(); }
  if (!Cloud.sb) { Cloud.err = "Сервер недоступен"; return render(); }
  Cloud.busy = true; Cloud.err = Cloud.msg = ""; render();
  const email = Cloud.f.email.trim(), pass = Cloud.f.pass;
  try {
    if (k === "submit") {
      if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 120) throw new Error("Введите правильную почту");
      if (pass.length < 8 || pass.length > 72) throw new Error("Пароль — от 8 до 72 символов");
      if (Cloud.mode === "signup") {
        const {data, error} = await Cloud.sb.auth.signUp({email, password:pass, options:{emailRedirectTo:location.origin + location.pathname}});
        if (error) throw error;
        if (!data.session) Cloud.msg = "Мы отправили письмо — подтвердите почту и затем войдите.";
        else go("now");
      } else {
        const {error} = await Cloud.sb.auth.signInWithPassword({email, password:pass}); if (error) throw error; go("now");
      }
    } else if (k === "forgot") {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Введите почту, на которую придёт письмо");
      const {error} = await Cloud.sb.auth.resetPasswordForEmail(email, {redirectTo:location.origin + location.pathname}); if (error) throw error; Cloud.msg = "Письмо для смены пароля отправлено";
    } else if (k === "setpass") {
      if (pass.length < 8) throw new Error("Пароль — минимум 8 символов");
      const {error} = await Cloud.sb.auth.updateUser({password:pass}); if (error) throw error; Cloud.recovery = false; Cloud.f.pass = ""; Cloud.msg = "Пароль сохранён"; go("account");
    } else if (k === "logout") {
      if (!confirm("Выйти? Данные сохранены в облаке и вернутся при входе.")) { Cloud.busy = false; return render(); }
      await Cloud.flush(); await Cloud.sb.auth.signOut(); db = defaults(); localStorage.setItem(KEY, JSON.stringify(db)); setLS(0); S.job = "all"; S.sjob = S.rjob = S.setJob = null; Cloud.f.pass = ""; localStorage.removeItem(PXKEY); localStorage.removeItem("shifts.hasAcct"); localStorage.removeItem("shifts.guest"); localStorage.removeItem("shifts.active"); location.reload(); return;
    } else if (k === "pwd") {
      const np = Cloud.f.newpass || "";
      if (np.length < 8 || np.length > 72) throw new Error("Пароль — от 8 до 72 символов");
      const {error} = await Cloud.sb.auth.updateUser({password:np}); if (error) throw error; Cloud.f.newpass = ""; Cloud.msg = "Пароль изменён";
    } else if (k === "ticket") {
      const sj = (Cloud.f.tsub || "").trim(), ms = (Cloud.f.tmsg || "").trim();
      if (!sj || sj.length > 120) throw new Error("Укажите тему (до 120 символов)");
      if (!ms || ms.length > 4000) throw new Error("Напишите сообщение (до 4000 символов)");
      const {error} = await Cloud.sb.from("support_tickets").insert({user_id:Cloud.user.id, email:Cloud.user.email, subject:sj, message:ms}); if (error) throw error;
      Cloud.f.tsub = Cloud.f.tmsg = ""; Cloud.msg = "Спасибо! Ответим на вашу почту.";
    } else if (k === "subscribe") {
      if (!Cloud.user) { Cloud.busy = false; Cloud.msg = "Сначала войдите или создайте аккаунт"; S.tab = "auth"; return render(); }
      const j = await callFn("create-checkout", {returnUrl:location.origin + location.pathname}); goStripe(j.url); return;
    } else if (k === "portal") {
      const j = await callFn("customer-portal", {returnUrl:location.origin + location.pathname}); goStripe(j.url); return;
    } else if (k === "delete") {
      if (!confirm("Удалить аккаунт и все данные в облаке? Это нельзя отменить. Активную подписку сначала отмените через «Управление подпиской».")) { Cloud.busy = false; return render(); }
      await callFn("delete-account"); await Cloud.sb.auth.signOut(); localStorage.removeItem(PXKEY); location.reload(); return;
    }
  } catch (e) { Cloud.err = tr(e.message || String(e)); }
  if (k === "ticket" || k === "pwd") toast(Cloud.err || Cloud.msg);
  done();
};
document.addEventListener("input", e => { const f = e.target.dataset && e.target.dataset.f; if (f) Cloud.f[f] = e.target.value; });

/* ---- экраны ---- */
const msgBox = () => (Cloud.err ? `<div class="alert err">${esc(Cloud.err)}</div>` : "") + (Cloud.msg ? `<div class="alert ok">${esc(Cloud.msg)}</div>` : "");
function vAuth() {
  const C = Cloud, b = C.busy ? "disabled" : "";
  const head = `<div class="head" style="justify-content:flex-start"><button class="circle" data-cact="skip" aria-label="Назад">${IC.l}</button><h1 style="text-align:start;margin:0">${C.recovery ? "Новый пароль" : C.mode === "login" ? "Вход" : "Регистрация"}</h1></div>`;
  if (C.recovery) return `<div class="pg narrow">${head}<div class="card"><label class="f" style="margin:0">Новый пароль<input type="password" autocomplete="new-password" maxlength="72" data-f="pass" value="${esc(C.f.pass)}"></label>${msgBox()}<button class="cta" ${b} data-cact="setpass">Сохранить пароль</button></div></div>`;
  const g = gated();
  const hero = g ? `<div class="gatehead"><div class="gtools">${toolChips()}</div><svg class="glogo" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#17171a"/><circle cx="256" cy="256" r="140" fill="none" stroke="#ff5a00" stroke-width="40"/><path d="M256 168v92l56 36" fill="none" stroke="#fff" stroke-width="34" stroke-linecap="round"/></svg><h1>Учёт смен</h1><p>Записывайте смены в одно касание и проверяйте расчётный листок.</p></div>` : head;
  return `<div class="pg narrow ${g ? "gatepg" : ""}">${hero}
  <div class="seg">${[["login","Вход"],["signup","Регистрация"]].map(([k, l]) => `<button class="${C.mode === k ? "on" : ""}" data-cact="mode:${k}">${l}</button>`).join("")}</div>
  <div class="card">
    <label class="f" style="margin:0">Почта<input type="email" autocomplete="email" maxlength="120" data-f="email" value="${esc(C.f.email)}" placeholder="name@example.com"></label>
    <label class="f">Пароль (от 8 символов)<input type="password" autocomplete="${C.mode === "login" ? "current-password" : "new-password"}" maxlength="72" data-f="pass" value="${esc(C.f.pass)}"></label>
    ${msgBox()}
    <button class="cta" ${b} data-cact="submit">${C.busy ? "Подождите…" : C.mode === "login" ? "Войти" : "Создать аккаунт"}</button>
    ${C.mode === "login" ? `<button class="link" data-cact="forgot">Забыли пароль?</button>` : ""}
  </div>
  <button class="link" data-cact="skip" style="display:block;margin:6px auto">${g ? "Пока без аккаунта" : "Продолжить без аккаунта"}</button>
  <div class="hint">Аккаунт сохраняет данные при смене телефона, синхронизирует устройства и открывает Premium. Без аккаунта данные хранятся только на этом телефоне.</div></div>`;
}
function vPaywall() {
  const why = S.payWhy;
  const act = Cloud.native ? `<div class="hint">Подписка в приложении подключается через App Store / Google Play. Пока оформите её на сайте и войдите тем же аккаунтом.</div>`
    : `<button class="cta" data-cact="subscribe">Оформить Premium — ${esc(CFG.price)}</button>`;
  return `<div class="pg narrow"><div class="head" style="justify-content:flex-start"><button class="circle" data-cact="skip" aria-label="Назад">${IC.l}</button><h1 style="text-align:start;margin:0">Premium</h1></div>
  ${why ? `<div class="sub">«${esc(why)}» доступно в Premium</div>` : ""}
  <div class="dark"><small>Подписка</small><div class="big orb" style="font-size:38px">${esc(CFG.price)}</div><div class="tear"></div><small>Отмена в любой момент в один клик</small></div>
  <div class="card">${BENEFITS.map(x => `<div class="line"><i class="d" style="background:var(--brand)"></i><span class="n">${x}</span></div>`).join("")}
    <div class="line"><i class="d" style="background:var(--line-2)"></i><span class="n sub">Бесплатно: одна работа, календарь и учёт смен, синхронизация</span></div></div>
  ${msgBox()}${act}<div class="hint" style="text-align:center"><a class="or" href="terms.html">Условия</a> · <a class="or" href="privacy.html">Конфиденциальность</a></div></div>`;
}
function vAccount() {
  if (!Cloud.on) return "";
  if (!Cloud.user) return `<div class="card"><b>Аккаунт</b><div class="sub">Войдите, чтобы данные синхронизировались между устройствами и чтобы оформить Premium.</div>${msgBox()}<button class="cta" style="margin-top:12px;padding:14px;font-size:16px" data-cact="authgo">Войти или создать аккаунт</button></div>`;
  const u = Cloud.user, who = u.email || "", prem = isPremium(), s = Cloud.sub;
  return `<div class="card"><div class="between"><b>Аккаунт</b><span class="badgep ${prem ? "on" : ""}">${prem ? "Premium" : "Бесплатный"}</span></div>
    <div class="sub" style="margin-top:4px">${esc(who)}</div>
    ${prem && s ? `<div class="sub">${s.cancel_at_period_end ? "Подписка закончится" : "Следующее списание"}: ${new Date(s.current_period_end).toLocaleDateString("ru-RU")}</div>` : ""}
    ${msgBox()}${Cloud.dirty ? `<div class="sub">Синхронизация…</div>` : ""}
    ${prem && s ? (Cloud.native ? "" : `<button class="cta ghost" style="margin-top:12px;padding:14px;font-size:15px" data-cact="portal">Управление подпиской</button>`) : `<button class="cta" style="margin-top:12px;padding:14px;font-size:16px" data-cact="paywall:">Оформить Premium — ${esc(CFG.price)}</button>`}
    ${Cloud.isAdmin ? `<a class="cta ghost" style="text-align:center;text-decoration:none;margin-top:10px;padding:14px;font-size:15px" href="admin.html">Открыть админку</a>` : ""}
    <button class="cta ghost" style="margin-top:10px;padding:14px;font-size:15px" data-cact="logout">Выйти</button>
    <button class="link" style="color:#c00" data-cact="delete">Удалить аккаунт</button></div>`;
}
function vSecurity() {
  return `<div class="card"><b>Сменить пароль</b><label class="f" style="margin-top:8px">Новый пароль (от 8 символов)<input type="password" autocomplete="new-password" maxlength="72" data-f="newpass" value="${esc(Cloud.f.newpass || "")}"></label>
    <button class="cta ghost" style="margin-top:12px;padding:14px;font-size:15px" ${Cloud.busy ? "disabled" : ""} data-cact="pwd">Сменить пароль</button></div>`;
}
function vSupportForm() {
  return `<div class="card"><b>Написать в поддержку</b><div class="sub">Нашли ошибку или есть вопрос по расчёту? Ответим на почту ${esc(Cloud.user.email || "")}.</div>
    <label class="f">Тема<input maxlength="120" data-f="tsub" value="${esc(Cloud.f.tsub || "")}"></label>
    <label class="f">Сообщение<textarea maxlength="4000" rows="4" data-f="tmsg" style="display:block;width:100%;margin-top:6px;padding:12px 14px;border:1px solid var(--line);border-radius:var(--r-s);font:inherit;font-size:15px;background:var(--inset);color:var(--ink);resize:vertical">${esc(Cloud.f.tmsg || "")}</textarea></label>
    <button class="cta" style="margin-top:14px;padding:14px;font-size:16px" ${Cloud.busy ? "disabled" : ""} data-cact="ticket">Отправить</button></div>`;
}
const lockedCard = name => `<div class="card"><b>🔒 ${name}</b><div class="sub">Доступно в Premium. Сейчас шабат считается по фиксированному времени из настроек.</div><button class="link" data-cact="paywall:${name}">Открыть Premium</button></div>`;
