"use strict";
/* новый посетитель сайта (не установленное приложение, нет данных) сначала видит описание сервиса */
try { const q = new URLSearchParams(location.search), sa = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (q.has("app") || sa) localStorage.setItem("shifts.seen", "1");
  else if (!localStorage.getItem("shifts.seen") && !localStorage.getItem("shifts.v1") && !(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()) && location.protocol.startsWith("http")) location.replace("welcome.html"); } catch (e) {}
if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.location.href; } catch (e) {} }
/* ---------- данные ---------- */
const KEY = "shifts.v1";
const LANG = window.__lang || "ru", RTL = LANG === "he" || LANG === "ar";
const LOC = {ru:"ru", en:"en", uk:"uk", he:"he", ar:"ar-u-nu-latn"}[LANG];
const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
const dtf = o => new Intl.DateTimeFormat(LOC, o);
const range = (n, f) => Array.from({length:n}, (_, i) => f(i));
const MONTHS = range(12, i => cap(dtf({month:"long"}).format(new Date(2026, i, 15))));
const MON_GEN = range(12, i => dtf({day:"numeric", month:"long"}).formatToParts(new Date(2026, i, 15)).find(p => p.type === "month").value);
const MON_SH = range(12, i => cap(dtf({month:"short"}).format(new Date(2026, i, 15)).replace(/\.$/, "")));
const DOW_FULL = range(7, i => cap(dtf({weekday:"long"}).format(new Date(2026, 11, 27 + i))));
const DOW_SH = range(7, i => cap(dtf({weekday: RTL ? "narrow" : "short"}).format(new Date(2026, 11, 27 + i)).replace(/\.$/, "")));
const COEF = {100:1, 125:1.25, 150:1.5, 200:2};

const defTpl = () => {
  const t = {};
  for (let i = 0; i < 5; i++) t[i] = {start:"08:00", end:"17:30", brk:60};
  t[5] = {start:"09:00", end:"17:00", brk:60};
  t[6] = {start:"10:00", end:"19:00", brk:0};
  return t;
};
const COLORS = ["#ff5a00","#1c6ef2","#1f9d55","#a030d0","#d4a000","#d6246e"];
const newJob = (n=1, over={}) => ({id:"j"+Date.now().toString(36)+Math.random().toString(36).slice(2,5), name:"Работа "+n, color:COLORS[(n-1)%COLORS.length],
  rate:45, workplace:"", normH:8, otH:2, email:"", tpl:defTpl(), shifts:{}, payslips:{}, ...over});
const defaults = () => ({v:3, sab:{}, jobs:[newJob(1, {id:"j1", name:"Работа"})],
  settings:{sabIn:"16:15", sabOut:"19:30", city:"281184", sabMode:"hebcal"}});
/* ---------- проверка данных (из файла, облака, localStorage): только известные поля и допустимые значения ---------- */
const RE_T = /^([01]\d|2[0-3]):[0-5]\d$/, RE_D = /^\d{4}-\d{2}-\d{2}$/, RE_M = /^\d{4}-\d{2}$/, RE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const isObj = x => x && typeof x === "object" && !Array.isArray(x);
const num = (x, lo, hi, def) => { x = +x; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def; };
const str = (x, n) => (typeof x === "string" ? x : "").slice(0, n);
const cleanShift = x => {
  if (!isObj(x) || !RE_T.test(x.start) || !RE_T.test(x.end)) return null;
  const o = {start:x.start, end:x.end, brk:Math.round(num(x.brk, 0, 600, 0))};
  if (x.holiday === true) o.holiday = true; if (x.election === true) o.election = true;
  if (x.note) o.note = str(x.note, 200); if (RE_T.test(x.sabIn)) o.sabIn = x.sabIn; if (RE_T.test(x.sabOut)) o.sabOut = x.sabOut;
  return o;
};
function sanitize(r) {
  const out = {v:3, updatedAt:num(r.updatedAt, 0, 4e12, 0), sab:{}, jobs:[], settings:{}};
  const st = isObj(r.settings) ? r.settings : {};
  out.settings = {sabIn:RE_T.test(st.sabIn) ? st.sabIn : "16:15", sabOut:RE_T.test(st.sabOut) ? st.sabOut : "19:30",
    city:/^\d{4,8}$/.test(String(st.city)) ? String(st.city) : "281184", sabMode:st.sabMode === "fixed" ? "fixed" : "hebcal"};
  if (isObj(r.sab)) for (const c in r.sab) if (/^\d{4,8}$/.test(c) && isObj(r.sab[c])) { out.sab[c] = {};
    for (const y in r.sab[c]) if (/^\d{4}$/.test(y) && Array.isArray(r.sab[c][y])) out.sab[c][y] = r.sab[c][y].filter(e => isObj(e) && (e.t === "c" || e.t === "h") && RE_D.test(e.d) && Number.isFinite(+e.m)).slice(0, 400).map(e => ({t:e.t, d:e.d, m:num(e.m, 0, 1439, 0)})); }
  const seen = new Set();
  for (const j of (Array.isArray(r.jobs) ? r.jobs : []).slice(0, 20)) {
    if (!isObj(j)) continue;
    let id = RE_ID.test(j.id) && !seen.has(j.id) ? j.id : "j" + Math.random().toString(36).slice(2, 10); seen.add(id);
    const o = {id, name:str(j.name, 60) || "Работа", color:COLORS.includes(j.color) ? j.color : COLORS[0], rate:num(j.rate, 0, 10000, 45), workplace:str(j.workplace, 100),
      normH:num(j.normH, 0, 24, 8), otH:num(j.otH, 0, 24, 2), email:/^[^\s@<>"']{1,64}@[^\s@<>"']{1,100}$/.test(j.email) ? j.email : "", tpl:{}, shifts:{}, payslips:{}};
    if (isObj(j.tpl)) for (let i = 0; i < 7; i++) { const t = cleanShift(j.tpl[i]); if (t) { delete t.note; o.tpl[i] = {start:t.start, end:t.end, brk:t.brk}; } else o.tpl[i] = null; }
    else o.tpl = defTpl();
    if (isObj(j.shifts)) for (const k of Object.keys(j.shifts).slice(0, 5000)) if (RE_D.test(k)) { const sh = cleanShift(j.shifts[k]); if (sh) o.shifts[k] = sh; }
    if (isObj(j.payslips)) for (const k of Object.keys(j.payslips).slice(0, 120)) if (RE_M.test(k) && isObj(j.payslips[k])) {
      const p = j.payslips[k], q = {};
      for (const f of ["h100","h125","h150","h200","gross"]) q[f] = p[f] === null || p[f] === "" || p[f] === undefined ? null : num(p[f], 0, 1e7, null);
      if (typeof p.img === "string" && p.img.length < 2e6 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.img)) q.img = p.img;
      o.payslips[k] = q; }
    out.jobs.push(o);
  }
  if (!out.jobs.length) out.jobs = defaults().jobs;
  return out;
}
let db = load();
function migrate(d) {
  const x = defaults(), r = {...x, ...d, settings:{...x.settings, ...(d.settings||{})}};
  if (!d.v) {            // v1: перерыв хранился в часах → минуты
    for (const k in (d.shifts||{})) d.shifts[k].brk = Math.round((d.shifts[k].brk||0)*60);
    for (const k in ((d.settings||{}).tpl||{})) if (d.settings.tpl[k]) d.settings.tpl[k].brk = Math.round((d.settings.tpl[k].brk||0)*60);
    d.v = 2;
  }
  if (d.v < 3) {         // v2: одна работа в настройках → список работ
    const st = d.settings || {};
    r.jobs = [newJob(1, {id:"j1", name: st.workplace || "Работа", rate: st.rate ?? 45, workplace: st.workplace || "", normH: st.normH ?? 8, otH: st.otH ?? 2,
      email: st.email || "", tpl: st.tpl || defTpl(), shifts: d.shifts || {}, payslips: d.payslips || {}})];
    for (const k of ["rate","workplace","normH","otH","email","tpl"]) delete r.settings[k];
    delete r.shifts; delete r.payslips;
  }
  r.v = 3;
  return sanitize(r);
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) return migrate(d); } catch(e) {}
  return defaults();
}
const save = silent => { if (!silent) { db.updatedAt = Date.now(); Cloud.queuePush(); } localStorage.setItem(KEY, JSON.stringify(db)); };

