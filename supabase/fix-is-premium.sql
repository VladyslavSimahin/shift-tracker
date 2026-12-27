-- Закрывает is_premium для анонимных вызовов. Выполнить один раз.

-- закрыть проверку подписки от анонимных вызовов (используется только внутри других функций и для вошедших пользователей)
revoke all on function public.is_premium(uuid) from public, anon;
grant execute on function public.is_premium(uuid) to authenticated;
notify pgrst, 'reload schema';
