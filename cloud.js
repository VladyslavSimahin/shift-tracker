"use strict";
/* Вход (почта/телефон + пароль), облачная синхронизация, подписка Premium. */
const CFG = Object.assign({supabaseUrl:"", supabaseAnonKey:"", price:"₪19 / мес"}, window.APP_CONFIG || {});
const Cloud = {on: !!(CFG.supabaseUrl && CFG.supabaseAnonKey), sb:null, user:null, sub:null, ready:false,
  mode:"login", method:"email", step:"form", f:{email:"", phone:"", pass:""}, msg:"", err:"", busy:false, recovery:false, dirty:false,
  native: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())};
try { Cloud.sub = JSON.parse(localStorage.getItem("shifts.sub")); } catch {}
const getLS = () => +localStorage.getItem("shifts.sync") || 0;
const setLS = t => localStorage.setItem("shifts.sync", String(t));

/* ---- тариф ---- */
function isPremium() {
  if (!Cloud.on) return true;                          // локальный режим (облако не подключено): всё открыто
  const s = Cloud.sub;                                  // кэш статуса хранится локально — работает и офлайн
  return !!s && ["active","trialing"].includes(s.status) && new Date(s.current_period_end) > Date.now() - 2*864e5;
}
const BENEFITS = ["Несколько работ с разными ставками", "Сверка с расчётным листком (תלוש) и письмо в бухгалтерию", "Авто-время шабата и праздников (Hebcal) + проверка и правка", "Статистика: недели, месяцы, год, из чего сложилась зарплата"];

/* ---- вспомогательное ---- */
function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
const tr = m => ({"Invalid login credentials":"Неверная почта/телефон или пароль","User already registered":"Такой пользователь уже есть — войдите","Email not confirmed":"Почта не подтверждена — проверьте письмо",
  "Token has expired or is invalid":"Код неверный или устарел","Password should be at least 6 characters":"Пароль слишком короткий"}[m] || m);
function normPhone(p) { p = p.replace(/[^\d+]/g, ""); if (p.startsWith("+")) return p; if (p.startsWith("00")) return "+" + p.slice(2); if (p.startsWith("0")) return "+972" + p.slice(1); return "+" + p; }
async function callFn(name, body) {
  const {data:{session}} = await Cloud.sb.auth.getSession();
  if (!session) throw new Error("Сначала войдите в аккаунт");
  const r = await fetch(`${CFG.supabaseUrl}/functions/v1/${name}`, {method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer " + session.access_token, apikey:CFG.supabaseAnonKey}, body:JSON.stringify(body || {})});
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Ошибка " + r.status); return j;
}

/* ---- инициализация ---- */
Cloud.init = async () => {
  if (!Cloud.on) return;
  try { await loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"); }
  catch { Cloud.err = "Нет связи с сервером — работаем офлайн"; return; }
  Cloud.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true}});
  Cloud.sb.auth.onAuthStateChange((ev, session) => {
    Cloud.user = session ? session.user : null;
    if (ev === "PASSWORD_RECOVERY") { Cloud.recovery = true; S.tab = "auth"; }
    setTimeout(async () => { if (Cloud.user) await Cloud.afterLogin(); else { Cloud.sub = null; localStorage.removeItem("shifts.sub"); } Cloud.ready = true; render(); }, 0);
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Cloud.user) Cloud.pull(); });
  const q = new URLSearchParams(location.search);
  if (q.get("checkout") === "success") {
    history.replaceState({}, "", location.pathname); Cloud.msg = "Оплата прошла — активируем Premium…";
    for (let i = 0; i < 10; i++) { await new Promise(r => setTimeout(r, 2000)); if (Cloud.user) { await Cloud.fetchSub(); if (isPremium()) { Cloud.msg = "Premium активирован. Спасибо!"; break; } } }
    render();
  } else if (q.get("checkout") === "cancel") history.replaceState({}, "", location.pathname);
};
Cloud.afterLogin = async () => { await Cloud.fetchSub(); await Cloud.pull(); };
Cloud.fetchSub = async () => {
  const {data} = await Cloud.sb.from("subscriptions").select("status,current_period_end,cancel_at_period_end").eq("user_id", Cloud.user.id).maybeSingle();
  Cloud.sub = data || null; localStorage.setItem("shifts.sub", JSON.stringify(Cloud.sub));
};