/* ---------- утилиты ---------- */
const pad = n => String(n).padStart(2,"0");
const dkey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const pkey = k => { const [y,m,d] = k.split("-").map(Number); return new Date(y, m-1, d); };
const todayKey = () => dkey(new Date());
const tmin = s => { const [h,m] = s.split(":").map(Number); return h*60+m; };
const COMMA = (window.__lang || "ru") === "ru" || window.__lang === "uk";
const fmtH = h => { const s = (Math.round(h*100)/100).toString(); return COMMA ? s.replace(".", ",") : s; };
const nb = "\u00a0";
const fmtM = (v, dec=false) => {
  const r = dec ? Math.round(v*100)/100 : Math.round(v);
  return r.toLocaleString(COMMA ? "ru-RU" : "en-US", dec ? {minimumFractionDigits:2, maximumFractionDigits:2} : {maximumFractionDigits:0}).replace(/\u202f/g, nb);
};
const sh = "₪";
const $ = (s, r=document) => r.querySelector(s);
const IC = {l:'<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>', r:'<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>', plus:'<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', gear:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'};
let toastT;
function toast(msg) { let t = document.getElementById("toast"); if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = window.t ? window.t(String(msg)) : msg; void t.offsetWidth; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600); }
const esc = s => String(s).replace(/[&<>"'`]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;","`":"&#96;"}[c]));

/* ---------- расчёт ---------- */
// Возвращает часы по ставкам и сумму. Правила:
//  - шабат (пт после входа .. сб до выхода) и праздник — 150%
//  - вне шабата: первые 8 ч — 100%, следующие 2 ч — 125%, далее 150%
//  - «выборы» — всё 200%
//  - перерыв вычитается из часов вне шабата (с начала смены)
const CITIES = {"281184":["Иерусалим",40],"293397":["Тель-Авив",18],"294801":["Хайфа",30],"295530":["Беэр-Шева",18],"295277":["Эйлат",18],"293100":["Нетания",18],"293918":["Ашдод",18],"295629":["Ришон-ле-Цион",18],"293788":["Бней-Брак",18],"294640":["Петах-Тиква",18]};
const dayNum = key => { const [y,m,d] = key.split("-").map(Number); return Math.round(Date.UTC(y,m-1,d)/864e5); };
const absToStr = n => { const dn = Math.floor(n/1440), t = n - dn*1440, w = new Date(dn*864e5).getUTCDay(); return `${DOW_SH[w]} ${pad(Math.floor(t/60))}:${pad(t%60)}`; };
function sabIntervals(key) {                 // бесплатно: фиксированное время шабата из настроек ([{s,e,src}] в абсолютных минутах)
  const st = db.settings, dn = dayNum(key), out = [];
  const fri0 = dn - ((new Date(dn*864e5).getUTCDay() + 2) % 7) - 7;   // пятница не позже чем за неделю до
  for (let f = fri0; f <= dn + 8; f += 7) out.push({s:f*1440 + tmin(st.sabIn), e:(f+1)*1440 + tmin(st.sabOut), src:"fixed"});
  return out;
}
function sabFor(key, s, a, b) {               // интервал шабата, относящийся к смене (с учётом правок вручную)
  const base = dayNum(key)*1440, ints = sabIntervals(key);
  let iv = ints.find(i => i.e > base + a && i.s < base + b);
  if (!iv) iv = ints.find(i => i.s >= base + a && i.s < base + 1440 + b);   // шабат начнётся позже смены
  if (!iv) return null;
  const orig = {...iv};
  iv = {...iv};
  if (s.sabIn) iv.s = Math.floor(iv.s/1440)*1440 + tmin(s.sabIn);
  if (s.sabOut) iv.e = Math.floor(iv.e/1440)*1440 + tmin(s.sabOut);
  iv.orig = orig; iv.over = !!(s.sabIn || s.sabOut);
  return iv;
}
function calc(key, s, job) {
  const st = job;
  let a = tmin(s.start), b = tmin(s.end); if (b <= a) b += 1440;
  const base = dayNum(key)*1440, iv = sabFor(key, s, a, b);
  const mins = [];
  for (let t = a; t < b; t++) mins.push(!!iv && base + t >= iv.s && base + t < iv.e);
  let brk = Math.round(+s.brk || 0);
  const paid = [];
  for (const sab of mins) { if (!sab && brk > 0) { brk--; continue; } paid.push(sab); }
  const h = {100:0, 125:0, 150:0, 200:0};
  paid.forEach((sab, i) => {
    let r;
    if (s.election) r = 200;
    else if (sab || s.holiday) r = 150;
    else r = i < st.normH*60 ? 100 : i < (st.normH + st.otH)*60 ? 125 : 150;
    h[r] += 1/60;
  });
  for (const k in h) h[k] = Math.round(h[k]*60)/60;
  const net = paid.length/60;
  const money = {}; let pay = 0;
  for (const k in h) { money[k] = h[k] * st.rate * COEF[k]; pay += money[k]; }
  return {net, h, money, pay, brkMin: Math.round(+s.brk||0), total: (b-a)/60, a, b, sabStart: mins.findIndex(x=>x), mins, iv};
}
/* Хуки: в бесплатной версии — одна работа. Полные версии этих функций приходят с сервера только подписчикам (premium.js). */
function J(id) { return db.jobs[0]; }
function curJobs() { return [db.jobs[0]]; }
function shiftJobId() { return db.jobs[0].id; }
function dotsFor() { return ""; }
const anyShifts = () => db.jobs.some(j => Object.keys(j.shifts).length);
function dayInfo(key, job) {            // что показывать в календаре
  const stored = job.shifts[key], today = todayKey();
  if (stored) return {shift:stored, plan: key > today, stored:true};
  const t = job.tpl[pkey(key).getDay()];
  if (t && key >= today) return {shift:{...t}, plan:true, stored:false};
  return null;
}
function monthAgg(y, m, {withPlan=false}={}, jobs=curJobs()) {
  const out = {pay:0, net:0, shifts:0, hi:0, h:{100:0,125:0,150:0,200:0}, m:{100:0,125:0,150:0,200:0}, planPay:0};
  const n = new Date(y, m+1, 0).getDate();
  for (const job of jobs) for (let d = 1; d <= n; d++) {
    const key = `${y}-${pad(m+1)}-${pad(d)}`, i = dayInfo(key, job);
    if (!i) continue;
    const c = calc(key, i.shift, job);
    if (i.plan) { out.planPay += c.pay; if (!withPlan) continue; }
    out.pay += c.pay; out.net += c.net; out.shifts++;
    out.hi += c.h[125] + c.h[150] + c.h[200];
    for (const k in c.h) { out.h[k] += c.h[k]; out.m[k] += c.money[k]; }
  }
  return out;
}
function rangeAgg(fromKey, toKey, jobs=curJobs()) {      // только фактические смены
  const out = {pay:0, net:0, shifts:0, h:{100:0,125:0,150:0,200:0}, m:{100:0,125:0,150:0,200:0}}, t = todayKey();
  for (const job of jobs) for (const key in job.shifts) {
    if (key < fromKey || key > toKey || key > t) continue;
    const c = calc(key, job.shifts[key], job);
    out.pay += c.pay; out.net += c.net; out.shifts++;
    for (const k in c.h) { out.h[k] += c.h[k]; out.m[k] += c.money[k]; }
  }
  return out;
}

