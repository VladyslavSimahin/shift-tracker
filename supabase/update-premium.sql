-- Обновление: админ всегда Premium + код Premium выдаётся из базы. Выполнить один раз (если schema.sql/admin.sql уже выполнены).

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