/* ---- синхронизация (вся база одной записью, побеждает более новая) ---- */
let pushT;
Cloud.queuePush = () => { if (!Cloud.user || Cloud.adopting) return; Cloud.dirty = true; clearTimeout(pushT); pushT = setTimeout(Cloud.flush, 1500); };
Cloud.flush = async () => {
  clearTimeout(pushT); if (!Cloud.user || !Cloud.sb || !Cloud.dirty) return;
  const t = db.updatedAt || Date.now();
  const {error} = await Cloud.sb.from("user_data").upsert({user_id:Cloud.user.id, data:{...db, sab:{}}, updated_at:new Date(t).toISOString()});
  if (!error) { Cloud.dirty = false; setLS(t); Cloud.err = ""; } else Cloud.err = "Не удалось синхронизировать данные";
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
  if (k === "authgo") { Cloud.err = ""; Cloud.msg = ""; Cloud.step = "form"; S.tab = "auth"; return render(); }
  if (k === "mode") { Cloud.mode = v; Cloud.err = Cloud.msg = ""; return render(); }
  if (k === "method") { Cloud.method = v; Cloud.err = Cloud.msg = ""; return render(); }
  if (k === "skip") { Cloud.recovery = false; return go("calendar"); }
  if (k === "paywall") { S.payWhy = v || ""; S.tab = "paywall"; return render(); }
  if (!Cloud.sb) { Cloud.err = "Сервер недоступен"; return render(); }
  Cloud.busy = true; Cloud.err = Cloud.msg = ""; render();
  const email = Cloud.f.email.trim(), phone = normPhone(Cloud.f.phone || ""), pass = Cloud.f.pass;
  try {
    if (k === "submit") {
      if (Cloud.method === "email" ? !/^\S+@\S+\.\S+$/.test(email) : phone.length < 9) throw new Error(Cloud.method === "email" ? "Введите правильную почту" : "Введите номер телефона");
      if (pass.length < 8) throw new Error("Пароль — минимум 8 символов");
      const id = Cloud.method === "email" ? {email} : {phone};
      if (Cloud.mode === "signup") {
        const {data, error} = await Cloud.sb.auth.signUp({...id, password:pass, options:{emailRedirectTo:location.origin + location.pathname}});
        if (error) throw error;
        if (!data.session) { if (Cloud.method === "phone") { Cloud.step = "otp"; Cloud.msg = "Мы отправили SMS с кодом"; } else Cloud.msg = "Мы отправили письмо — подтвердите почту и затем войдите."; }
        else go("calendar");
      } else {
        const {error} = await Cloud.sb.auth.signInWithPassword({...id, password:pass}); if (error) throw error; go("calendar");
      }
    } else if (k === "otp") {
      const {error} = await Cloud.sb.auth.verifyOtp({phone, token:(Cloud.f.code || "").trim(), type:"sms"}); if (error) throw error; Cloud.step = "form"; go("calendar");
    } else if (k === "forgot") {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Введите почту, на которую придёт письмо");
      const {error} = await Cloud.sb.auth.resetPasswordForEmail(email, {redirectTo:location.origin + location.pathname}); if (error) throw error; Cloud.msg = "Письмо для смены пароля отправлено";
    } else if (k === "setpass") {
      if (pass.length < 8) throw new Error("Пароль — минимум 8 символов");
      const {error} = await Cloud.sb.auth.updateUser({password:pass}); if (error) throw error; Cloud.recovery = false; Cloud.f.pass = ""; go("calendar");
    } else if (k === "logout") {
      if (!confirm("Выйти? Данные сохранены в облаке и вернутся при входе.")) { Cloud.busy = false; return render(); }
      await Cloud.flush(); await Cloud.sb.auth.signOut(); db = defaults(); localStorage.setItem(KEY, JSON.stringify(db)); setLS(0); S.job = "all"; S.sjob = S.rjob = S.setJob = null; Cloud.f.pass = ""; go("calendar");
    } else if (k === "subscribe") {
      if (!Cloud.user) { Cloud.busy = false; Cloud.msg = "Сначала войдите или создайте аккаунт"; S.tab = "auth"; return render(); }
      const j = await callFn("create-checkout", {returnUrl:location.origin + location.pathname}); location.href = j.url; return;
    } else if (k === "portal") {
      const j = await callFn("customer-portal", {returnUrl:location.origin + location.pathname}); location.href = j.url; return;
    } else if (k === "delete") {
      if (!confirm("Удалить аккаунт и все данные в облаке? Это нельзя отменить. Активную подписку сначала отмените через «Управление подпиской».")) { Cloud.busy = false; return render(); }
      await callFn("delete-account"); await Cloud.sb.auth.signOut(); Cloud.msg = "Аккаунт удалён"; go("calendar");
    }
  } catch (e) { Cloud.err = tr(e.message || String(e)); }
  done();
};
document.addEventListener("input", e => { const f = e.target.dataset && e.target.dataset.f; if (f) Cloud.f[f] = e.target.value; });