/* ---------- состояние UI ---------- */
const now = new Date();
const S = {tab:"now", y:now.getFullYear(), m:now.getMonth(), date:todayKey(), draft:null,
           period:"month", ry:null, rm:null, job:"all", sjob:null, rjob:null, setJob:null};
{ const p = new Date(now.getFullYear(), now.getMonth()-1, 1); S.ry = p.getFullYear(); S.rm = p.getMonth(); }

function go(tab) {
  S.tab = tab; S.enter = true;
  if (tab === "auth" && S.authMode) { Cloud.mode = S.authMode; S.authMode = null; }
  if (tab === "shift") { openDraft(S.date, shiftJobId()); }
  render();
  window.scrollTo(0,0);
}
function openDraft(key, jid) {
  S.date = key; S.sjob = jid || S.sjob || db.jobs[0].id;
  const job = J(S.sjob), stored = job.shifts[key], t = job.tpl[pkey(key).getDay()];
  S.draft = stored ? {...stored} : t ? {...t} : {start:"09:00", end:"17:30", brk:60};
  S.exists = !!stored;
}

/* ---------- вход/выход со смены (без GPS и фоновых таймеров: просто запоминаем время) ---------- */
const ACTKEY = "shifts.active";
const getActive = () => { try { const a = JSON.parse(localStorage.getItem(ACTKEY)); return a && a.start && db.jobs.some(j => j.id === a.job) ? a : (a && a.start ? {...a, job:db.jobs[0].id} : null); } catch { return null; } };
const hm = ts => { const d = new Date(ts); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
function clockIn() {
  const job = J(S.sjob && db.jobs.some(j => j.id === S.sjob) ? S.sjob : db.jobs[0].id);
  localStorage.setItem(ACTKEY, JSON.stringify({job:job.id, start:Date.now()})); if (navigator.vibrate) navigator.vibrate(12); render(); toast(t("Смена началась в") + " " + hm(Date.now()));
}
function clockOut() {
  const a = getActive(); if (!a) return;
  const end = Date.now(), mins = Math.round((end - a.start) / 60000);
  if (mins < 1) { localStorage.removeItem(ACTKEY); render(); return toast(t("Слишком короткая смена — не сохранена")); }
  const job = J(a.job), key = dkey(new Date(a.start)), tpl = job.tpl[new Date(a.start).getDay()];
  if (job.shifts[key] && !confirm(t("На этот день уже есть смена. Заменить её?"))) return;
  const sh = {start:hm(a.start), end:hm(end), brk: tpl ? Math.min(+tpl.brk || 0, Math.max(0, mins - 30)) : 0};
  job.shifts[key] = sh; save(); localStorage.removeItem(ACTKEY); S.last = {job:job.id, key}; if (navigator.vibrate) navigator.vibrate([10, 40, 10]);
  const c = calc(key, sh, job); render(); toast(t("Смена сохранена") + " · " + fmtH(c.net) + nb + t("ч") + " · " + sh_ + nb + fmtM(c.pay));
}
const sh_ = "₪";
function ringSvg(job, elapsedH) {
  const total = Math.max(12, (+job.normH || 8) + (+job.otH || 2) + 2), R = 112, C = 2 * Math.PI * R;
  const zones = [[0, +job.normH || 8, "var(--c100)"], [+job.normH || 8, (+job.normH || 8) + (+job.otH || 2), "var(--c125)"], [(+job.normH || 8) + (+job.otH || 2), total, "var(--c150)"]];
  const arc = (a, b, col, op) => { const len = Math.max(0, b - a) / total * C; return len <= 0 ? "" : `<circle cx="130" cy="130" r="${R}" fill="none" stroke="${col}" stroke-width="14" stroke-linecap="butt" opacity="${op}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-a / total * C).toFixed(2)}" transform="rotate(-90 130 130)"/>`; };
  let g = zones.map(z => arc(z[0], z[1], z[2], .16)).join("");
  if (elapsedH != null) g += zones.map(z => arc(z[0], Math.min(z[1], elapsedH), z[2], 1).replace(/^$/, "")).filter((x, i) => elapsedH > zones[i][0]).join("");
  return `<svg class="ring" viewBox="0 0 260 260" aria-hidden="true">${g}</svg>`;
}
function vNow() {
  const a = getActive(), job = J(a ? a.job : (S.sjob && db.jobs.some(j => j.id === S.sjob) ? S.sjob : db.jobs[0].id)), nowD = new Date();
  const dow = DOW_FULL[nowD.getDay()] + ", " + nowD.getDate() + " " + MON_GEN[nowD.getMonth()];
  const chips = db.jobs.length > 1 && !a ? `<div class="jchips">${db.jobs.map(j => `<button class="jchip ${j.id === job.id ? "on" : ""}" data-njob="${j.id}"><i style="background:${j.color}"></i>${esc(j.name)}</button>`).join("")}</div>` : "";
  const tpl = job.tpl[nowD.getDay()];
  let center, under;
  if (a) {
    const ms = Date.now() - a.start, el = ms / 3600000, h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60;
    const key = dkey(new Date(a.start)), tmp = {start:hm(a.start), end:hm(Date.now()), brk:0}, c = calc(key, tmp, job);
    const zone = el < job.normH ? 100 : el < job.normH + job.otH ? 125 : 150;
    center = `<button class="clock on" data-act="clockout" aria-label="${t("Выход")}"><span class="ct">${h}:${pad(m)}</span><span class="cl">${t("Выход")}</span></button>`;
    under = `<div class="nstats"><div class="card stat"><b>${hm(a.start)}</b><span>${t("начало смены")}</span></div><div class="card stat"><b class="${zone > 100 ? "or" : ""}">${zone}%</b><span>${t("ставка сейчас")}</span></div><div class="card stat"><b>${sh_}${nb}${fmtM(c.pay)}</b><span>${t("заработано")}</span></div></div>
      <button class="link" style="display:block;margin:10px auto 0" data-act="clockcancel">${t("Отменить, я нажал случайно")}</button>`;
  } else {
    center = `<button class="clock" data-act="clockin" aria-label="${t("Вход")}"><svg viewBox="0 0 24 24"><path d="M10 17l5-5-5-5M15 12H3M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/></svg><span class="cl">${t("Вход")}</span></button>`;
    const last = S.last && J(S.last.job).shifts[S.last.key] ? S.last : null;
    under = last ? (() => { const sh = J(last.job).shifts[last.key], c = calc(last.key, sh, J(last.job)); return `<div class="card lastc"><div class="between"><b>${t("Последняя смена")}</b><span class="sub">${sh.start}–${sh.end}</span></div><div class="lastn">${sh_}${nb}${fmtM(c.pay, true)}<small>${fmtH(c.net)}${nb}${t("ч")}</small></div><button class="link" data-day="${last.key}">${t("Изменить")}</button></div>`; })()
      : `<div class="sub" style="text-align:center">${tpl ? t("По плану сегодня") + " " + tpl.start + "–" + tpl.end : t("Нажмите, когда начнёте смену")}</div>`;
  }
  const el = a ? (Date.now() - a.start) / 3600000 : null;
  return `<div class="pg now">
   <div class="nhead"><div><div class="sub">${esc(dow)}</div><h1>${a ? t("Смена идёт") : t("Привет!")}</h1></div>${toolChips()}</div>
   ${chips}
   <div class="ringwrap ${a ? "live" : ""}">${ringSvg(job, el)}${center}</div>
   <div class="rlegend"><span><i class="k100"></i>100% · ${job.normH}${nb}${t("ч")}</span><span><i class="k125"></i>125% · ${job.otH}${nb}${t("ч")}</span><span><i class="k150"></i>150%</span></div>
   ${under}
   <div class="nlinks"><button class="link" data-act="add">${t("Добавить смену вручную")}</button><button class="link" data-tab="calendar">${t("Открыть календарь")}</button></div>
   <div class="hint" style="text-align:center">${t("Время берётся с часов телефона. Без GPS и фоновой работы — батарею не тратит.")}</div></div>`;
}
function toolChips() {
  const th = localStorage.getItem("shifts.theme") || "auto", ico = th === "dark" ? "☾" : th === "light" ? "☀" : "◐";
  return `<div class="tchips"><button class="tchip" data-act="lang" aria-label="Language">${({ru:"RU", en:"EN", uk:"UA", he:"HE", ar:"AR"})[LANG]}</button><button class="tchip" data-act="theme" aria-label="Theme" title="Theme">${ico}</button></div>`;
}
/* ---------- экраны ---------- */
function jobChips() { return ""; }
function vCalendar() {
  const {y, m} = S, a = monthAgg(y, m), f = monthAgg(y, m, {withPlan:true});
  const cur = (y === now.getFullYear() && m === now.getMonth());
  const title = cur ? `Заработано на ${now.getDate()} ${MON_GEN[m]} • брутто` : `Заработано за ${MONTHS[m].toLowerCase()} • брутто`;
  const pct = f.pay ? Math.min(100, a.pay / f.pay * 100) : 0;
  const first = new Date(y, m, 1).getDay(), n = new Date(y, m+1, 0).getDate(), tk = todayKey();
  let cells = "";
  for (let i = 0; i < first; i++) cells += `<div class="day blank"></div>`;
  for (let d = 1; d <= n; d++) {
    const key = `${y}-${pad(m+1)}-${pad(d)}`, dow = (first + d - 1) % 7;
    const infos = curJobs().map(job => ({job, i:dayInfo(key, job)})).filter(x => x.i);
    let cls = "day", hrs = "—", dots = "", money = 0;
    if (infos.length) {
      const cs = infos.map(x => calc(key, x.i.shift, x.job)), c = {net:0, h:{100:0,125:0,150:0,200:0}};
      cs.forEach(q => { money += q.pay; c.net += q.net; for (const k in q.h) c.h[k] += q.h[k]; });
      hrs = fmtH(c.net) + nb + "ч";
      dots = dotsFor(infos);
      if (infos.every(x => x.i.plan)) cls += " plan";
      else if (c.h[200]) cls += " sat";
      else if (dow === 6 || c.h[150] > 0 && dow !== 5) cls += " sat";
      else if (dow === 5 && c.h[150] > 0) cls += " fri";
    } else cls += " empty";
    if (key === tk) cls += " today";
    cells += `<button class="${cls}" data-day="${key}" aria-label="${d} ${MON_GEN[m]}">${d}${dots}<small>${hrs}</small>${money ? `<em>${sh}${nb}${fmtM(money)}</em>` : ""}</button>`;
  }
  return `<div class="pg cal">
  <div class="c-head"><div class="head"><button class="circle" data-nav="-1" aria-label="Предыдущий месяц">${IC.l}</button><h1>${MONTHS[m]} ${y}</h1><button class="circle" data-nav="1" aria-label="Следующий месяц">${IC.r}</button></div>
  ${jobChips("data-job", S.job, true)}</div>
  <div class="c-sum"><div class="dark"><small>${title}</small>
    <div class="big">${sh}${nb}${fmtM(a.pay)}</div>
    <div class="tear"></div>
    <div class="bar"><i style="width:${pct}%"></i></div>
    ${f.planPay>0.5 ? `<div class="fc"><small>впереди по плану</small><span class="orb">прогноз ${sh}${nb}${fmtM(f.pay)}</span></div>` : ``}
  </div>
  <div class="stats3">
    <div class="card stat"><b>${fmtH(a.net)}</b><span>часов чистыми</span></div>
    <div class="card stat"><b>${a.shifts}</b><span>смен</span></div>
    <div class="card stat"><b class="or">${fmtH(a.hi)}</b><span>часов 125–150%</span></div>
  </div></div>
  <div class="c-grid"><div class="dow">${DOW_SH.map((d,i)=>`<span class="${i>=5?"o":""}">${d}</span>`).join("")}</div>
  <div class="grid">${cells}</div>
  <div class="legend"><span><i></i>100%</span><span><i style="background:var(--fri);box-shadow:none"></i>Пт: 150% с шабата</span><span><i style="background:var(--brand);box-shadow:none"></i>Сб 150%</span><span><i style="border-style:dashed"></i>План</span></div>
  ${anyShifts() ? "" : `<div class="card empty-note" style="margin-top:16px"><b>Пока нет смен</b><div class="sub" style="margin:6px 0 12px">Нажмите на любой день или на «+», чтобы добавить первую смену.</div><button class="link" data-act="demo">Показать на примере</button></div>`}</div>
  <button class="fab" data-act="add" aria-label="Добавить смену">${IC.plus}</button></div>`;
}

function vShift() {
  const k = S.date, d = pkey(k), s = S.draft, job = J(S.sjob), c = calc(k, s, job), st = job;
  const total = c.b - c.a;
  const pc = v => (v/total*100);
  const brkMin = Math.round(+s.brk||0);
  const nonSabMin = c.mins.filter(x=>!x).length;
  // сегменты шкалы: до шабата | перерыв | шабат
  const sabAt = c.mins.findIndex(x=>x);
  let seg = "";
  const norm = c.h[100]+c.h[125]; const sab = c.h[150]+c.h[200];
  const w100 = pc(norm*60), wbr = pc(brkMin), w150 = pc(sab*60);
  if (c.h[100]) seg += `<div class="k100" style="width:${pc(c.h[100]*60)}%">100%</div>`;
  if (c.h[125]) seg += `<div class="k125" style="width:${pc(c.h[125]*60)}%">125%</div>`;
  if (brkMin) seg += `<div class="kbr" style="width:${wbr}%"></div>`;
  if (c.h[150]) seg += `<div class="k150" style="width:${pc(c.h[150]*60)}%">150%</div>`;
  if (c.h[200]) seg += `<div class="k200" style="width:${pc(c.h[200]*60)}%">200%</div>`;
  const entry = (c.iv && sabAt > 0) ? `<span class="or">шабат с ${absToStr(c.iv.s).slice(3)}</span>` : "";
  const line = (cls, name, h, m) => `<div class="line"><i class="d ${cls}"></i><span class="n">${name}</span><span class="h">${h}</span><span class="m">${m}</span></div>`;
  let rows = line("", "Всего на смене", fmtH(c.total)+nb+"ч", "").replace('class="d "','class="d" style="background:var(--inset)"');
  if (brkMin) rows += line("kbr", "Перерыв", "−"+brkMin+nb+"мин", "");
  if (c.h[100]) rows += line("k100", "Ставка 100%", fmtH(c.h[100])+nb+"ч", sh+nb+fmtM(c.money[100],true));
  if (c.h[125]) rows += line("k125", "Сверхурочные 125%", fmtH(c.h[125])+nb+"ч", sh+nb+fmtM(c.money[125],true));
  if (c.h[150]) rows += line("k150", s.holiday ? "Праздник 150%" : "Шабат/сверх. 150%", fmtH(c.h[150])+nb+"ч", sh+nb+fmtM(c.money[150],true));
  if (c.h[200]) rows += line("k200", "Выборы 200%", fmtH(c.h[200])+nb+"ч", sh+nb+fmtM(c.money[200],true));
  return `<div class="pg shift"><div class="s-head">
  <div class="head" style="justify-content:flex-start"><button class="circle" data-act="back" aria-label="Назад">${IC.l}</button>
    <div style="margin-right:auto"><h1 style="margin:0;font-size:24px;text-align:start">${DOW_FULL[d.getDay()]}, ${d.getDate()} ${MON_GEN[d.getMonth()]}</h1><div class="sub">${esc(job.name)}${job.workplace && job.workplace !== job.name ? " · "+esc(job.workplace) : ""}</div></div></div>
  ${jobChips("data-sjob", S.sjob, false)}</div>
  <div class="s-time"><div class="row">
    <label class="timebox"><span>Начало</span><input type="time" id="t-start" value="${s.start}"></label>
    <label class="timebox"><span>Конец</span><input type="time" id="t-end" value="${s.end}"></label>
  </div>
  <div class="card" style="margin-top:12px"><div class="between sub"><span>${s.start}</span>${entry}<span>${s.end}</span></div>
    <div class="tl">${seg || ""}</div>
    ${brkMin ? `<div class="sub">Штриховка — перерыв ${brkMin} мин (вычитается автоматически)</div>` : ""}</div>
  <div class="card" style="padding:6px 16px;margin-top:12px">${rows}
    <div class="line total"><span class="n">Итого за смену</span><span class="m" style="width:auto">${sh}${nb}${fmtM(c.pay,true)}</span></div></div></div>
  <div class="s-side"><div class="sub" style="margin-top:14px">Перерыв (неоплачиваемый)</div>
  <div class="chips" style="margin:8px 0 4px">${[0,15,25,30,45,60].map(v=>`<button class="chip ${+s.brk===v?"on":""}" data-brk="${v}">${v?v+nb+"мин":"Нет"}</button>`).join("")}<button class="chip ${[0,15,25,30,45,60].includes(+s.brk)?"":"on"}" data-brk="custom">${[0,15,25,30,45,60].includes(+s.brk)?"Своё":s.brk+nb+"мин"}</button></div>
  ${sabCard(k, s, c)}
  <div class="chips">
    <button class="chip ${s.holiday?"on":""}" data-chip="holiday">Праздник</button>
    <button class="chip ${s.election?"on":""}" data-chip="election">Выборы 200%</button>
    <button class="chip ${s.note?"on":""}" data-chip="note">${s.note ? esc(s.note.slice(0,18)) : "Заметка"}</button>
  </div>
  <div class="hint">Ставка ${sh}${st.rate}/ч · 100% первые ${st.normH}${nb}ч, 125% следующие ${st.otH}${nb}ч, дальше 150%</div>
  <button class="cta" data-act="save">Сохранить смену</button>
  ${S.exists ? `<button class="cta ghost danger" data-act="del">Удалить смену</button>` : ""}</div></div>`;
}

function sabCard() { return lockedCard("Проверка шабата"); }
function vStats() { S.payWhy = "Статистика"; return vPaywall(); }

function vRecon() { S.payWhy = "Сверка с תלוש"; return vPaywall(); }

function sabTable() { return ""; }
function settingsJobTabs() { return `<div class="card"><b>Работы</b><div class="jchips" style="margin:10px 0 0;padding:0"><button class="jchip" data-cact="paywall:Несколько работ">🔒 + Добавить работу</button></div></div>`; }
function settingsJobDel() { return ""; }
function sabSettings() { return `<div class="card"><b>Шабат и праздники</b>
    <div class="hint">🔒 Авто-время шабата (Hebcal) и проверка — в Premium. Сейчас используется фиксированное время.</div>
    <div class="row"><label class="f">Вход шабата (пт)<input type="time" data-set="sabIn" value="${db.settings.sabIn}"></label><label class="f">Выход шабата (сб)<input type="time" data-set="sabOut" value="${db.settings.sabOut}"></label></div></div>`; }
function vProfile() {
  if (!Cloud.on) return `<div class="pg narrow"><h1>Аккаунт</h1><div class="card"><b>Вход пока недоступен</b><div class="sub" style="margin-top:6px">Облачные аккаунты и подписка ещё не подключены. Данные хранятся на этом устройстве.</div></div>${legalLinks()}</div>`;
  if (!Cloud.user) return vAuth();
  return `<div class="pg narrow"><h1>Профиль</h1>${vAccount()}${vSupportForm()}${vSecurity()}${isPremium() ? "" : `<div class="card"><b>Что даёт Premium</b>${BENEFITS.map(x => `<div class="line"><i class="d" style="background:var(--or)"></i><span class="n">${x}</span></div>`).join("")}</div>`}${legalLinks()}</div>`;
}
function legalLinks() { return `<div class="hint" style="text-align:center"><a class="or" href="privacy.html">Конфиденциальность</a> · <a class="or" href="terms.html">Условия</a> · <a class="or" href="welcome.html">О сервисе</a></div>`; }
function setJob() { if (!S.setJob || !db.jobs.some(j => j.id === S.setJob)) S.setJob = db.jobs[0].id; return J(S.setJob); }
function vSettings() {
  const st = db.settings, j = setJob();
  const tplRow = i => { const t = j.tpl[i]; return `<div class="between" style="gap:6px;margin-top:10px"><label style="width:34px"><input type="checkbox" data-tplon="${i}" ${t?"checked":""}> </label><b style="width:28px">${DOW_SH[i]}</b>
    <input type="time" data-tpl="${i}.start" value="${t?t.start:"08:00"}" ${t?"":"disabled"}><input type="time" data-tpl="${i}.end" value="${t?t.end:"17:00"}" ${t?"":"disabled"}>
    <input type="number" min="0" max="180" step="5" style="width:64px" data-tpl="${i}.brk" value="${t?t.brk:0}" ${t?"":"disabled"} title="перерыв, мин"></div>`; };
  return `<div class="pg"><div class="head" style="justify-content:flex-start"><button class="circle" data-act="back" aria-label="Назад">${IC.l}</button><h1 style="text-align:start;margin:0">Настройки</h1></div>
  <div class="masonry">${vAccount()}
  ${settingsJobTabs(j)}
  <div class="card"><label class="f" style="margin:0">Название<input data-jset="name" value="${esc(j.name)}" placeholder="например: Кафе"></label>
    <div class="row"><label class="f">Ставка, ${sh}/ч<input type="number" step="0.01" inputmode="decimal" data-jset="rate" value="${j.rate}"></label>
    <label class="f">Цвет<select data-jset="color">${COLORS.map((c,i)=>`<option value="${c}" ${j.color===c?"selected":""}>${["Оранжевый","Синий","Зелёный","Фиолетовый","Жёлтый","Малиновый"][i]}</option>`).join("")}</select></label></div>
    <label class="f">Место работы<input data-jset="workplace" value="${esc(j.workplace)}" placeholder="например: VERT Lagoon • горячий цех"></label>
    <div class="row"><label class="f">Норма дня, ч (100%)<input type="number" step="0.1" data-jset="normH" value="${j.normH}"></label><label class="f">Ч по 125%<input type="number" step="0.1" data-jset="otH" value="${j.otH}"></label></div>
    <div class="hint">По закону: 8 ч в день по 100% (8,6 — по соглашению), первые 2 сверхурочных часа 125%, далее 150%.</div>
    <label class="f">Email бухгалтерии<input type="email" data-jset="email" value="${esc(j.email||"")}" placeholder="accounting@..."></label>
    ${settingsJobDel(j)}</div>
  <div class="card"><b>Плановые смены: ${esc(j.name)}</b><div class="sub">Используются для прогноза и пунктирных дней в календаре</div>${[0,1,2,3,4,5,6].map(tplRow).join("")}</div>
  ${sabSettings()}
  ${sabTable()}
  <div class="card"><b>Данные</b>
    <button class="cta ghost" style="margin-top:12px;padding:14px;font-size:15px" data-act="demo">Загрузить пример данных</button>
    <button class="cta ghost" style="margin-top:10px;padding:14px;font-size:15px" data-act="export">Экспорт в файл</button>
    <button class="cta ghost" style="margin-top:10px;padding:14px;font-size:15px" data-act="import">${isPremium() ? "" : "🔒 "}Импорт из файла (JSON, CSV)</button>
    <button class="link" data-act="csvtpl">Скачать шаблон CSV</button>
    <input type="file" id="imp" accept=".json,.csv,application/json,text/csv" hidden>
    <button class="cta ghost danger" style="margin-top:10px;padding:14px;font-size:15px" data-act="wipe">Удалить все данные</button></div>
  ${standalone() ? "" : `<button class="cta ghost" style="margin-top:12px;padding:14px;font-size:15px" data-inst-open="1">Как добавить на главный экран</button>`}
  </div><div class="hint">${Cloud.user ? "Данные синхронизируются с облаком." : "Данные хранятся только на этом устройстве."}</div>${legalLinks()}</div>`;
}

/* ---------- первый запуск ---------- */
function maybeOnboard() {
  if (document.querySelector(".modal") || S.tab !== "calendar" || localStorage.getItem("shifts.onb") || anyShifts()) return;
  const m = document.createElement("div"); m.className = "modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true");
  m.innerHTML = `<div class="sheet"><h2>Добро пожаловать</h2><div class="sub">Два вопроса, чтобы считать точно. Всё можно поменять в настройках.</div>
    <label class="f">Как назвать работу<input id="ob-name" maxlength="60" placeholder="например: Кафе" autocomplete="off"></label>
    <label class="f">Ставка в час, ${sh}<input id="ob-rate" type="number" step="0.01" inputmode="decimal" placeholder="45"></label>
    <button class="cta" data-ob="ok">Начать</button><button class="link" style="display:block;margin:6px auto 0" data-ob="skip">Пропустить</button></div>`;
  document.body.appendChild(m); window.I18N_apply && I18N_apply(m); setTimeout(() => { const i = document.getElementById("ob-name"); i && i.focus(); }, 60);
}
document.addEventListener("click", e => { const t = e.target.closest("[data-ob]"); if (!t) return;
  if (t.dataset.ob === "ok") { const j = db.jobs[0], n = document.getElementById("ob-name").value.trim(), r = +document.getElementById("ob-rate").value; if (n) j.name = n.slice(0, 60); if (r > 0 && r < 10000) j.rate = r; save(); }
  localStorage.setItem("shifts.onb", "1"); document.querySelector(".modal").remove(); render(); });

