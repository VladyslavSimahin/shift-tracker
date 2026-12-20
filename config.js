/* Публичные настройки (anon-ключ Supabase безопасен для клиента: доступ защищён RLS).
   Пока supabaseUrl пустой — приложение работает локально, без входа и без подписки (всё открыто). */
window.APP_CONFIG = {
  supabaseUrl: "",
  supabaseAnonKey: "",
  price: "₪19 / мес",
  devPremium: false   // true — только на локальной машине, где лежит premium.js (на сайт он не попадает)
};
