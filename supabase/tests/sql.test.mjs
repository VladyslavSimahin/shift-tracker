
import {PGlite} from "@electric-sql/pglite";
import fs from "fs";
const db = new PGlite();
const root = process.argv[2];
await db.exec(`
 create role anon nologin; create role authenticated nologin;
 create schema auth;
 create table auth.users(id uuid primary key default gen_random_uuid(), email varchar, created_at timestamptz default now(), last_sign_in_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true),'')::uuid $$;
 grant usage on schema public to anon, authenticated;
`);
let ok = 0, fail = 0;
const run = async (name, sql, expectErr) => { try { const r = await db.query(sql); if (expectErr) { fail++; console.log("FAIL (ожидалась ошибка):", name); } else { ok++; } return r.rows; } catch (e) { if (expectErr && (!(expectErr instanceof RegExp) || expectErr.test(e.message))) { ok++; } else { fail++; console.log("FAIL", name, "→", e.message); } } };
for (const f of ["supabase/schema.sql","supabase/admin.sql"]) {
  const sql = fs.readFileSync(root + "/" + f, "utf8");
  try { await db.exec(sql); console.log("загружен", f); } catch (e) { console.log("ОШИБКА SQL в", f, e.message); process.exit(1); }
}
const A = "00000000-0000-0000-0000-0000000000aa", U1 = "00000000-0000-0000-0000-000000000001", U2 = "00000000-0000-0000-0000-000000000002", U3 = "00000000-0000-0000-0000-000000000003";
await db.exec(`insert into auth.users(id,email,created_at,last_sign_in_at) values
 ('${A}','admin@x.com',now()-interval '40 days',now()),('${U1}','anna@x.com',now()-interval '3 days',now()-interval '1 day'),
 ('${U2}','boris@x.com',now()-interval '20 days',null),('${U3}','vera@x.com',now()-interval '1 day',now());
 insert into admins(user_id) values ('${A}');
 insert into subscriptions(user_id,status,current_period_end,source,stripe_customer_id,cancel_at_period_end) values ('${U1}','active',now()+interval '20 days','stripe','cus_1',true);
 alter table user_data disable trigger user_data_free_limits;
 insert into user_data(user_id,data) values ('${U2}','{"jobs":[{"shifts":{"2026-12-01":{},"2026-12-02":{}}},{"shifts":{"2026-12-03":{}}}]}'); alter table user_data enable trigger user_data_free_limits;`);
const as = async (uid, role) => { await db.exec(`set request.uid='${uid||""}'; set role ${role||"authenticated"};`); };
const reset = async () => { await db.exec("reset role;"); };

// --- админ ---
await as(A);
const ov = (await run("overview", "select public.admin_overview() as o"))[0].o;
console.log("overview:", JSON.stringify(ov));
if (ov.users !== 4 || ov.premium !== 1 || ov.paying !== 1 || ov.cancelling !== 1 || ov.new_7d !== 2) { fail++; console.log("FAIL overview значения"); } else ok++;
const sg = await run("signups", "select * from public.admin_signups(30)"); if (sg.length !== 30 || sg.reduce((a,r)=>a+Number(r.n),0) !== 3) { fail++; console.log("FAIL signups", sg.length); } else ok++;
let us = await run("users all", "select * from public.admin_users('', 'all', 25, 0)"); if (us.length !== 4 || us[0].email !== "anna@x.com" || Number(us[0].total) !== 4) { fail++; console.log("FAIL users order", us.map(u=>u.email)); } else ok++;
us = await run("users search", "select * from public.admin_users('BOR', 'all', 25, 0)"); if (us.length !== 1 || us[0].shifts !== 3 || us[0].jobs !== 2) { fail++; console.log("FAIL search/shifts", JSON.stringify(us)); } else ok++;
us = await run("users filter free", "select * from public.admin_users('', 'free', 25, 0)"); if (us.length !== 3) { fail++; console.log("FAIL free", us.length); } else ok++;
await run("users wildcard", "select * from public.admin_users('%', 'all', 25, 0)");
await run("grant stripe user -> error", `select public.admin_grant('${U1}', 30, 'x')`, /Stripe/);
await run("grant manual", `select public.admin_grant('${U2}', 30, 'друг')`);
await run("grant extends", `select public.admin_grant('${U2}', 30, null)`);
await reset(); let s2 = (await db.query(`select extract(day from (current_period_end - now()))::int as d, source, note from public.subscriptions where user_id='${U2}'`)).rows[0];
if (!(s2.d >= 59 && s2.d <= 60 && s2.source === "manual" && s2.note === "друг")) { fail++; console.log("FAIL grant extend", JSON.stringify(s2)); } else ok++;
await as(A);
await run("revoke stripe -> error", `select public.admin_revoke('${U1}')`, /Stripe/);
await run("revoke manual", `select public.admin_revoke('${U2}')`);
await run("bad days", `select public.admin_grant('${U3}', 0, null)`, /Срок/);
const ts = await run("tickets", "select * from public.admin_tickets('all')");
await run("audit", "select * from public.admin_audit_list(10)"); await reset(); const au = (await db.query("select count(*)::int as n, array_agg(action order by id) as a from public.admin_audit")).rows[0]; console.log("audit:", JSON.stringify(au)); if (au.n !== 3) { fail++; console.log("FAIL audit count"); } else ok++; await as(A);
// audit_log напрямую недоступна для authenticated:
await run("audit direct select denied", "select * from public.admin_audit", /permission denied/); await run("admins direct select denied", "select * from public.admins", /permission denied/);
// --- обычный пользователь ---
await as(U1);
for (const q of ["select public.admin_overview()","select * from public.admin_users('', 'all', 5, 0)",`select public.admin_grant('${U1}', 999, null)`,`select public.admin_revoke('${U2}')`,"select * from public.admin_tickets('all')","select * from public.admin_audit_list(5)",`select public.admin_ticket_set(1,'closed',null)`])
  await run("user denied: " + q.slice(0,40), q, /forbidden/);