function langSheet() {
  const m = document.createElement("div"); m.className = "modal"; m.setAttribute("role", "dialog"); m.dataset.close = "1";
  const L = [["ru","Русский"],["en","English"],["uk","Українська"],["he","עברית"],["ar","العربية"]];
  m.innerHTML = `<div class="sheet"><h2>Language · Язык</h2><div class="langs">${L.map(([c, n]) => `<button class="lang ${c === LANG ? "on" : ""}" data-setlang="${c}" lang="${c}"><b>${n}</b><span>${c.toUpperCase()}</span></button>`).join("")}</div></div>`;
  document.body.appendChild(m);
}
function cycleTheme() {
  const cur = localStorage.getItem("shifts.theme") || "auto", nx = cur === "auto" ? "light" : cur === "light" ? "dark" : "auto";
  if (nx === "auto") { localStorage.removeItem("shifts.theme"); document.documentElement.removeAttribute("data-theme"); } else { localStorage.setItem("shifts.theme", nx); document.documentElement.setAttribute("data-theme", nx); }
  const dark = nx === "dark" || (nx === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute("content", dark ? "#0e0e10" : "#eeede9"));
  toast({auto:t("Тема: как в системе"), light:t("Тема: светлая"), dark:t("Тема: тёмная")}[nx]); render();
}
document.addEventListener("click", e => { const m = e.target.closest(".modal[data-close]"); if (m && e.target === m) m.remove(); });
/* ---------- рендер и события ---------- */
function syncSab() {}
function render() {
  const gate = typeof gated === "function" && gated();
  if (gate && S.tab !== "auth") S.tab = "auth";
  document.body.classList.toggle("gate", !!gate);
  syncSab();
  const v = {now:vNow, account:vProfile, calendar:vCalendar, shift:vShift, recon:vRecon, stats:vStats, settings:vSettings, auth:vAuth, paywall:vPaywall}[S.tab]();
  $("#screen").innerHTML = v;
  if (S.enter) { const sc = $("#screen"); sc.classList.add("enter"); S.enter = false; setTimeout(() => sc.classList.remove("enter"), 900); }
  const tabOn = S.tab === "auth" ? "account" : S.tab === "shift" ? "calendar" : ["settings","paywall"].includes(S.tab) ? "" : S.tab;
  const ab = document.getElementById("tab-account"), lg = !!Cloud.user, pr = lg && isPremium();
  ab.classList.toggle("logged", lg); ab.classList.toggle("prem", pr);
  { const al = document.getElementById("tab-account-l"); const k = pr ? "Premium" : lg ? "Профиль" : "Вход"; al.dataset.k = k; al.textContent = k; }
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tabOn));
  maybeOnboard();
  if (window.I18N_apply) { I18N_apply(document.body); }
}

