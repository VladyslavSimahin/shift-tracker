"use strict";
if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.location.href; } catch (e) {} }
const CFG = Object.assign({supabaseUrl:"", supabaseAnonKey:"", price:"₪19 / мес", priceValue:19}, window.APP_CONFIG || {});
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"'`]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;","`":"&#96;"}[c]));
const fd = v => v ? new Date(v).toLocaleDateString("ru-RU", {day:"numeric", month:"short", year:"numeric"}).replace(/\s?г\.$/, "") : "—";
const fdt = v => v ? new Date(v).toLocaleString("ru-RU", {day:"numeric", month:"short", hour:"2-digit", minute:"2-digit"}) : "—";
const ago = v => { if (!v) return "не заходил"; const d = Math.floor((Date.now() - new Date(v)) / 864e5); return d <= 0 ? "сегодня" : d === 1 ? "вчера" : d + " дн. назад"; };
const IC = {
  ov:'<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  us:'<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.5c2 .7 3 2.5 3 5.5"/></svg>',
  su:'<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  lg:'<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/></svg>'};
const A = {sb:null, tab:"overview", me:null, ok:false, q:"", flt:"all", page:0, per:20, ov:null, sg:[], users:{rows:[], total:0}, tickets:[], tkf:"open", audit:[], sel:null, err:"", busy:false, loading:false};
const rpc = async (n, a) => { const {data, error} = await A.sb.rpc(n, a || {}); if (error) throw new Error(error.message); return data; };
let tT;
function toast(m) { let t = $("#toast"); if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); } t.textContent = m; void t.offsetWidth; t.classList.add("show"); clearTimeout(tT); tT = setTimeout(() => t.classList.remove("show"), 2600); }

/* ---------- старт и вход ---------- */
A.start = async () => {
  if (!A.sb) { if (!CFG.supabaseUrl || !CFG.supabaseAnonKey) { A.ok = false; A.cfg = false; return render(); }
    A.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {auth:{persistSession:true, autoRefreshToken:true}}); }
  const {data:{session}} = await A.sb.auth.getSession();
  A.me = session ? session.user : null; A.ok = false;
  if (A.me) { try { A.ok = await rpc("is_admin") === true; } catch { A.ok = false; } }
  if (A.ok) await load(A.tab); else render();
};
async function load(tab) {
  A.tab = tab; A.loading = true; A.err = ""; render();
  try {
    if (tab === "overview") { [A.ov, A.sg] = await Promise.all([rpc("admin_overview"), rpc("admin_signups", {days:30})]); }
    else if (tab === "users") { const r = await rpc("admin_users", {q:A.q, flt:A.flt, lim:A.per, off:A.page * A.per}); A.users = {rows:r || [], total: r && r.length ? Number(r[0].total) : 0}; }
    else if (tab === "support") { A.tickets = await rpc("admin_tickets", {st:A.tkf}) || []; if (!A.ov) A.ov = await rpc("admin_overview"); }
    else if (tab === "audit") { A.audit = await rpc("admin_audit_list", {lim:150}) || []; }
    if (tab !== "overview" && tab !== "support" && !A.ov) A.ov = await rpc("admin_overview");
  } catch (e) { A.err = e.message; }
  A.loading = false; render();
}
const open = id => A.users.rows.find(u => u.id === id);

