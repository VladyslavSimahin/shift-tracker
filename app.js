"use strict";
if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.location.href; } catch (e) {} }
/* ---------- данные ---------- */
const KEY = "shifts.v1";
const MONTHS = ["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
const MON_GEN = ["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"];
const MON_SH = ["Янв","Фев","Мар","Апр","Май","Июн","Июл","Авг","Сен","Окт","Ноя","Дек"];
const DOW_FULL = ["Воскресенье","Понедельник","Вторник","Среда","Четверг","Пятница","Суббота"];
const MON_DAT = ["январю","февралю","марту","апрелю","маю","июню","июлю","августу","сентябрю","октябрю","ноябрю","декабрю"];
const DOW_SH = ["Вс","Пн","Вт","Ср","Чт","Пт","Сб"];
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
const fmtH = h => (Math.round(h*100)/100).toString().replace(".", ",");
const nb = "\u00a0";
const fmtM = (v, dec=false) => {
  const r = dec ? Math.round(v*100)/100 : Math.round(v);
  return r.toLocaleString("ru-RU", dec ? {minimumFractionDigits:2, maximumFractionDigits:2} : {maximumFractionDigits:0}).replace(/\u202f/g, nb);
};
const sh = "₪";
const $ = (s, r=document) => r.querySelector(s);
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
const inflight = {};
async function ensureSab(year) {          // кэш времён шабата/праздников с Hebcal
  const c = db.settings.city; db.sab[c] = db.sab[c] || {};
  if (db.sab[c][year] || inflight[c+year]) return;
  inflight[c+year] = 1;
  try {
    const r = await fetch(`https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&min=off&mod=off&nx=off&year=${year}&month=x&ss=off&mf=off&c=on&geo=geoname&geonameid=${c}&M=on&s=off`);
    const j = await r.json();
    db.sab[c][year] = j.items.filter(i => i.category === "candles" || i.category === "havdalah")
      .map(i => ({t:i.category[0], d:i.date.slice(0,10), m:tmin(i.date.slice(11,16)), n:i.hebrew||""}));
    save(true); if (["calendar","shift","settings"].includes(S.tab)) render();
  } catch (e) { S.sabErr = true; }
  delete inflight[c+year];
}
function sabIntervals(key) {                 // [{s,e,src}] в абсолютных минутах
  const st = db.settings, dn = dayNum(key), y = +key.slice(0,4), out = [];
  const ev = [];
  if (st.sabMode === "hebcal" && isPremium()) for (const yy of [y-1, y, y+1]) for (const e of (db.sab[st.city]||{})[yy] || []) ev.push({t:e.t, a:dayNum(e.d)*1440 + e.m});
  ev.sort((p,q) => p.a - q.a);
  let open = null;
  for (const e of ev) { if (e.t === "c") { if (open === null) open = e.a; } else if (open !== null) { out.push({s:open, e:e.a, src:"hebcal"}); open = null; } }
  const hasHeb = (db.sab[st.city]||{})[y] && st.sabMode === "hebcal" && isPremium();
  if (!hasHeb) {                              // запасной вариант: фиксированное время
    out.length = 0;
    const fri0 = dn - ((new Date(dn*864e5).getUTCDay() + 2) % 7) - 7;   // пятница не позже чем за неделю до
    for (let f = fri0; f <= dn + 8; f += 7) out.push({s:f*1440 + tmin(st.sabIn), e:(f+1)*1440 + tmin(st.sabOut), src:"fixed"});
  }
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
const J = id => db.jobs.find(j => j.id === id) || db.jobs[0];
const curJobs = () => S.job === "all" ? db.jobs : [J(S.job)];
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
const S = {tab:"calendar", y:now.getFullYear(), m:now.getMonth(), date:todayKey(), draft:null,
           period:"month", ry:null, rm:null, job:"all", sjob:null, rjob:null, setJob:null};
{ const p = new Date(now.getFullYear(), now.getMonth()-1, 1); S.ry = p.getFullYear(); S.rm = p.getMonth(); }

function go(tab) {
  S.tab = tab;
  if (tab === "shift") { const jid = S.sjob && db.jobs.some(j=>j.id===S.sjob) && S.job === "all" ? S.sjob : (S.job !== "all" ? S.job : (db.jobs.find(j => j.shifts[S.date]) || db.jobs[0]).id); openDraft(S.date, jid); }
  render();
  window.scrollTo(0,0);
}
function openDraft(key, jid) {
  S.date = key; S.sjob = jid || S.sjob || db.jobs[0].id;
  const job = J(S.sjob), stored = job.shifts[key], t = job.tpl[pkey(key).getDay()];
  S.draft = stored ? {...stored} : t ? {...t} : {start:"09:00", end:"17:30", brk:60};
  S.exists = !!stored;
}

/* ---------- экраны ---------- */
function jobChips(attr, cur, withAll) {
  if (db.jobs.length < 2) return "";
  const one = (id, name, color) => `<button class="jchip ${cur===id?"on":""}" ${attr}="${id}">${color?`<i style="background:${color}"></i>`:""}${esc(name)}</button>`;
  return `<div class="jchips">${withAll ? one("all","Все работы") : ""}${db.jobs.map(j => one(j.id, j.name, j.color)).join("")}</div>`;
}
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
    let cls = "day", hrs = "—", dots = "";
    if (infos.length) {
      const cs = infos.map(x => calc(key, x.i.shift, x.job)), c = {net:0, h:{100:0,125:0,150:0,200:0}};
      cs.forEach(q => { c.net += q.net; for (const k in q.h) c.h[k] += q.h[k]; });
      hrs = fmtH(c.net) + nb + "ч";
      if (S.job === "all" && db.jobs.length > 1) dots = `<span class="dots">${infos.map(x => `<i style="background:${x.job.color}"></i>`).join("")}</span>`;
      if (infos.every(x => x.i.plan)) cls += " plan";
      else if (c.h[200]) cls += " sat";
      else if (dow === 6 || c.h[150] > 0 && dow !== 5) cls += " sat";
      else if (dow === 5 && c.h[150] > 0) cls += " fri";
    } else cls += " empty";
    if (key === tk) cls += " today";
    cells += `<button class="${cls}" data-day="${key}">${d}${dots}<small>${hrs}</small></button>`;
  }
  return `
  <div class="head"><button class="circle" data-nav="-1">‹</button><h1>${MONTHS[m]} ${y}</h1><button class="circle" data-nav="1">›</button></div>
  ${jobChips("data-job", S.job, true)}
  <div class="dark"><small>${title}</small>
    <div class="big">${sh}${nb}${fmtM(a.pay)}</div>
    <div class="bar"><i style="width:${pct}%"></i></div>
    ${f.planPay>0.5 ? `<div style="text-align:right;margin-top:8px;font-size:14px" class="orb">прогноз ${sh}${nb}${fmtM(f.pay)}</div>` : ``}
  </div>
  <div class="row" style="margin-top:12px">
    <div class="card stat" style="margin:0"><b>${fmtH(a.net)}</b><span>часов чистыми</span></div>
    <div class="card stat" style="margin:0"><b>${a.shifts}</b><span>смен</span></div>
    <div class="card stat" style="margin:0"><b class="or">${fmtH(a.hi)}</b><span>часов 125–150%</span></div>
  </div>
  <div class="dow">${DOW_SH.map((d,i)=>`<span class="${i>=5?"o":""}">${d}</span>`).join("")}</div>
  <div class="grid">${cells}</div>
  <div class="legend"><span><i></i>100%</span><span><i style="background:var(--peach);border-color:var(--peach)"></i>Пт: 150% с шабата</span><span><i style="background:var(--or);border-color:var(--or)"></i>Сб 150%</span><span><i style="border-style:dashed"></i>План</span></div>
  ${anyShifts() ? "" : `<div class="hint">Пока нет записей. Нажмите на день или «+», чтобы добавить смену — или загрузите пример в <a href="#" data-act="settings" class="or">настройках</a>.</div>`}
  <button class="fab" data-act="add">+</button>`;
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
  let rows = line("", "Всего на смене", fmtH(c.total)+nb+"ч", "").replace('class="d "','class="d" style="background:#eee"');
  if (brkMin) rows += line("kbr", "Перерыв", "−"+brkMin+nb+"мин", "");
  if (c.h[100]) rows += line("k100", "Ставка 100%", fmtH(c.h[100])+nb+"ч", sh+nb+fmtM(c.money[100],true));
  if (c.h[125]) rows += line("k125", "Сверхурочные 125%", fmtH(c.h[125])+nb+"ч", sh+nb+fmtM(c.money[125],true));
  if (c.h[150]) rows += line("k150", s.holiday ? "Праздник 150%" : "Шабат/сверх. 150%", fmtH(c.h[150])+nb+"ч", sh+nb+fmtM(c.money[150],true));
  if (c.h[200]) rows += line("k200", "Выборы 200%", fmtH(c.h[200])+nb+"ч", sh+nb+fmtM(c.money[200],true));
  return `
  <div class="head" style="justify-content:flex-start"><button class="circle" data-act="back">‹</button>
    <div><h1 style="margin:0;font-size:24px">${DOW_FULL[d.getDay()]}, ${d.getDate()} ${MON_GEN[d.getMonth()]}</h1><div class="sub">${esc(job.name)}${job.workplace && job.workplace !== job.name ? " · "+esc(job.workplace) : ""}</div></div></div>
  ${jobChips("data-sjob", S.sjob, false)}
  <div class="row" style="margin-top:14px">
    <label class="timebox"><span>Начало</span><input type="time" id="t-start" value="${s.start}"></label>
    <label class="timebox"><span>Конец</span><input type="time" id="t-end" value="${s.end}"></label>
  </div>
  <div class="card"><div class="between sub"><span>${s.start}</span>${entry}<span>${s.end}</span></div>
    <div class="tl">${seg || ""}</div>
    ${brkMin ? `<div class="sub">Штриховка — перерыв ${brkMin} мин (вычитается автоматически)</div>` : ""}</div>
  <div class="card" style="padding:6px 16px">${rows}
    <div class="line total"><span class="n">Итого за смену</span><span class="m" style="width:auto">${sh}${nb}${fmtM(c.pay,true)}</span></div></div>
  <div class="sub" style="margin-top:14px">Перерыв (неоплачиваемый)</div>
  <div class="chips" style="margin:8px 0 4px">${[0,15,25,30,45,60].map(v=>`<button class="chip ${+s.brk===v?"on":""}" data-brk="${v}">${v?v+nb+"мин":"Нет"}</button>`).join("")}<button class="chip ${[0,15,25,30,45,60].includes(+s.brk)?"":"on"}" data-brk="custom">${[0,15,25,30,45,60].includes(+s.brk)?"Своё":s.brk+nb+"мин"}</button></div>
  ${sabCard(k, s, c)}
  <div class="chips">
    <button class="chip ${s.holiday?"on":""}" data-chip="holiday">Праздник</button>
    <button class="chip ${s.election?"on":""}" data-chip="election">Выборы 200%</button>
    <button class="chip ${s.note?"on":""}" data-chip="note">${s.note ? esc(s.note.slice(0,18)) : "Заметка"}</button>
  </div>
  <div class="hint">Ставка ${sh}${st.rate}/ч · 100% первые ${st.normH}${nb}ч, 125% следующие ${st.otH}${nb}ч, дальше 150%</div>
  <button class="cta" data-act="save">Сохранить смену</button>
  ${S.exists ? `<button class="cta ghost" data-act="del">Удалить смену</button>` : ""}`;
}