document.addEventListener("click", e => {
  const t = e.target.closest("button,a"); if (!t) return;
  const D = t.dataset;
  if (D.njob) { S.sjob = D.njob; return render(); }
  if (D.setlang) { try { localStorage.setItem("shifts.lang", D.setlang); } catch (e) {} return location.reload(); }
  if (D.instOpen) { localStorage.removeItem("shifts.inst"); return showInstall(true); }
  if (D.cact) return Cloud.act(D.cact);
  if (D.tab) return go(D.tab);
  if (D.nav) { S.m += +D.nav; if (S.m < 0) { S.m = 11; S.y--; } if (S.m > 11) { S.m = 0; S.y++; } return render(); }
  if (D.day) { S.date = D.day; return go("shift"); }
  if (D.brk != null) {
    if (D.brk === "custom") { const v = prompt("Перерыв, минут", S.draft.brk || 30); if (v === null) return; S.draft.brk = Math.max(0, Math.round(+v) || 0); }
    else S.draft.brk = +D.brk;
    return render();
  }
  if (D.chip) {
    const s = S.draft;
    if (D.chip === "note") { const n = prompt("Заметка", s.note || ""); if (n === null) return; s.note = n.trim(); }
    else { s[D.chip] = !s[D.chip]; if (D.chip === "election" && s.election) s.holiday = false; if (D.chip === "holiday" && s.holiday) s.election = false; }
    return render();
  }
  const act = D.act; if (!act) return;
  if (act !== "settings" || t.tagName === "A") e.preventDefault?.();
  ({
    add: () => { S.date = (S.y === now.getFullYear() && S.m === now.getMonth()) ? todayKey() : `${S.y}-${pad(S.m+1)}-01`; go("shift"); },
    back: () => go("calendar"),
    clockin: clockIn, clockout: clockOut,
    clockcancel: () => { if (confirm(t("Отменить текущую смену? Время не сохранится."))) { localStorage.removeItem(ACTKEY); render(); } },
    lang: langSheet, theme: cycleTheme,
    settings: () => { S.tab = "settings"; render(); window.scrollTo(0,0); },
    save: () => {
      const s = {...S.draft}; if (!s.note) delete s.note; if (!s.sabIn) delete s.sabIn; if (!s.sabOut) delete s.sabOut; if (!s.holiday) delete s.holiday; if (!s.election) delete s.election;
      J(S.sjob).shifts[S.date] = s; save(); toast("Смена сохранена");
      const d = pkey(S.date); S.y = d.getFullYear(); S.m = d.getMonth(); go("calendar");
    },
    del: () => { if (confirm("Удалить смену?")) { delete J(S.sjob).shifts[S.date]; save(); go("calendar"); } },
    demo: () => { loadDemo(); toast("Пример данных загружен"); go("calendar"); },
    wipe: () => { if (confirm("Удалить ВСЕ данные?")) { db = defaults(); save(); go("calendar"); } },
    export: () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 1)], {type:"application/json"})); a.download = `shifts-${todayKey()}.json`; a.click(); },
    import: () => importPick(),
    csvtpl: () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeffдата;начало;конец;перерыв_мин;работа;заметка\n2026-12-14;08:00;17:30;60;Кафе;\n15.12.2026;18:00;22:00;0;Подработка;вечер\n"], {type:"text/csv"})); a.download = "shifts-template.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); },
  })[act]?.();
});

