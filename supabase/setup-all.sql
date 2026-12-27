-- Учёт смен: вся база одним файлом (schema.sql + admin.sql). Вставить в Supabase → SQL Editor → Run.
-- Выполнить один раз в Supabase → SQL Editor.
create table if not exists public.user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (pg_column_size(data) < 8000000),  -- защита от переполнения хранилища
  updated_at timestamptz not null default now()
);
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text not null default 'none',
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_customer_idx on public.subscriptions (stripe_customer_id);

alter table public.user_data enable row level security;
alter table public.subscriptions enable row level security;

-- пользователь видит и меняет только свои данные
create policy "own data select" on public.user_data for select using (auth.uid() = user_id);
create policy "own data insert" on public.user_data for insert with check (auth.uid() = user_id);
create policy "own data update" on public.user_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own data delete" on public.user_data for delete using (auth.uid() = user_id);

-- подписку пользователь может только читать; пишет её вебхук Stripe (service role)
create policy "own sub select" on public.subscriptions for select using (auth.uid() = user_id);

-- Серверное ограничение бесплатного тарифа: в облако нельзя положить больше одной работы и данные сверки (листки).
-- Клиентские проверки обходятся через DevTools, эта проверка — нет.
create or replace function public.is_premium(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.subscriptions s
    where s.user_id = uid and s.status in ('active','trialing') and s.current_period_end > now() - interval '2 days');
$$;

create or replace function public.enforce_free_limits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_premium(new.user_id) then
    if jsonb_typeof(new.data->'jobs') = 'array' and jsonb_array_length(new.data->'jobs') > 1 then
      raise exception 'PREMIUM_REQUIRED: несколько работ' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(new.data->'jobs','[]'::jsonb)) j
               where coalesce(j->'payslips','{}'::jsonb) <> '{}'::jsonb) then
      raise exception 'PREMIUM_REQUIRED: сверка с листком' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists user_data_free_limits on public.user_data;
create trigger user_data_free_limits before insert or update on public.user_data
  for each row execute function public.enforce_free_limits();

-- Список подписчиков для владельца: почта + статус + дата окончания. Смотреть в Supabase → Table Editor → v_subscribers
-- или SQL Editor: select * from public.v_subscribers;
-- security_invoker + отзыв прав: через API (anon/authenticated) вид недоступен, только из дашборда (роль postgres).
create or replace view public.v_subscribers with (security_invoker = false) as
select u.email,
       s.status,
       (s.status in ('active','trialing') and s.current_period_end > now() - interval '2 days') as is_premium,
       s.current_period_end,
       s.cancel_at_period_end,
       u.created_at as registered_at,
       (select count(*) from jsonb_object_keys(coalesce((select d.data->'jobs'->0->'shifts' from public.user_data d where d.user_id = u.id), '{}'::jsonb))) as shifts_in_first_job,
       s.stripe_customer_id
from auth.users u
left join public.subscriptions s on s.user_id = u.id
order by is_premium desc nulls last, s.current_period_end desc nulls last, u.created_at desc;
revoke all on public.v_subscribers from anon, authenticated, public;

-- Сводка: сколько всего пользователей и платящих
create or replace view public.v_stats with (security_invoker = false) as
select count(*) as users,
       count(*) filter (where s.status in ('active','trialing') and s.current_period_end > now()) as premium,
       count(*) filter (where s.cancel_at_period_end and s.status = 'active') as cancelling
from auth.users u left join public.subscriptions s on s.user_id = u.id;
revoke all on public.v_stats from anon, authenticated, public;

-- Админ-панель, поддержка, журнал действий. Выполнить в Supabase → SQL Editor ПОСЛЕ schema.sql.
-- Первого администратора назначьте вручную (один раз):
--   insert into public.admins(user_id) select id from auth.users where email = 'ВАША_ПОЧТА';

create table if not exists public.admins (user_id uuid primary key references auth.users(id) on delete cascade, created_at timestamptz not null default now());
alter table public.admins enable row level security;          -- политик нет: через API таблица недоступна никому

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

alter table public.subscriptions add column if not exists source text not null default 'stripe';   -- stripe | manual
alter table public.subscriptions add column if not exists note text;