function sabCard(k, s, c) {
  if (!isPremium()) return lockedCard("Проверка шабата");
  const iv = c.iv, st = db.settings;
  if (!iv) return `<div class="card sub">В этот день нет шабата/праздника — вся смена по обычным ставкам.</div>`;
  const src = iv.src === "hebcal" ? `Hebcal · ${CITIES[st.city]?.[0]||"город"}, зажигание свечей` : "фиксированное время из настроек";
  const o = iv.orig, startsInShift = iv.s < dayNum(k)*1440 + c.b, endsAfter = iv.e > dayNum(k)*1440 + c.a;
  let verdict = "";
  const base = dayNum(k)*1440;
  if (iv.s >= base + c.b) verdict = `<b class="or">Смена закончится до шабата</b> — по ${absToStr(iv.s).slice(3)} вы не работаете.`;
  else if (iv.s <= base + c.a) verdict = `<b class="or">Вся смена в шабате — 150%.</b>`;
  else verdict = `<b class="or">150% с ${absToStr(iv.s).slice(3)}</b> — это ${fmtH(Math.round((base+c.b-iv.s)/6)/10)}${nb}ч из смены.`;
  return `<div class="card"><div class="between"><b>Проверка шабата</b><small class="sub">${src}</small></div>
    <div style="margin-top:8px">Шабат начинается: <b>${absToStr(iv.s)}</b> · заканчивается: <b>${absToStr(iv.e)}</b></div>
    <div style="margin-top:6px">${verdict}</div>
    <div class="row" style="margin-top:8px"><label class="f">Начало шабата<input type="time" id="sab-in" value="${absToStr(iv.s).slice(3)}"></label><label class="f">Конец шабата<input type="time" id="sab-out" value="${absToStr(iv.e).slice(3)}"></label></div>
    ${iv.over ? `<button class="link" data-act="sabreset">Вернуть авто (${absToStr(o.s).slice(3)} → ${absToStr(o.e).slice(3)})</button>` : `<div class="hint" style="margin-top:6px">Если в вашей фирме шабат считают с другого времени — поправьте здесь, действует только на эту смену.</div>`}
    ${S.sabErr ? `<div class="hint">Нет связи с Hebcal — использовано запасное время.</div>` : ""}</div>`;
}
function periodRange() {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth();
  if (S.period === "week") { const a = new Date(t); a.setDate(t.getDate() - t.getDay()); const b = new Date(a); b.setDate(a.getDate()+6); return [dkey(a), dkey(b)]; }
  if (S.period === "year") return [`${y}-01-01`, `${y}-12-31`];
  return [`${y}-${pad(m+1)}-01`, `${y}-${pad(m+1)}-31`];
}
function vStats() {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth();
  let bars = [], delta = "";
  if (S.period === "month") {
    for (let i = 5; i >= 0; i--) { const dt = new Date(y, m-i, 1); bars.push([MON_SH[dt.getMonth()], rangeAgg(dkey(dt), dkey(new Date(dt.getFullYear(), dt.getMonth()+1, 0))).pay]); }
    const p = bars[4][1], c = bars[5][1];
    if (p > 0) { const v = Math.round((c/p-1)*100); delta = `<span style="color:${v>=0?"#1f7a2e":"#c00"}">${v>=0?"+":""}${v}% к ${MON_DAT[(m+11)%12]}</span>`; }
  } else if (S.period === "year") {
    for (let i = 0; i < 12; i++) bars.push([MON_SH[i], rangeAgg(`${y}-${pad(i+1)}-01`, `${y}-${pad(i+1)}-31`).pay]);
  } else {
    const a = new Date(t); a.setDate(t.getDate() - t.getDay());
    for (let i = 0; i < 7; i++) { const dd = new Date(a); dd.setDate(a.getDate()+i); bars.push([DOW_SH[i], rangeAgg(dkey(dd), dkey(dd)).pay]); }
  }
  const mx = Math.max(1, ...bars.map(b=>b[1]));
  const curIdx = S.period === "month" ? 5 : S.period === "year" ? m : t.getDay();
  const lbl = v => !v ? "" : v >= 1000 ? (v/1000).toFixed(1).replace(".",",")+"k" : Math.round(v);
  const [f, to] = periodRange(), a = rangeAgg(f, to);
  const hrs = a.h, pay = a.pay;
  const comp = [[100,"Ставка 100%","k100"],[125,"Сверхурочные 125%","k125"],[150,"Шабат 150%","k150"],[200,"Выборы 200%","k200"]]
    .filter(x => hrs[x[0]] > 0);
  const pm = k => a.m[k];
  return `
  <div class="between"><h1>Статистика</h1><button class="circle" style="width:40px;height:40px;font-size:18px" data-act="settings">⚙</button></div>
  ${jobChips("data-job", S.job, true)}
  <div class="seg" style="margin-top:10px">${[["week","Неделя"],["month","Месяц"],["year","Год"]].map(([k,l])=>`<button data-per="${k}" class="${S.period===k?"on":""}">${l}</button>`).join("")}</div>
  <div class="card"><div class="between"><b>${S.period==="week"?"По дням":S.period==="year"?"По месяцам":"По месяцам"}, ${sh}</b><small>${delta}</small></div>
    <div class="bars">${bars.map((b,i)=>`<div class="${i===curIdx?"cur":""}"><b>${lbl(b[1])}</b><i style="height:${Math.max(2,b[1]/mx*100)}%"></i><span>${b[0]}</span></div>`).join("")}</div></div>
  <div class="card"><b>Из чего сложилась зарплата</b>
    <div class="split">${comp.map(x=>`<div class="${x[2]}" style="width:${pay?pm(x[0])/pay*100:0}%"></div>`).join("")}</div>
    ${comp.length ? comp.map(x=>`<div class="line"><i class="d ${x[2]}"></i><span class="n">${x[1]}</span><span class="h">${fmtH(hrs[x[0]])}${nb}ч</span><span class="m">${sh}${nb}${fmtM(pm(x[0]))}</span></div>`).join("") : `<div class="empty-note">Нет данных за период</div>`}</div>
  <div class="row"><div class="card stat" style="margin-top:0"><b>${sh}${nb}${a.net ? fmtM(pay/a.net,true) : "—"}</b><span>средняя ставка в час</span></div>
    <div class="card stat" style="margin-top:0"><b>${a.shifts ? fmtH(Math.round(a.net/a.shifts*10)/10) : "—"}${nb}ч</b><span>средняя смена</span></div></div>`;
}

