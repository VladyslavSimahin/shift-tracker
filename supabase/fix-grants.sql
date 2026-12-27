-- Права доступа (выполнить один раз, если schema.sql и admin.sql уже выполнены).
-- ---------- права доступа к таблицам ----------
-- В новых проектах Supabase таблицы не получают права автоматически, поэтому выдаём их явно.
-- Строки по-прежнему защищены RLS: пользователь видит только свои. Анонимному доступу не выдаётся ничего.
grant select, insert, update, delete on public.user_data to authenticated;
grant select on public.subscriptions to authenticated;            -- писать подписку может только сервер (webhook, service role)
grant select, insert on public.support_tickets to authenticated;  -- админ работает через функции admin_*
grant execute on function public.is_premium(uuid) to authenticated;
revoke all on public.admins, public.admin_audit from anon, authenticated;
notify pgrst, 'reload schema';