-- ---------- поддержка ----------
create table if not exists public.support_tickets (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  email text,
  subject text not null check (char_length(subject) between 1 and 120),
  message text not null check (char_length(message) between 1 and 4000),
  status text not null default 'open' check (status in ('open','answered','closed')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.support_tickets enable row level security;
create policy "own ticket insert" on public.support_tickets for insert to authenticated with check (auth.uid() = user_id and status = 'open' and admin_note is null);
create policy "own ticket select" on public.support_tickets for select to authenticated using (auth.uid() = user_id);

create or replace function public.limit_tickets() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.support_tickets where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Слишком много обращений за сутки, попробуйте завтра' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists tickets_limit on public.support_tickets;
create trigger tickets_limit before insert on public.support_tickets for each row execute function public.limit_tickets();

-- ---------- журнал действий администратора ----------
create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  admin_id uuid, admin_email text, action text not null, target uuid, target_email text, details jsonb, at timestamptz not null default now()
);
alter table public.admin_audit enable row level security;      -- без политик

create or replace function public._audit(act text, tgt uuid, det jsonb default '{}') returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.admin_audit(admin_id, admin_email, action, target, target_email, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), act, tgt, (select email from auth.users where id = tgt), det);
end $$;
revoke all on function public._audit(text, uuid, jsonb) from public, anon, authenticated;

-- ---------- RPC для админки (каждая проверяет is_admin) ----------
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select jsonb_build_object(
    'users', count(*),
    'new_7d', count(*) filter (where u.created_at > now() - interval '7 days'),
    'new_30d', count(*) filter (where u.created_at > now() - interval '30 days'),
    'active_7d', count(*) filter (where u.last_sign_in_at > now() - interval '7 days'),
    'premium', count(*) filter (where s.status in ('active','trialing') and s.current_period_end > now()),
    'paying', count(*) filter (where s.status in ('active','trialing') and s.current_period_end > now() and s.source = 'stripe'),
    'manual', count(*) filter (where s.status in ('active','trialing') and s.current_period_end > now() and s.source = 'manual'),
    'cancelling', count(*) filter (where s.cancel_at_period_end and s.status = 'active'),
    'past_due', count(*) filter (where s.status = 'past_due'),
    'open_tickets', (select count(*) from public.support_tickets where status = 'open')
  ) into r from auth.users u left join public.subscriptions s on s.user_id = u.id;
  return r;
end $$;