/* ---- экраны ---- */
const msgBox = () => (Cloud.err ? `<div class="alert err">${esc(Cloud.err)}</div>` : "") + (Cloud.msg ? `<div class="alert ok">${esc(Cloud.msg)}</div>` : "");
function vAuth() {
  const C = Cloud, b = C.busy ? "disabled" : "";
  const head = `<div class="head" style="justify-content:flex-start"><button class="circle" data-cact="skip">‹</button><h1 style="text-align:left;margin:0">${C.recovery ? "Новый пароль" : C.mode === "login" ? "Вход" : "Регистрация"}</h1></div>`;
  if (C.recovery) return `${head}<div class="card"><label class="f" style="margin:0">Новый пароль<input type="password" autocomplete="new-password" data-f="pass" value="${esc(C.f.pass)}"></label>${msgBox()}<button class="cta" ${b} data-cact="setpass">Сохранить пароль</button></div>`;
  if (C.step === "otp") return `${head}<div class="card"><div class="sub">Код из SMS для ${esc(normPhone(C.f.phone))}</div><label class="f">Код<input inputmode="numeric" autocomplete="one-time-code" data-f="code" value="${esc(C.f.code || "")}"></label>${msgBox()}<button class="cta" ${b} data-cact="otp">Подтвердить</button></div>`;
  const seg = (items, cur, kind) => `<div class="seg" style="margin-top:12px">${items.map(([k, l]) => `<button class="${cur === k ? "on" : ""}" data-cact="${kind}:${k}">${l}</button>`).join("")}</div>`;
  return `${head}
  ${seg([["login","Вход"],["signup","Регистрация"]], C.mode, "mode")}
  ${seg([["email","Почта"],["phone","Телефон"]], C.method, "method")}
  <div class="card">
    ${C.method === "email" ? `<label class="f" style="margin:0">Почта<input type="email" autocomplete="email" data-f="email" value="${esc(C.f.email)}" placeholder="name@example.com"></label>`
      : `<label class="f" style="margin:0">Телефон<input type="tel" autocomplete="tel" data-f="phone" value="${esc(C.f.phone)}" placeholder="+972 50 123 4567"></label>`}
    <label class="f">Пароль (от 8 символов)<input type="password" autocomplete="${C.mode === "login" ? "current-password" : "new-password"}" data-f="pass" value="${esc(C.f.pass)}"></label>
    ${msgBox()}
    <button class="cta" ${b} data-cact="submit">${C.busy ? "Подождите…" : C.mode === "login" ? "Войти" : "Создать аккаунт"}</button>
    ${C.mode === "login" && C.method === "email" ? `<button class="link" data-cact="forgot">Забыли пароль?</button>` : ""}
  </div>
  <button class="link" data-cact="skip" style="display:block;margin:6px auto">Продолжить без аккаунта</button>
  <div class="hint">Аккаунт нужен, чтобы данные были на всех устройствах и чтобы оформить Premium. Без аккаунта данные хранятся только на этом устройстве.</div>`;
}
function vPaywall() {
  const why = S.payWhy;
  const act = Cloud.native ? `<div class="hint">Подписка в приложении подключается через App Store / Google Play. Пока оформите её на сайте и войдите тем же аккаунтом.</div>`
    : `<button class="cta" data-cact="subscribe">Оформить Premium — ${esc(CFG.price)}</button>`;
  return `<div class="head" style="justify-content:flex-start"><button class="circle" data-cact="skip">‹</button><h1 style="text-align:left;margin:0">Premium</h1></div>
  ${why ? `<div class="sub" style="margin-top:8px">«${esc(why)}» доступно в Premium</div>` : ""}
  <div class="dark"><small>Подписка</small><div class="big orb" style="font-size:36px">${esc(CFG.price)}</div><small>Отмена в любой момент</small></div>
  <div class="card">${BENEFITS.map(x => `<div class="line"><i class="d" style="background:var(--or)"></i><span class="n">${x}</span></div>`).join("")}
    <div class="line"><i class="d" style="background:#bbb"></i><span class="n sub">Бесплатно: одна работа, календарь и учёт смен, синхронизация</span></div></div>
  ${msgBox()}${act}`;
}
function vAccount() {
  if (!Cloud.on) return "";
  if (!Cloud.user) return `<div class="card"><b>Аккаунт</b><div class="sub">Войдите, чтобы данные синхронизировались между устройствами и чтобы оформить Premium.</div>${msgBox()}<button class="cta" style="margin-top:12px;padding:14px;font-size:16px" data-cact="authgo">Войти или создать аккаунт</button></div>`;
  const u = Cloud.user, who = u.email || u.phone || "", prem = isPremium(), s = Cloud.sub;
  return `<div class="card"><div class="between"><b>Аккаунт</b><span class="badgep ${prem ? "on" : ""}">${prem ? "Premium" : "Бесплатный"}</span></div>
    <div class="sub" style="margin-top:4px">${esc(who)}</div>
    ${prem && s ? `<div class="sub">${s.cancel_at_period_end ? "Подписка закончится" : "Следующее списание"}: ${new Date(s.current_period_end).toLocaleDateString("ru-RU")}</div>` : ""}
    ${msgBox()}${Cloud.dirty ? `<div class="sub">Синхронизация…</div>` : ""}
    ${prem && s ? (Cloud.native ? "" : `<button class="cta ghost" style="margin-top:12px;padding:14px;font-size:15px" data-cact="portal">Управление подпиской</button>`) : `<button class="cta" style="margin-top:12px;padding:14px;font-size:16px" data-cact="paywall:">Оформить Premium — ${esc(CFG.price)}</button>`}
    <button class="cta ghost" style="margin-top:10px;padding:14px;font-size:15px" data-cact="logout">Выйти</button>
    <button class="link" style="color:#c00" data-cact="delete">Удалить аккаунт</button></div>`;
}
const lockedCard = name => `<div class="card"><b>🔒 ${name}</b><div class="sub">Доступно в Premium. Сейчас шабат считается по фиксированному времени из настроек.</div><button class="link" data-cact="paywall:${name}">Открыть Premium</button></div>`;