function reconJob() { if (!S.rjob || !db.jobs.some(j => j.id === S.rjob)) S.rjob = db.jobs[0].id; return J(S.rjob); }
function reconData() {
  const job = reconJob(), {ry:y, rm:m} = S, a = monthAgg(y, m, {}, [job]);
  const ym = `${y}-${pad(m+1)}`, p = job.payslips[ym] || {};
  return {a, ym, p, job};
}
function vRecon() {
  const {a, ym, p, job:st} = reconData(), y = S.ry, m = S.rm;
  const has = p.h100 != null || p.h125 != null || p.h150 != null || p.gross != null;
  const sl = {100:+p.h100||0, 125:+p.h125||0, 150:+(p.h150||0), 200:+p.h200||0};
  const slipHours = sl[100]+sl[125]+sl[150]+sl[200];
  const slipPay = p.gross != null && p.gross !== "" ? +p.gross : Object.keys(sl).reduce((s,k)=>s+sl[k]*st.rate*COEF[k],0);
  const diff = a.pay - slipPay;
  const rows = [100,125,150,200].map(k => ({k, dh: a.h[k]-sl[k], money:(a.h[k]-sl[k])*st.rate*COEF[k]})).filter(r => Math.abs(r.dh) > 0.01);
  const inp = (id, l, v) => `<label class="f">${l}<input type="number" step="0.25" inputmode="decimal" data-slip="${id}" value="${v ?? ""}"></label>`;
  return `
  <div class="between"><div><h1>Сверка с <span dir="rtl">תלוש</span></h1><div class="sub">${MONTHS[m]} ${y} • ${esc(st.name)}</div></div>
    <div class="row" style="gap:6px;flex:none"><button class="circle" style="width:40px;height:40px" data-rnav="-1">‹</button><button class="circle" style="width:40px;height:40px" data-rnav="1">›</button></div></div>
  ${jobChips("data-rjob", S.rjob || db.jobs[0].id, false)}
  ${has ? `<div class="dark"><small>${diff >= 0 ? "Возможно, недоплачено" : "Возможно, переплачено"}</small><div class="big orb">${sh}${nb}${fmtM(Math.abs(diff),true)}</div><small>${Math.abs(a.net-slipHours) < 0.01 ? "Часы совпадают" : `Разница по часам: ${fmtH(Math.round((a.net-slipHours)*100)/100)}${nb}ч`}</small></div>
  <div class="card"><div class="between"><span>В приложении</span><b>${fmtH(a.net)}${nb}ч</b></div><div class="bar" style="background:#eee;margin:8px 0 14px;height:12px"><i style="width:100%;background:var(--ink)"></i></div>
    <div class="between"><span>В расчётном листке</span><b>${fmtH(slipHours)}${nb}ч</b></div><div class="bar" style="background:#eee;margin-top:8px;height:12px"><i style="width:${a.net?Math.min(100,slipHours/a.net*100):0}%"></i></div></div>
  <h3 style="margin:18px 0 4px">Где расхождение</h3>
  <div class="card" style="margin-top:6px;padding:6px 16px">${rows.length ? rows.map(r => `<div class="mismatch"><div class="badge k${r.k}">${r.k}%</div><div style="flex:1"><b>${r.dh>0?"Не хватает":"Лишние"} ${fmtH(Math.abs(Math.round(r.dh*100)/100))}${nb}ч по ${r.k}%</b><div class="sub">в приложении ${fmtH(a.h[r.k])}${nb}ч, в листке ${fmtH(sl[r.k])}${nb}ч</div></div><b class="or">${sh}${nb}${fmtM(Math.abs(r.money),true)}</b></div>`).join("") : `<div class="empty-note">Расхождений по часам нет</div>`}</div>`
  : `<div class="card empty-note">Введите данные из расчётного листка (תלוש) ниже — приложение сравнит их со сменами месяца.</div>`}
  <div class="card"><b>Данные из תלוש</b><div class="sub">В приложении за месяц: ${fmtH(a.net)}${nb}ч · ${sh}${nb}${fmtM(a.pay,true)}</div>
    <div class="row">${inp("h100","Часы 100%",p.h100)}${inp("h125","Часы 125%",p.h125)}</div>
    <div class="row">${inp("h150","Часы 150%",p.h150)}${inp("h200","Часы 200%",p.h200)}</div>
    ${inp("gross","Брутто в листке, "+sh+" (необязательно)",p.gross)}</div>
  <div class="row" style="margin-top:14px"><button class="cta" style="margin:0;font-size:16px" data-act="mail">Письмо в бухгалтерию</button>
    <button class="cta ghost" style="margin:0;font-size:16px" data-act="shot"><span dir="rtl">תלוש</span> скрин</button></div>
  <input type="file" id="shot" accept="image/*" hidden>
  ${p.img ? `<div class="card"><img src="${p.img}" style="width:100%;border-radius:12px" alt="תלוש"><button class="link" data-act="rmshot">Удалить скрин</button></div>` : ""}`;
}