create or replace function public.admin_signups(days int default 30) returns table(day date, n bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select d::date, (select count(*) from auth.users u where u.created_at::date = d::date)
    from generate_series(current_date - (least(greatest(days,1),365) - 1), current_date, interval '1 day') d order by 1;
end $$;

create or replace function public.admin_users(q text default '', flt text default 'all', lim int default 25, off int default 0)
returns table(id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, status text, is_premium boolean, period_end timestamptz,
              cancel_at_period_end boolean, source text, note text, jobs int, shifts int, total bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  with base as (
    select u.id, u.email::text, u.created_at, u.last_sign_in_at, s.status, s.current_period_end, s.cancel_at_period_end, s.source, s.note,
           (s.status in ('active','trialing') and s.current_period_end > now()) as prem,
           coalesce(jsonb_array_length(d.data->'jobs'), 0) as jobs,
           coalesce((select count(*)::int from jsonb_array_elements(coalesce(d.data->'jobs','[]'::jsonb)) j cross join lateral jsonb_object_keys(coalesce(j->'shifts','{}'::jsonb)) k), 0) as shifts
    from auth.users u
    left join public.subscriptions s on s.user_id = u.id
    left join public.user_data d on d.user_id = u.id
    where (q = '' or u.email ilike '%' || replace(replace(q,'%','\%'),'_','\_') || '%')
  ), f as (
    select * from base where case flt
      when 'premium' then prem when 'free' then not coalesce(prem,false)
      when 'cancelling' then coalesce(cancel_at_period_end,false) when 'manual' then prem and source = 'manual' else true end
  )
  select f.id, f.email, f.created_at, f.last_sign_in_at, f.status, coalesce(f.prem,false), f.current_period_end, coalesce(f.cancel_at_period_end,false),
         f.source, f.note, f.jobs::int, f.shifts::int, count(*) over()
  from f order by coalesce(f.prem,false) desc, f.created_at desc limit least(lim,100) offset greatest(off,0);
end $$;

create or replace function public.admin_grant(uid uuid, days int, note_text text default null) returns void
language plpgsql security definer set search_path = public as $$
declare cur record; base timestamptz;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if days < 1 or days > 3650 then raise exception 'Срок от 1 до 3650 дней'; end if;
  select * into cur from public.subscriptions where user_id = uid;
  if cur.source = 'stripe' and cur.status in ('active','trialing') and cur.current_period_end > now() then
    raise exception 'У пользователя платная подписка Stripe — выдавать вручную не нужно';
  end if;
  base := greatest(now(), coalesce(case when cur.source = 'manual' then cur.current_period_end end, now()));
  insert into public.subscriptions(user_id, status, current_period_end, cancel_at_period_end, source, note, updated_at)
  values (uid, 'active', base + make_interval(days => days), false, 'manual', note_text, now())
  on conflict (user_id) do update set status = 'active', current_period_end = excluded.current_period_end, cancel_at_period_end = false,
    source = 'manual', note = coalesce(excluded.note, public.subscriptions.note), updated_at = now();
  perform public._audit('grant', uid, jsonb_build_object('days', days, 'note', note_text));
end $$;

create or replace function public.admin_revoke(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cur record;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into cur from public.subscriptions where user_id = uid;
  if not found then return; end if;
  if cur.source = 'stripe' and cur.status in ('active','trialing','past_due') then raise exception 'Платную подписку отменяют в Stripe'; end if;
  update public.subscriptions set status = 'canceled', current_period_end = now(), updated_at = now() where user_id = uid;
  perform public._audit('revoke', uid);
end $$;

create or replace function public.admin_tickets(st text default 'open') returns setof public.support_tickets
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select * from public.support_tickets where st = 'all' or status = st order by created_at desc limit 200;
end $$;

create or replace function public.admin_ticket_set(tid bigint, st text, note_text text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if st not in ('open','answered','closed') then raise exception 'bad status'; end if;
  update public.support_tickets set status = st, admin_note = coalesce(note_text, admin_note), updated_at = now() where id = tid;
  perform public._audit('ticket', (select user_id from public.support_tickets where id = tid), jsonb_build_object('ticket', tid, 'status', st));
end $$;

create or replace function public.admin_audit_list(lim int default 100) returns setof public.admin_audit
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select * from public.admin_audit order by at desc limit least(lim, 500);
end $$;

do $$ declare f text; begin
  foreach f in array array['admin_overview()','admin_signups(int)','admin_users(text,text,int,int)','admin_grant(uuid,int,text)','admin_revoke(uuid)','admin_tickets(text)','admin_ticket_set(bigint,text,text)','admin_audit_list(int)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop; end $$;

-- ---------- права доступа к таблицам ----------
-- В новых проектах Supabase таблицы не получают права автоматически, поэтому выдаём их явно.
-- Строки по-прежнему защищены RLS: пользователь видит только свои. Анонимному доступу не выдаётся ничего.
grant select, insert, update, delete on public.user_data to authenticated;
grant select on public.subscriptions to authenticated;            -- писать подписку может только сервер (webhook, service role)
grant select, insert on public.support_tickets to authenticated;  -- админ работает через функции admin_*
grant execute on function public.is_premium(uuid) to authenticated;
revoke all on public.admins, public.admin_audit from anon, authenticated;
notify pgrst, 'reload schema';

-- ===== Premium у админа навсегда + выдача Premium-кода из базы (без Edge Function) =====
create or replace function public.is_premium(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.user_id = uid)
      or exists (select 1 from public.subscriptions s
         where s.user_id = uid and s.status in ('active','trialing') and s.current_period_end > now() - interval '2 days');
$$;
grant execute on function public.is_premium(uuid) to authenticated;

create table if not exists public.premium_code (id int primary key default 1 check (id = 1), code text not null, updated_at timestamptz not null default now());
alter table public.premium_code enable row level security;          -- политик нет: читать можно только через get_premium_code()
revoke all on public.premium_code from anon, authenticated;

create or replace function public.get_premium_code() returns text
language plpgsql stable security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null or not public.is_premium(auth.uid()) then raise exception 'PREMIUM_REQUIRED' using errcode = '42501'; end if;
  select code into c from public.premium_code where id = 1;
  return '/* licensed:' || auth.uid() || ' */' || chr(10) || coalesce(c, '');
end $$;
revoke all on function public.get_premium_code() from public, anon;
grant execute on function public.get_premium_code() to authenticated;

-- админ не нуждается в строке подписки, но в списке людей должен показываться как Premium
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select jsonb_build_object(
    'users', count(*),
    'new_7d', count(*) filter (where u.created_at > now() - interval '7 days'),
    'new_30d', count(*) filter (where u.created_at > now() - interval '30 days'),
    'active_7d', count(*) filter (where u.last_sign_in_at > now() - interval '7 days'),
    'premium', count(*) filter (where s.status in ('active','trialing') and s.current_period_end > now()),
    'paying', count(*) filter (where s.status in ('active','trialing') and s.current_period_end > now() and s.source = 'stripe'),
    'manual', count(*) filter (where s.status in ('active','trialing') and s.current_period_end > now() and s.source = 'manual'),
    'cancelling', count(*) filter (where s.cancel_at_period_end and s.status = 'active'),
    'past_due', count(*) filter (where s.status = 'past_due'),
    'open_tickets', (select count(*) from public.support_tickets where status = 'open')
  ) into r from auth.users u left join public.subscriptions s on s.user_id = u.id;
  return r;
end $$;
notify pgrst, 'reload schema';

-- закрыть проверку подписки от анонимных вызовов (используется только внутри других функций и для вошедших пользователей)
revoke all on function public.is_premium(uuid) from public, anon;
grant execute on function public.is_premium(uuid) to authenticated;
notify pgrst, 'reload schema';