document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "t-start") { S.draft.start = t.value || S.draft.start; return render(); }
  if (t.id === "t-end") { S.draft.end = t.value || S.draft.end; return render(); }
  if (t.dataset.set) { const k = t.dataset.set; db.settings[k] = t.value; save(); if (k === "city" || k === "sabMode") { S.sabErr = false; syncSab(); } return render(); }
  if (t.dataset.jset) { const k = t.dataset.jset, j = setJob(); j[k] = ["rate","normH","otH"].includes(k) ? (+t.value || 0) : t.value; save(); return render(); }
  if (t.dataset.tplon != null) { const i = t.dataset.tplon; setJob().tpl[i] = t.checked ? {start:"08:00", end:"17:00", brk:60} : null; save(); return render(); }
  if (t.dataset.tpl) { const [i, f] = t.dataset.tpl.split("."); setJob().tpl[i][f] = f === "brk" ? (+t.value||0) : t.value; return save(); }
});

function importPick() { S.payWhy = "Импорт данных"; S.tab = "paywall"; render(); }
function importText() { importPick(); }
function loadDemo() {
  const t0 = new Date(); t0.setHours(0,0,0,0);
  for (const j of db.jobs.slice(0, 1)) for (let i = 0; i < 180; i++) {
    const d = new Date(t0); d.setDate(t0.getDate() - i);
    const tpl = j.tpl[d.getDay()]; if (!tpl || j.shifts[dkey(d)]) continue;
    if ((d.getDate() * 7 + d.getMonth()) % 9 === 0) continue;        // выходные «дыры»
    j.shifts[dkey(d)] = {...tpl};
  }
  save();
}

