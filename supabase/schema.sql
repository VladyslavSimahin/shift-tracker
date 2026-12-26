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