/* ---------- экраны ---------- */
function navHtml() {
  const n = A.ov ? Number(A.ov.open_tickets) : 0;
  const b = (k, l, ic) => `<button data-t="${k}" class="${A.tab === k ? "on" : ""}">${ic}<span>${l}</span>${k === "support" && n ? `<i class="cnt">${n}</i>` : ""}</button>`;
  return `<nav class="a-nav" aria-label="Админка"><div class="brand"><svg viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#17171a"/><circle cx="256" cy="256" r="140" fill="none" stroke="#ff5a00" stroke-width="40"/><path d="M256 168v92l56 36" fill="none" stroke="#fff" stroke-width="34" stroke-linecap="round"/></svg>Учёт смен</div><div class="tag">АДМИНКА</div>
    ${b("overview", "Обзор", IC.ov)}${b("users", "Люди", IC.us)}${b("support", "Поддержка", IC.su)}${b("audit", "Журнал", IC.lg)}
    <div class="a-who">${esc(A.me.email)}<br><button class="link out" data-a="out">Выйти</button></div></nav>`;
}
function vLogin() {
  const denied = A.me && !A.ok;
  return `<div class="a-login"><div class="card">
    <h1>Админка</h1>
    ${A.cfg === false ? `<div class="alert err">Облако не подключено: заполните supabaseUrl и supabaseAnonKey в config.js.</div>` :
    denied ? `<div class="alert err">Аккаунт ${esc(A.me.email)} не является администратором.</div><button class="cta ghost" data-a="out">Выйти</button>` :
    `<div class="sub">Вход только для владельца сервиса.</div>
    <label class="f">Почта<input id="l-email" type="email" autocomplete="username" maxlength="120"></label>
    <label class="f">Пароль<input id="l-pass" type="password" autocomplete="current-password" maxlength="72"></label>
    ${A.err ? `<div class="alert err">${esc(A.err)}</div>` : ""}
    <button class="cta" data-a="login" ${A.busy ? "disabled" : ""}>${A.busy ? "Входим…" : "Войти"}</button>`}
  </div></div>`;
}
function kpi(l, v, sub, cls) { return `<div class="card kpi ${cls || ""}"><small>${l}</small><b>${v}</b>${sub ? `<em>${sub}</em>` : ""}</div>`; }
function vOverview() {
  const o = A.ov; if (!o) return `<div class="card empty-note">${A.loading ? "Загрузка…" : "Нет данных"}</div>`;
  const mrr = Number(o.paying) * Number(CFG.priceValue || 0);
  const conv = o.users ? Math.round(o.premium / o.users * 1000) / 10 : 0;
  const mx = Math.max(1, ...A.sg.map(r => Number(r.n)));
  const total30 = A.sg.reduce((a, r) => a + Number(r.n), 0);
  return `<div class="kpis">
    ${kpi("Доход в месяц (оценка)", "₪" + mrr.toLocaleString("ru-RU"), `${o.paying} платящих × ${esc(CFG.priceValue)}`, "hot")}
    ${kpi("Premium сейчас", o.premium, `${o.paying} платят · ${o.manual} выдано вручную`)}
    ${kpi("Пользователей", o.users, `конверсия в Premium ${conv}%`)}
    ${kpi("Новых за 7 дней", o.new_7d, `за 30 дней: ${o.new_30d}`)}
    ${kpi("Заходили за 7 дней", o.active_7d, o.users ? Math.round(o.active_7d / o.users * 100) + "% базы" : "")}
    ${kpi("Отменили подписку", o.cancelling, "закончится в конце периода")}
    ${kpi("Проблемы с оплатой", o.past_due, "статус past_due", Number(o.past_due) ? "warn" : "")}
    ${kpi("Открытых обращений", o.open_tickets, "", Number(o.open_tickets) ? "warn" : "")}
  </div>
  <div class="card" style="margin-top:14px"><div class="between"><b>Регистрации за 30 дней</b><span class="sub">всего ${total30}</span></div>
    <div class="sg" role="img" aria-label="График регистраций">${A.sg.map(r => `<div class="${Number(r.n) ? "" : "z"}" style="height:${Math.max(2, Number(r.n) / mx * 100)}%" title="${esc(r.day)}: ${r.n}"></div>`).join("")}</div>
    <div class="sgl"><span>${A.sg[0] ? fd(A.sg[0].day) : ""}</span><span>сегодня</span></div></div>`;
}
function pill(u) {
  if (u.is_premium) return u.source === "manual" ? `<span class="pill m">Выдан до ${fd(u.period_end)}</span>` : u.cancel_at_period_end ? `<span class="pill c">Отмена · до ${fd(u.period_end)}</span>` : `<span class="pill p">Premium · до ${fd(u.period_end)}</span>`;
  if (u.status === "past_due") return `<span class="pill b">Долг по оплате</span>`;
  if (u.status === "canceled") return `<span class="pill">Был Premium</span>`;
  return `<span class="pill">Бесплатный</span>`;
}
function vUsers() {
  const {rows, total} = A.users, pages = Math.max(1, Math.ceil(total / A.per));
  const F = [["all", "Все"], ["premium", "Premium"], ["manual", "Выданные"], ["cancelling", "Отменяют"], ["free", "Бесплатные"]];
  return `<div class="tools"><input type="search" id="q" placeholder="Поиск по почте" value="${esc(A.q)}" autocomplete="off" maxlength="80">
    <div class="fl">${F.map(([k, l]) => `<button data-f="${k}" class="${A.flt === k ? "on" : ""}">${l}</button>`).join("")}</div></div>
  <div class="urows">${rows.length ? rows.map(u => `<button class="urow" data-u="${esc(u.id)}"><span class="em">${esc(u.email)}</span>${pill(u)}
    <span class="meta"><span>с ${fd(u.created_at)}</span><span>${ago(u.last_sign_in_at)}</span><span>${u.jobs} раб. · ${u.shifts} смен</span></span></button>`).join("") : `<div class="card empty-note">${A.loading ? "Загрузка…" : "Никого не найдено"}</div>`}</div>
  <div class="pager"><button data-p="-1" ${A.page <= 0 ? "disabled" : ""}>← Назад</button><span>${total ? `${A.page * A.per + 1}–${Math.min(total, (A.page + 1) * A.per)} из ${total}` : ""}</span><button data-p="1" ${A.page + 1 >= pages ? "disabled" : ""}>Дальше →</button></div>`;
}
function vSupport() {
  const F = [["open", "Открытые"], ["answered", "Отвечено"], ["closed", "Закрытые"], ["all", "Все"]];
  return `<div class="tools"><div class="fl">${F.map(([k, l]) => `<button data-tf="${k}" class="${A.tkf === k ? "on" : ""}">${l}</button>`).join("")}</div></div>
  <div style="display:flex;flex-direction:column;gap:10px">${A.tickets.length ? A.tickets.map(t => `<div class="card tk" data-id="${t.id}">
    <div class="between"><h3>${esc(t.subject)}</h3><span class="pill ${t.status === "open" ? "b" : t.status === "answered" ? "m" : ""}">${{open:"Открыто", answered:"Отвечено", closed:"Закрыто"}[t.status]}</span></div>
    <div class="sub">${esc(t.email || "без почты")} · ${fdt(t.created_at)}</div>
    <div class="msg">${esc(t.message)}</div>
    <textarea placeholder="Заметка для себя (видна только вам)" maxlength="2000">${esc(t.admin_note || "")}</textarea>
    <div class="acts">${t.email ? `<a class="go" href="mailto:${esc(encodeURIComponent(t.email))}?subject=${esc(encodeURIComponent("Re: " + t.subject))}">Ответить письмом</a>` : ""}
      ${t.status !== "answered" ? `<button data-ts="answered">Отметить «отвечено»</button>` : ""}${t.status !== "closed" ? `<button data-ts="closed">Закрыть</button>` : ""}${t.status !== "open" ? `<button data-ts="open">Открыть снова</button>` : ""}<button data-ts="${esc(t.status)}">Сохранить заметку</button></div></div>`).join("") : `<div class="card empty-note">${A.loading ? "Загрузка…" : "Обращений нет"}</div>`}</div>`;
}
function vAudit() {
  const T = {grant:"Выдал Premium", revoke:"Забрал Premium", ticket:"Обращение", delete_user:"Удалил аккаунт"};
  return `<div class="card">${A.audit.length ? A.audit.map(r => `<div class="au"><time>${fdt(r.at)}</time><b>${esc(T[r.action] || r.action)} ${r.target_email ? "— " + esc(r.target_email) : ""}</b><span class="sub">${esc(r.admin_email || "")}${r.details && r.details.days ? ` · ${esc(r.details.days)} дн.` : ""}${r.details && r.details.note ? ` · «${esc(r.details.note)}»` : ""}${r.details && r.details.status ? ` · ${esc(r.details.status)}` : ""}</span></div>`).join("") : `<div class="empty-note">${A.loading ? "Загрузка…" : "Действий пока нет"}</div>`}</div>`;
}
function drawer() {
  const u = A.sel; if (!u) return "";
  return `<div class="modal" data-a="close"><div class="sheet dr" role="dialog" aria-label="Пользователь" data-stop="1">
    <div class="between"><h2 style="word-break:break-all">${esc(u.email)}</h2><button class="circle" data-a="close" aria-label="Закрыть">✕</button></div>
    <div style="margin-top:6px">${pill(u)}</div>
    <div class="kv"><span>Регистрация</span><b>${fd(u.created_at)}</b><span>Последний вход</span><b>${ago(u.last_sign_in_at)}</b><span>Работ / смен</span><b>${u.jobs} / ${u.shifts}</b>
      <span>Premium до</span><b>${u.is_premium ? fd(u.period_end) : "—"}</b><span>Источник</span><b>${u.source ? (u.source === "manual" ? "выдан вручную" : "Stripe") : "—"}</b>${u.note ? `<span>Заметка</span><b>${esc(u.note)}</b>` : ""}</div>
    <label>Заметка к выдаче (необязательно)<input id="g-note" maxlength="120" placeholder="например: бета-тестер"></label>
    <div class="acts"><button class="go" data-g="30">+30 дней Premium</button><button data-g="90">+90 дней</button><button data-g="365">+1 год</button></div>
    <div class="acts"><button data-a="revoke">Забрать выданный Premium</button><a class="link" href="mailto:${esc(encodeURIComponent(u.email))}">Написать письмо</a></div>
    <div class="acts" style="margin-top:22px"><button class="bad" data-a="del">Удалить аккаунт и данные</button></div>
    <div class="hint">Платные подписки Stripe отменяются в Stripe; при удалении аккаунта активная подписка отменяется автоматически.</div></div></div>`;
}
function render() {
  const sh = $("#shell"); if (!sh) return;
  if (!A.ok) { sh.innerHTML = vLogin(); return; }
  const V = {overview:["Обзор", vOverview], users:["Люди", vUsers], support:["Поддержка", vSupport], audit:["Журнал действий", vAudit]}[A.tab];
  sh.innerHTML = `${navHtml()}<main class="a-main"><div class="a-top"><h1>${V[0]}</h1>${A.loading ? `<span class="sub">обновляем…</span>` : `<button class="link" data-a="reload">Обновить</button>`}</div>
    ${A.err ? `<div class="alert err">${esc(A.err)}</div>` : ""}${V[1]()}</main>${drawer()}`;
}