function sabTable() {
  if (!isPremium()) return "";
  const st = db.settings, ev = ((db.sab[st.city]||{})[now.getFullYear()] || []).concat((db.sab[st.city]||{})[now.getFullYear()+1] || []);
  const t = todayKey(), rows = []; let c = null;
  for (const e of ev) { if (e.t === "c") { if (!c) c = e; } else if (c) { if (e.d >= t) rows.push([c, e]); c = null; } }
  if (!rows.length) return `<div class="card"><b>Время шабата</b><div class="sub">${S.sabErr ? "Нет связи с Hebcal." : "Загрузка…"}</div></div>`;
  return `<div class="card"><b>Ближайшие шабаты и праздники</b><div class="sub">${CITIES[st.city]?.[0]} · с какого времени считать 150%</div>
    ${rows.slice(0,8).map(([c,e]) => { const d = pkey(c.d); return `<div class="line"><span class="n">${DOW_SH[d.getDay()]} ${d.getDate()} ${MON_GEN[d.getMonth()]}</span><span class="h" style="width:auto">${pad(Math.floor(c.m/60))}:${pad(c.m%60)} → ${pad(Math.floor(e.m/60))}:${pad(e.m%60)}</span></div>`; }).join("")}</div>`;
}
function setJob() { if (!S.setJob || !db.jobs.some(j => j.id === S.setJob)) S.setJob = db.jobs[0].id; return J(S.setJob); }
function vSettings() {
  const st = db.settings, j = setJob();
  const tplRow = i => { const t = j.tpl[i]; return `<div class="between" style="gap:6px;margin-top:10px"><label style="width:34px"><input type="checkbox" data-tplon="${i}" ${t?"checked":""}> </label><b style="width:28px">${DOW_SH[i]}</b>
    <input type="time" data-tpl="${i}.start" value="${t?t.start:"08:00"}" ${t?"":"disabled"}><input type="time" data-tpl="${i}.end" value="${t?t.end:"17:00"}" ${t?"":"disabled"}>
    <input type="number" min="0" max="180" step="5" style="width:64px" data-tpl="${i}.brk" value="${t?t.brk:0}" ${t?"":"disabled"} title="перерыв, мин"></div>`; };
  return `
  <div class="head" style="justify-content:flex-start"><button class="circle" data-act="back">‹</button><h1 style="text-align:left;margin:0">Настройки</h1></div>
  <div style="margin-top:12px">${vAccount()}</div>
  <div class="sub" style="margin-top:14px">Работы</div>
  <div class="jchips">${db.jobs.map(x => `<button class="jchip ${x.id===j.id?"on":""}" data-setjob="${x.id}"><i style="background:${x.color}"></i>${esc(x.name)}</button>`).join("")}<button class="jchip" data-act="addjob">+ Добавить</button></div>
  <div class="card"><label class="f" style="margin:0">Название<input data-jset="name" value="${esc(j.name)}" placeholder="например: Кафе"></label>
    <div class="row"><label class="f">Ставка, ${sh}/ч<input type="number" step="0.01" inputmode="decimal" data-jset="rate" value="${j.rate}"></label>
    <label class="f">Цвет<select data-jset="color">${COLORS.map((c,i)=>`<option value="${c}" ${j.color===c?"selected":""}>${["Оранжевый","Синий","Зелёный","Фиолетовый","Жёлтый","Малиновый"][i]}</option>`).join("")}</select></label></div>
    <label class="f">Место работы<input data-jset="workplace" value="${esc(j.workplace)}" placeholder="например: VERT Lagoon • горячий цех"></label>
    <div class="row"><label class="f">Норма дня, ч (100%)<input type="number" step="0.1" data-jset="normH" value="${j.normH}"></label><label class="f">Ч по 125%<input type="number" step="0.1" data-jset="otH" value="${j.otH}"></label></div>
    <div class="hint">По закону: 8 ч в день по 100% (8,6 — по соглашению), первые 2 сверхурочных часа 125%, далее 150%.</div>
    <label class="f">Email бухгалтерии<input type="email" data-jset="email" value="${esc(j.email||"")}" placeholder="accounting@..."></label>
    ${db.jobs.length > 1 ? `<button class="link" style="color:#c00" data-act="deljob">Удалить эту работу вместе со сменами</button>` : ""}</div>
  <div class="card"><b>Плановые смены: ${esc(j.name)}</b><div class="sub">Используются для прогноза и пунктирных дней в календаре</div>${[0,1,2,3,4,5,6].map(tplRow).join("")}</div>
  <div class="card"><b>Шабат и праздники (для всех работ)</b>
    ${isPremium() ? "" : `<div class="hint">🔒 Авто-время шабата (Hebcal) — в Premium. Сейчас используется фиксированное время.</div>`}
    <label class="f" style="${isPremium() ? "" : "display:none"}">Начало шабата и праздников<select data-set="sabMode"><option value="hebcal" ${st.sabMode==="hebcal"?"selected":""}>Авто (Hebcal — зажигание свечей)</option><option value="fixed" ${st.sabMode==="fixed"?"selected":""}>Фиксированное время</option></select></label>
    <label class="f">Город (для времени свечей)<select data-set="city">${Object.entries(CITIES).map(([id,[n]])=>`<option value="${id}" ${st.city===id?"selected":""}>${n}</option>`).join("")}</select></label>
    <div class="row"><label class="f">Вход шабата (пт, фикс.)<input type="time" data-set="sabIn" value="${st.sabIn}"></label><label class="f">Выход шабата (сб, фикс.)<input type="time" data-set="sabOut" value="${st.sabOut}"></label></div></div>
  ${sabTable()}
  <div class="card"><b>Данные</b>
    <button class="cta ghost" style="margin-top:12px;padding:14px;font-size:15px" data-act="demo">Загрузить пример данных</button>
    <button class="cta ghost" style="margin-top:10px;padding:14px;font-size:15px" data-act="export">Экспорт в файл</button>
    <button class="cta ghost" style="margin-top:10px;padding:14px;font-size:15px" data-act="import">${isPremium() ? "" : "🔒 "}Импорт из файла (JSON, CSV)</button>
    <button class="link" data-act="csvtpl">Скачать шаблон CSV</button>
    <input type="file" id="imp" accept=".json,.csv,application/json,text/csv" hidden>
    <button class="cta ghost" style="margin-top:10px;padding:14px;font-size:15px;color:#c00" data-act="wipe">Удалить все данные</button></div>
  <div class="hint">${Cloud.user ? "Данные синхронизируются с облаком." : "Данные хранятся только на этом устройстве (localStorage)."}</div>`;
}

