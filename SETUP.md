# Подключение аккаунтов, облака и подписки

Пока `config.js` пустой, приложение работает локально: без входа, всё открыто.
Когда заполните `supabaseUrl` и `supabaseAnonKey`, включаются вход, синхронизация и платные функции.

## 1. Supabase (аккаунты + данные)
1. supabase.com → New project. Скопировать **Project URL** и **anon public key** в `config.js`.
2. SQL Editor → вставить и выполнить `supabase/schema.sql`.
3. Authentication → Providers: **Email** включён (при желании отключить Confirm email на время тестов).
4. Authentication → URL Configuration: **Site URL** = `https://vladyslavsimahin.github.io/shift-tracker/`, добавить его же в Redirect URLs.
5. Authentication → Sign In / Providers: **Phone выключен** (вход только по почте). Authentication → Policies (Password): минимум 8 символов, включить **Leaked password protection**, **Secure email change**.
6. Authentication → Rate Limits: оставить значения по умолчанию или ужесточить (вход, регистрация, письма).

**Кто подписан:** Supabase → SQL Editor → `select * from v_subscribers;` (почта, статус, дата окончания) и `select * from v_stats;` (всего / premium / отменяют). Через API эти виды недоступны.

## 1b. Админка и поддержка
1. SQL Editor → выполнить `supabase/admin.sql` (после `schema.sql`).
2. Зарегистрируйтесь в приложении своей почтой, затем в SQL Editor выполните (один раз):
   `insert into public.admins(user_id) select id from auth.users where email = 'ВАША_ПОЧТА';`
3. `supabase functions deploy delete-account` (функция обновлена: администратор может удалять аккаунты).
4. Откройте `https://<ваш-сайт>/admin.html`, войдите. Там: обзор (доход, регистрации), люди (поиск, выдача/отзыв Premium, удаление), поддержка, журнал действий.
5. Включите для админского аккаунта двухфакторную защиту (Supabase → Authentication → MFA) и не используйте этот пароль нигде больше.
6. В `config.js` заполните `priceValue` (число для оценки дохода), `supportEmail` и `operator` — они попадут на юридические страницы и в подвал лендинга.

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
**Premium-код.** Платные функции лежат не в этом репозитории, а в приватном `shift-tracker-premium`, и хранятся в базе (таблица `premium_code`).
Функция `get_premium_code()` отдаёт их только пользователю с активной подпиской или администратору. Edge Function для этого не нужна.
Обновить код: в приватном репозитории `sh scripts/build.sh`, затем вставить `dist/premium-code.sql` в SQL Editor и нажать Run.
Администратор (запись в таблице `admins`) имеет Premium всегда, без подписки.

Stripe → Developers → Webhooks → Add endpoint: `https://<ref>.supabase.co/functions/v1/stripe-webhook`,
события: `checkout.session.completed`, `customer.subscription.created|updated|deleted`.
Скопировать **Signing secret** и выполнить `supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...`.

Проверка: тестовая карта `4242 4242 4242 4242`, любая будущая дата и CVC (режим Test в Stripe).

## 4. Две версии: Web и App

| | Web (PWA) | App (iOS / Android) |
|---|---|---|
| Где | GitHub Pages, ставится на экран «Домой» | App Store / Google Play (Capacitor, папки `ios/`, `android/`) |
| Оплата | Stripe Checkout | RevenueCat (StoreKit / Play Billing) — Stripe в приложении запрещён правилами магазинов |
| Обновление | автоматом при `git push` | через публикацию в магазинах |

Сборка приложений (на вашем Mac):
```
npm install
npm run build            # собирает www/
npx cap sync
npm run android          # откроет Android Studio → Run / Build Bundle
sudo gem install cocoapods && cd ios/App && pod install && cd ../..
npm run ios              # откроет Xcode → Run / Archive
```
Нужны: Apple Developer ($99/год), Google Play Console ($25 разово), Xcode, Android Studio, иконки и скриншоты для магазинов,
политика конфиденциальности и условия. Удаление аккаунта в приложении уже есть (требование магазинов).
В нативной сборке кнопка оплаты Stripe скрыта (`Cloud.native`), service worker выключен. Подписка в приложении подключается
через `@revenuecat/purchases-capacitor`, статус пишется в таблицу `subscriptions` вебхуком RevenueCat (отдельный шаг после создания аккаунтов в магазинах).
