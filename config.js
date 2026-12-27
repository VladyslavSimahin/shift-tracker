/* Публичные настройки (anon-ключ Supabase безопасен для клиента: доступ защищён RLS).
   Пока supabaseUrl пустой — приложение работает локально, без входа и подписки (доступна бесплатная часть). */
window.APP_CONFIG = {
  supabaseUrl: "https://qimlfyegjpfymngkdxro.supabase.co",
  supabaseAnonKey: "sb_publishable_UCHxj7vTFZOgpGITs1ra-Q_Hq08OUzh",
  price: "₪19 / мес",
  priceValue: 19,            // число для оценки дохода в админке
  supportEmail: "",          // почта для писем на сайте и в юридических страницах
  operator: "",              // имя владельца сервиса для политики конфиденциальности
  devPremium: false   // true — только на локальной машине, где лежит premium.js (на сайт он не попадает)
};