/* ---------- рендер и события ---------- */
function syncSab() { const y = S.tab === "shift" ? +S.date.slice(0,4) : S.y; [y, y + (S.m === 11 || S.tab === "shift" && S.date.slice(5,7) === "12" ? 1 : 0), y - (S.m === 0 ? 1 : 0)].forEach(ensureSab); }
function render() {
  if (db.settings.sabMode === "hebcal" && isPremium()) syncSab();
  const gated = {stats:"Статистика", recon:"Сверка с תלוש"};
  if (gated[S.tab] && !isPremium()) S.payWhy = gated[S.tab];
  const v = (gated[S.tab] && !isPremium() ? vPaywall : {calendar:vCalendar, shift:vShift, recon:vRecon, stats:vStats, settings:vSettings, auth:vAuth, paywall:vPaywall}[S.tab])();
  $("#screen").innerHTML = v;
  const tabOn = ["settings","auth","paywall"].includes(S.tab) ? "" : S.tab;
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tabOn));
}

document.addEventListener("click", e => {
  const t = e.target.closest("button,a"); if (!t) return;
  const D = t.dataset;
  if (D.cact) return Cloud.act(D.cact);
  if (D.tab) return go(D.tab);
  if (D.nav) { S.m += +D.nav; if (S.m < 0) { S.m = 11; S.y--; } if (S.m > 11) { S.m = 0; S.y++; } return render(); }
  if (D.day) { S.date = D.day; return go("shift"); }
  if (D.job) { S.job = D.job; return render(); }
  if (D.sjob) { openDraft(S.date, D.sjob); return render(); }
  if (D.rjob) { S.rjob = D.rjob; return render(); }
  if (D.setjob) { S.setJob = D.setjob; return render(); }
  if (D.per) { S.period = D.per; return render(); }
  if (D.rnav) { S.rm += +D.rnav; if (S.rm < 0) { S.rm = 11; S.ry--; } if (S.rm > 11) { S.rm = 0; S.ry++; } return render(); }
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
    addjob: () => { if (!isPremium()) { S.payWhy = "Несколько работ"; S.tab = "paywall"; return render(); } const n = db.jobs.length + 1, j = newJob(n); db.jobs.push(j); S.setJob = j.id; save(); render(); window.scrollTo(0,0); },
    deljob: () => { const j = setJob(); if (confirm(`Удалить «${j.name}» и все её смены?`)) { db.jobs = db.jobs.filter(x => x.id !== j.id); S.setJob = null; if (S.job === j.id) S.job = "all"; S.sjob = null; S.rjob = null; save(); render(); } },
    add: () => { S.date = (S.y === now.getFullYear() && S.m === now.getMonth()) ? todayKey() : `${S.y}-${pad(S.m+1)}-01`; go("shift"); },
    back: () => go("calendar"),
    sabreset: () => { delete S.draft.sabIn; delete S.draft.sabOut; render(); },
    settings: () => { S.tab = "settings"; render(); window.scrollTo(0,0); },
    save: () => {
      const s = {...S.draft}; if (!s.note) delete s.note; if (!s.sabIn) delete s.sabIn; if (!s.sabOut) delete s.sabOut; if (!s.holiday) delete s.holiday; if (!s.election) delete s.election;
      J(S.sjob).shifts[S.date] = s; save();
      const d = pkey(S.date); S.y = d.getFullYear(); S.m = d.getMonth(); go("calendar");
    },
    del: () => { if (confirm("Удалить смену?")) { delete J(S.sjob).shifts[S.date]; save(); go("calendar"); } },
    demo: () => { loadDemo(); alert("Пример данных загружен"); go("calendar"); },
    wipe: () => { if (confirm("Удалить ВСЕ данные?")) { db = defaults(); save(); go("calendar"); } },
    export: () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 1)], {type:"application/json"})); a.download = `shifts-${todayKey()}.json`; a.click(); },
    import: () => { if (!isPremium()) { S.payWhy = "Импорт данных"; S.tab = "paywall"; return render(); } $("#imp").click(); },
    csvtpl: () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeffдата;начало;конец;перерыв_мин;работа;заметка\n2026-12-14;08:00;17:30;60;Кафе;\n15.12.2026;18:00;22:00;0;Подработка;вечер\n"], {type:"text/csv"})); a.download = "shifts-template.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); },
    shot: () => $("#shot").click(),
    rmshot: () => { const {ym, job} = reconData(); delete job.payslips[ym].img; save(); render(); },
    mail: mail,
  })[act]?.();
});