await run("is_admin false", "select public.is_admin() as a").then(r => { if (r[0].a !== false) { fail++; console.log("FAIL is_admin"); } else ok++; });
await run("user update own subscription denied", `update public.subscriptions set status='canceled', source='manual' where user_id='${U1}'`, /permission denied/);
await run("user can't insert subscription", `insert into public.subscriptions(user_id,status,current_period_end) values ('${U3}','active',now()+interval '9 days')`, /permission denied/);
await run("ticket insert own", `insert into public.support_tickets(user_id,email,subject,message) values ('${U1}','anna@x.com','Вопрос','Текст')`);
await run("ticket insert for other", `insert into public.support_tickets(user_id,email,subject,message) values ('${U2}','b','s','m')`, /row-level security/);
await run("ticket self-answer denied", `insert into public.support_tickets(user_id,email,subject,message,status) values ('${U1}','a','s','m','closed')`, /row-level security/);
for (let i = 0; i < 4; i++) await run("ticket " + i, `insert into public.support_tickets(user_id,email,subject,message) values ('${U1}','a','s','m')`);
await run("ticket rate limit", `insert into public.support_tickets(user_id,email,subject,message) values ('${U1}','a','s','m')`, /Слишком много/);
const mine = await run("own tickets", "select * from public.support_tickets"); if (mine.length !== 5) { fail++; console.log("FAIL own tickets", mine.length); } else ok++;
await as(U2); const others = await run("U2 sees no foreign tickets", "select * from public.support_tickets"); if (others.length !== 0) { fail++; console.log("FAIL leak tickets"); } else ok++;
// free-лимиты
await as(U3);
await run("free: 1 job ok", `insert into public.user_data(user_id,data) values ('${U3}','{"jobs":[{"shifts":{},"payslips":{}}]}')`);
await run("free: 2 jobs blocked", `update public.user_data set data='{"jobs":[{},{}]}' where user_id='${U3}'`, /PREMIUM_REQUIRED/);
await run("free: payslips blocked", `update public.user_data set data='{"jobs":[{"payslips":{"2026-11":{"h100":1}}}]}' where user_id='${U3}'`, /PREMIUM_REQUIRED/);
await as(A);
await run("ticket_set", "select public.admin_ticket_set(1, 'answered', 'ответил')");
await reset();
const st = (await db.query("select status, admin_note from support_tickets where id=1")).rows[0]; if (st.status !== "answered") { fail++; console.log("FAIL ticket_set"); } else ok++;
const vs = (await db.query("select * from public.v_subscribers")).rows; if (vs.length !== 4) { fail++; console.log("FAIL v_subscribers", vs.length); } else ok++;
await db.exec("reset role"); { const x = (await db.query(`select status, source from subscriptions where user_id='${U1}'`)).rows[0]; if (x.status !== "active" || x.source !== "stripe") { fail++; console.log("FAIL user changed own subscription!", JSON.stringify(x)); } else ok++; }
await as(U1); await run("v_subscribers denied for users", "select * from public.v_subscribers", /permission denied/);

// --- код Premium из базы ---
await reset(); await db.exec("insert into public.premium_code(id, code) values (1, 'console.log(1)') on conflict (id) do update set code = excluded.code");
await as(A); { const r = await run("admin gets code", "select public.get_premium_code() as c"); if (!r || !/licensed:00000000-0000-0000-0000-0000000000aa/.test(r[0].c) || !/console/.test(r[0].c)) { fail++; console.log("FAIL admin code"); } else ok++; }
await as(U1); { const r = await run("paying user gets code", "select public.get_premium_code() as c"); if (!r || !/licensed/.test(r[0].c)) { fail++; console.log("FAIL user code"); } else ok++; }
await as(U3); await run("free user denied code", "select public.get_premium_code()", /PREMIUM_REQUIRED/);
await as(U3); await run("premium_code table not readable", "select * from public.premium_code", /permission denied/);
await db.exec("reset role; set request.uid='';"); await db.exec("set role anon"); await run("anon denied code", "select public.get_premium_code()", /permission denied/); await db.exec("reset role");
await as(A); await run("admin can save 2 jobs (free limit lifted)", `insert into public.user_data(user_id,data) values ('${A}','{"jobs":[{},{}]}')`);
await reset();
console.log(`\nпроверок пройдено: ${ok}, провалено: ${fail}`);
process.exit(fail ? 1 : 0);