document.querySelectorAll("#tabs button").forEach(b => b.addEventListener("click", () => go(b.dataset.tab)));
render();
Cloud.init();
setInterval(() => { if (!document.hidden && S.tab === "now" && getActive() && !document.querySelector(".modal")) render(); }, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.tab === "now" && getActive()) render(); });
/* ---------- установка на главный экран ---------- */
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true || (window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall = e; showInstall(); });
window.addEventListener("appinstalled", () => { deferredInstall = null; hideInstall(); localStorage.setItem("shifts.inst", "done"); });
function hideInstall() { const b = document.getElementById("install"); if (b) b.remove(); }
function showInstall(force) {
  if (standalone() || document.getElementById("install")) return;
  const dis = +localStorage.getItem("shifts.inst") || 0; if (!force && (dis === "done" || (dis && Date.now() - dis < 14*864e5))) return;
  if (localStorage.getItem("shifts.inst") === "done") return;
  const ios = isIOS(), b = document.createElement("div"); b.id = "install";
  b.innerHTML = `<div class="ibody"><b>Установить приложение</b><div>${ios ? "Нажмите <span class='ish'>⬆︎</span> «Поделиться» внизу Safari, затем «На экран Домой»." : deferredInstall ? "Добавьте «Учёт смен» на главный экран — работает как обычное приложение и без интернета." : "В меню браузера ⋮ выберите «Установить приложение» или «Добавить на главный экран»."}</div></div>${deferredInstall ? `<button class="ibtn" data-inst="go">Установить</button>` : ""}<button class="ix" data-inst="x" aria-label="Закрыть">×</button>`;
  document.body.appendChild(b); window.I18N_apply && I18N_apply(b);
}
document.addEventListener("click", e => { const t = e.target.closest("[data-inst]"); if (!t) return;
  if (t.dataset.inst === "x") { localStorage.setItem("shifts.inst", String(Date.now())); hideInstall(); }
  else if (deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.finally(() => { deferredInstall = null; hideInstall(); }); } });
if (isIOS()) setTimeout(() => showInstall(), 2500);
else setTimeout(() => { if (!deferredInstall && /android/i.test(navigator.userAgent)) showInstall(); }, 4000);
if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !Cloud.native) navigator.serviceWorker.register("sw.js", {updateViaCache:"none"}).then(r => { r.update(); let reloaded = false; navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloaded || !localStorage.getItem("shifts.swseen")) { localStorage.setItem("shifts.swseen","1"); return; } reloaded = true; location.reload(); }); }).catch(()=>{});