document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "t-start") { S.draft.start = t.value || S.draft.start; return render(); }
  if (t.id === "t-end") { S.draft.end = t.value || S.draft.end; return render(); }
  if (t.id === "sab-in") { S.draft.sabIn = t.value || undefined; return render(); }
  if (t.id === "sab-out") { S.draft.sabOut = t.value || undefined; return render(); }
  if (t.dataset.set) { const k = t.dataset.set; db.settings[k] = t.value; save(); if (k === "city" || k === "sabMode") { S.sabErr = false; syncSab(); } return render(); }
  if (t.dataset.jset) { const k = t.dataset.jset, j = setJob(); j[k] = ["rate","normH","otH"].includes(k) ? (+t.value || 0) : t.value; save(); return render(); }
  if (t.dataset.tplon != null) { const i = t.dataset.tplon; setJob().tpl[i] = t.checked ? {start:"08:00", end:"17:00", brk:60} : null; save(); return render(); }
  if (t.dataset.tpl) { const [i, f] = t.dataset.tpl.split("."); setJob().tpl[i][f] = f === "brk" ? (+t.value||0) : t.value; return save(); }
  if (t.dataset.slip) { const {ym, job} = reconData(); const p = job.payslips[ym] = job.payslips[ym] || {}; p[t.dataset.slip] = t.value === "" ? null : +t.value; save(); return render(); }
  if (t.id === "imp" && t.files[0]) {
    const f = t.files[0]; t.value = "";
    if (!isPremium()) { S.payWhy = "Импорт данных"; S.tab = "paywall"; return render(); }
    if (f.size > 6e6) return alert("Файл слишком большой (максимум 6 МБ)");
    f.text().then(x => importText(x, f.name)).catch(() => alert("Не удалось прочитать файл"));
  }
  if (t.id === "shot" && t.files[0]) {
    const img = new Image(), r = new FileReader();
    r.onload = () => { img.onload = () => {
      const sc = Math.min(1, 900/img.width), c = document.createElement("canvas"); c.width = img.width*sc; c.height = img.height*sc;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const {ym, job} = reconData(); const p = job.payslips[ym] = job.payslips[ym] || {};
      p.img = c.toDataURL("image/jpeg", .7);
      try { save(); } catch { alert("Не хватило места для скрина"); delete p.img; } render(); };
      img.src = r.result; };
    r.readAsDataURL(t.files[0]);
  }
});

