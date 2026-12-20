# Подключение аккаунтов, облака и подписки

Пока `config.js` пустой, приложение работает локально: без входа, всё открыто.
Когда заполните `supabaseUrl` и `supabaseAnonKey`, включаются вход, синхронизация и платные функции.

## 1. Supabase (аккаунты + данные)
1. supabase.com → New project. Скопировать **Project URL** и **anon public key** в `config.js`.
2. SQL Editor → вставить и выполнить `supabase/schema.sql`.
3. Authentication → Providers: **Email** включён (при желании отключить Confirm email на время тестов).
4. Authentication → URL Configuration: **Site URL** = `https://vladyslavsimahin.github.io/shift-tracker/`, добавить его же в Redirect URLs.
5. Вход по **телефону**: Authentication → Providers → Phone → подключить SMS-провайдера (Twilio Verify/Messagebird). Это платно (около $0.05–0.10 за SMS). Без этого вкладка «Телефон» вернёт ошибку.

## 2. Stripe (подписка на сайте)
1. Stripe Dashboard → Product catalog → создать продукт «Premium» с ценой Recurring / Monthly. Скопировать **Price ID** (`price_...`).
2. Settings → Billing → **Customer portal**: включить (отмена подписки, смена карты).
3. Developers → API keys → **Secret key**.

## 3. Edge Functions
```
npm i -g supabase && supabase login && supabase link --project-ref <ref>
supabase secrets set STRIPE_SECRET_KEY=sk_... STRIPE_PRICE_ID=price_... \
  SITE_URL=https://vladyslavsimahin.github.io/shift-tracker/ SITE_ORIGIN=https://vladyslavsimahin.github.io
supabase functions deploy create-checkout
supabase functions deploy customer-portal
supabase functions deploy delete-account
supabase functions deploy stripe-webhook --no-verify-jwt
```
Stripe → Developers → Webhooks → Add endpoint: `https://<ref>.supabase.co/functions/v1/stripe-webhook`,
события: `checkout.session.completed`, `customer.subscription.created|updated|deleted`.
Скопировать **Signing secret** и выполнить `supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...`.

Проверка: тестовая карта `4242 4242 4242 4242`, любая будущая дата и CVC (режим Test в Stripe).

## 4. Приложения для iOS и Android (Capacitor)
Требуется: Apple Developer ($99/год), Google Play Console ($25 разово), Xcode / Android Studio.
```
npm install
npx cap add ios && npx cap add android
npm run ios      # или npm run android
```
**Важно:** правила Apple и Google запрещают принимать оплату цифровой подписки в приложении через Stripe.
В нативных приложениях подписка идёт через App Store / Google Play Billing (RevenueCat, `@revenuecat/purchases-capacitor`),
а статус синхронизируется в таблицу `subscriptions` вебхуком RevenueCat. В коде кнопка оплаты в приложении уже скрыта
(`Cloud.native`); интеграция RevenueCat добавляется после создания аккаунтов в магазинах.
Также нужны: политика конфиденциальности, условия, удаление аккаунта в приложении (уже есть).