/* ---------- события ---------- */
let qT;
document.addEventListener("input", e => { if (e.target.id === "q") { A.q = e.target.value.trim(); A.page = 0; clearTimeout(qT); qT = setTimeout(async () => { await load("users"); const i = $("#q"); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 350); } });
document.addEventListener("keydown", e => { if (e.key === "Escape" && A.sel) { A.sel = null; render(); } if (e.key === "Enter" && (e.target.id === "l-pass" || e.target.id === "l-email")) $('[data-a="login"]')?.click(); });
document.addEventListener("click", async e => {
  const t = e.target.closest("button,a,[data-a]"); if (!t) return;
  const D = t.dataset;
  if (D.a === "close" && t.classList.contains("modal") && e.target !== t) return;   // клик внутри окна не закрывает его
  try {
    if (D.t) { A.page = 0; return load(D.t); }
    if (D.f) { A.flt = D.f; A.page = 0; return load("users"); }
    if (D.p) { A.page = Math.max(0, A.page + +D.p); return load("users"); }
    if (D.tf) { A.tkf = D.tf; return load("support"); }
    if (D.u) { A.sel = open(D.u); return render(); }
    if (D.a === "close") { A.sel = null; return render(); }
    if (D.a === "reload") return load(A.tab);
    if (D.a === "out") { await A.sb.auth.signOut(); A.me = null; A.ok = false; A.ov = null; return render(); }
    if (D.a === "login") {
      A.busy = true; A.err = ""; render();
      const {error} = await A.sb.auth.signInWithPassword({email:$("#l-email").value.trim(), password:$("#l-pass").value});
      A.busy = false; if (error) { A.err = "Неверная почта или пароль"; return render(); }
      return A.start();
    }
    if (D.g) {
      const note = ($("#g-note").value || "").trim() || null;
      await rpc("admin_grant", {uid:A.sel.id, days:+D.g, note_text:note}); toast("Premium выдан на " + D.g + " дн."); A.sel = null; return load("users");
    }
    if (D.a === "revoke") { if (!confirm("Забрать выданный Premium у " + A.sel.email + "?")) return; await rpc("admin_revoke", {uid:A.sel.id}); toast("Premium отозван"); A.sel = null; return load("users"); }
    if (D.a === "del") {
      if (!confirm("Удалить аккаунт " + A.sel.email + " и ВСЕ его данные? Это нельзя отменить.")) return;
      const {data:{session}} = await A.sb.auth.getSession();
      const r = await fetch(CFG.supabaseUrl + "/functions/v1/delete-account", {method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer " + session.access_token, apikey:CFG.supabaseAnonKey}, body:JSON.stringify({userId:A.sel.id})});
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Не удалось удалить");
      toast("Аккаунт удалён"); A.sel = null; return load("users");
    }
    if (D.ts) {
      const card = t.closest("[data-id]"), note = card.querySelector("textarea").value.trim() || null;
      await rpc("admin_ticket_set", {tid:+card.dataset.id, st:D.ts, note_text:note}); toast("Сохранено"); A.ov = null; return load("support");
    }
  } catch (err) { A.busy = false; A.loading = false; toast(err.message || "Ошибка"); A.err = err.message || ""; render(); }
});
if (window.supabase || !CFG.supabaseUrl) { if (!window.__ADM_TEST) A.start(); }