/* ---------- импорт ---------- */
function parseCSV(text) {
  text = text.replace(/^\ufeff/, "");
  const delim = (text.split("\n")[0].match(/;/g) || []).length >= (text.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i+1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i+1] === "\n") i++; row.push(cur); cur = ""; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cur += c;
    if (rows.length > 6000) break;
  }
  row.push(cur); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}
const normDate = x => { x = x.trim(); let m;
  if ((m = x.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  if ((m = x.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/))) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  return ""; };
const normTime = x => { const m = x.trim().match(/^(\d{1,2})[:.](\d{2})$/); return m && +m[1] < 24 && +m[2] < 60 ? `${pad(+m[1])}:${m[2]}` : ""; };
function csvToShifts(text) {
  const rows = parseCSV(text); if (!rows.length) return {items:[], bad:0};
  const H = rows[0].map(x => x.trim().toLowerCase()), hasHead = H.some(x => /[a-zа-я]/.test(x)) && !normDate(H[0]);
  const col = (names, def) => { const i = H.findIndex(h => names.some(n => h.startsWith(n))); return hasHead ? i : def; };
  const ci = {date:col(["дата","date"],0), start:col(["нач","start"],1), end:col(["кон","end"],2), brk:col(["пер","break"],3), job:col(["раб","job","work"],4), note:col(["зам","note"],5)};
  const items = []; let bad = 0;
  for (const r of rows.slice(hasHead ? 1 : 0)) {
    const g = k => ci[k] >= 0 && r[ci[k]] != null ? r[ci[k]] : "";
    const key = normDate(g("date")), a = normTime(g("start")), b = normTime(g("end"));
    if (!key || !a || !b) { bad++; continue; }
    const sh = {start:a, end:b, brk:Math.round(num(g("brk").replace(",", "."), 0, 600, 0))};
    if (g("note").trim()) sh.note = str(g("note").trim(), 200);
    items.push({key, job:str(g("job").trim(), 60), shift:sh});
  }
  return {items, bad};
}
function importText(x, name) {
  if (/\.csv$/i.test(name) || !/^\s*[{[]/.test(x)) {
    const {items, bad} = csvToShifts(x);
    if (!items.length) return alert("В файле не найдено ни одной смены. Скачайте шаблон CSV в настройках.");
    if (!confirm(`Найдено смен: ${items.length}${bad ? ` (пропущено строк с ошибками: ${bad})` : ""}.\nСмены на те же даты будут заменены. Импортировать?`)) return;
    for (const it of items) {
      let j = it.job ? db.jobs.find(q => q.name.toLowerCase() === it.job.toLowerCase()) : null;
      if (!j) { if (it.job && db.jobs.length < 20) { j = newJob(db.jobs.length + 1, {name:it.job}); db.jobs.push(j); } else j = it.job ? db.jobs[0] : (S.job !== "all" ? J(S.job) : db.jobs[0]); }
      j.shifts[it.key] = it.shift;
    }
    save(); alert(`Импортировано смен: ${items.length}`); return go("calendar");
  }
  try {
    const d = JSON.parse(x); if (!isObj(d) || (!d.shifts && !d.jobs)) throw 0;
    const nd = migrate(d), n = nd.jobs.reduce((a, j) => a + Object.keys(j.shifts).length, 0);
    if (!confirm(`Файл: работ ${nd.jobs.length}, смен ${n}.\nВСЕ текущие данные на этом устройстве будут заменены. Продолжить?`)) return;
    nd.sab = db.sab; db = nd; save(); S.job = "all"; S.sjob = S.rjob = S.setJob = null; alert("Импортировано"); go("calendar");
  } catch { alert("Неверный файл"); }
}
function mail() {
  const {a, ym, p, job:st} = reconData();
  const sl = {100:+p.h100||0,125:+p.h125||0,150:+p.h150||0,200:+p.h200||0};
  const lines = [100,125,150,200].map(k => [k, a.h[k]-sl[k]]).filter(x => Math.abs(x[1]) > 0.01)
    .map(([k,dh]) => `• ${k}%: по моим записям ${fmtH(a.h[k])} ч, в расчётном листке ${fmtH(sl[k])} ч (разница ${fmtH(Math.round(dh*100)/100)} ч)`);
  const body = `Здравствуйте!\n\nПри сверке расчётного листка (תלוש) за ${MONTHS[S.rm].toLowerCase()} ${S.ry}${db.jobs.length > 1 ? " (" + st.name + ")" : ""} нашёл(а) расхождения:\n\n${lines.join("\n") || "• (укажите расхождения)"}\n\nПрошу проверить и сделать перерасчёт. Скрин листка и мои записи смен могу предоставить.\n\nСпасибо!`;
  location.href = `mailto:${encodeURIComponent(st.email||"")}?subject=${encodeURIComponent("Проверка расчётного листка за " + MONTHS[S.rm].toLowerCase() + " " + S.ry)}&body=${encodeURIComponent(body)}`;
}

function loadDemo() {
  const t0 = new Date(); t0.setHours(0,0,0,0);
  if (db.jobs.length < 2 && isPremium()) {              // второй пример-работа, чтобы показать несколько ставок
    const t = {}; t[0] = {start:"18:00", end:"22:00", brk:0}; t[2] = {start:"18:00", end:"22:00", brk:0};
    db.jobs.push(newJob(2, {name:"Подработка", rate:60, tpl:t}));
  }
  for (const j of db.jobs) for (let i = 0; i < 180; i++) {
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
if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !Cloud.native) navigator.serviceWorker.register("sw.js").catch(()=>{});
