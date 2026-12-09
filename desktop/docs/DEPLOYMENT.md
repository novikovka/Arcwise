# Подключение облака и публикация Arcwise

Публичный прототип проверен 09.12.2026: [Arcwise](https://arcwise-web.anovikova2309.workers.dev). Все согласованные доработки объединены в `main` (`988c69c`). Supabase и DeepSeek ещё не подключены. Для первого подключения регистрации используйте подробную инструкцию [CONNECT_SUPABASE.md](CONNECT_SUPABASE.md). Выполняйте шаги в собственных Supabase и Cloudflare аккаунтах.

## 1. Supabase и клиентские переменные

1. Создайте проект Supabase. В Authentication включите email/password и **выключите Confirm email**. Минимальный пароль формы — 8 символов.
2. В `.env.local` заполните только `VITE_SUPABASE_URL` и `VITE_SUPABASE_PUBLISHABLE_KEY` из Project Settings → API Keys / Connect. Publishable key предназначен для браузера.
3. Примените через SQL Editor **по порядку**:
   - `supabase/migrations/202611270001_schema.sql`;
   - `supabase/migrations/202611270002_seed.sql`;
   - `supabase/migrations/202611290001_account_covers.sql`;
   - `supabase/migrations/202611290002_auth_guards.sql`;
   - `supabase/migrations/202611300001_usability.sql`;
   - `supabase/migrations/202611300002_multi_asset.sql` — один раз;
   - `supabase/migrations/202612080001_goal_preferences.sql` — один раз, выбор классов и цели сохраняются атомарно.
4. Первые две миграции — только для нового проекта. Для существующей схемы Arcwise сначала выполните читающий `supabase/DIAGNOSTICS.sql`, затем только ещё не применённые добавочные миграции от 29.11, 30.11 и 08.12.2026 по порядку. Они сохраняют данные и маркеры. Не используйте `db reset`, не удаляйте таблицы и не запускайте начальные миграции повторно. При несовпадении существующей схемы сначала разберите диагностику.
5. Перезапустите `npm.cmd run dev`, откройте `/register`, создайте аккаунт. При выключенном Confirm email возникает сессия. `bootstrap_demo_user()` одной транзакцией создаёт профиль, настройки, цели, анкету, счёт, операции, заметки и постоянный маркер.

Email в профиле read-only. Пароли хранит Supabase Auth. После удаления тестового счёта bootstrap и новый вход не создают его заново.

Вместо SQL Editor можно использовать CLI:

```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref YOUR_PROJECT_REF
npx.cmd supabase db push
```

Не применяйте миграции одновременно двумя способами без синхронизации истории миграций. Для начальной настройки выберите SQL Editor или CLI.

## 2. Edge Functions без Docker

Войдите и привяжите проект, если ещё не сделали этого:

```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref YOUR_PROJECT_REF
npx.cmd supabase functions deploy market-data --use-api --import-map supabase/functions/deno.json
npx.cmd supabase functions deploy assistant --use-api --import-map supabase/functions/deno.json
```

`--use-api` собирает функции на сервере без локального Docker. CLI упаковывает также общие `src/lib/finance.ts`, `src/lib/asset-finance.ts`, `src/lib/reference-quotes.ts`, вспомогательные модули и `src/types.ts`. Не переносите только один `index.ts` в редактор Dashboard.

В `supabase/config.toml` у обеих функций **`verify_jwt = true`**. Дополнительно обработчик вызывает `auth.getUser(accessToken)`. При 401 проверьте действующий пользовательский JWT в Authorization, publishable key в apikey и состояние сессии; не отключайте проверку JWT.

## 3. Серверные секреты

В Supabase Dashboard → Edge Functions → Secrets задайте:

| Переменная | Значение |
|---|---|
| `APP_ORIGINS` | `http://127.0.0.1:5173,http://localhost:5173,https://ВАШ_ФАКТИЧЕСКИЙ_WORKER.workers.dev`, без `/` в конце |
| `DEEPSEEK_API_KEY` | Ваш секретный ключ DeepSeek |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` |
| `DEEPSEEK_MODEL` | Модель по умолчанию `deepseek-flash`; пользователь выбирает одну из разрешённых моделей на странице ассистента |
| `DEEPSEEK_ALLOWED_MODELS` | Необязательно: `deepseek-flash,deepseek-v4-pro`. Чтобы отключить Pro, оставьте только `deepseek-flash`; сервер отклонит выбор отключённой модели без скрытой подмены |
| `AI_MAX_REQUESTS_PER_USER_PER_DAY` | `20` |
| `AI_GLOBAL_REQUESTS_PER_DAY` | `200` |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` и `SUPABASE_SERVICE_ROLE_KEY` предоставляет среда Supabase Edge Functions. Последний используется только сервером для кэша и квот после проверки сессии и владельца. Серверные ключи не добавляются в `.env.local`, `VITE_*`, frontend или git. Используйте Dashboard для ввода секретов, чтобы они не попали в историю терминала.

Без DeepSeek-ключа assistant возвращает 503 «AI ещё не подключён». Локальный ответ вызывается отдельной кнопкой и так подписывается. Ошибка настоящего API не подменяется демоответом.

## 4. Проверка облака

```powershell
npm.cmd run check:supabase
npm.cmd run test:cloud
```

Первая команда только читает настройки Auth. Вторая перед созданием пользователей проверяет, что Confirm email выключен. Помимо сценариев ниже она проверяет сохранение имени, целей и cover_id после выхода и входа из независимого клиента. По умолчанию функции не вызываются: для Edge-проверок после их развёртывания выполните `npm.cmd run test:cloud -- --integrations`.

Сценарий создаёт два технических Auth-аккаунта. Дополнительно проверяет новые типы счетов, дробные строки, изоляцию через представления, ЦФА/ПДС, повторный вход и конкурирующие продажи сверх остатка. Проверяет сессию, четыре одновременных bootstrap-вызова, один счёт/9 операций, изоляцию счетов/сообщений/дневника, отказ чужого RPC, идемпотентные операции, удаление последнего счёта и повторный вход. Пароли генерируются в памяти и не выводятся. После теста удалите перечисленных пользователей в Authentication → Users. Нужен только publishable key.

В двух независимых браузерах дополнительно проверьте:

- A и B имеют отдельные данные. Тема, профиль и цели A не меняют B.
- Пустой счёт → пополнение → покупка/продажа → повторный вход из другого браузера: данные сохранены.
- Удаление раннего пополнения, нужного для покупок, отклоняется без частичного изменения.
- Удаление последнего счёта и повторный вход оставляют список пустым.
- SBER, LQDT и облигация получают котировки; время цены отличается от времени загрузки. Проценты номинала переводятся в рубли, неизвестный НКД обозначается.
- С ключом и балансом приходит настоящий DeepSeek, история сохраняется; ошибка допускает повтор. Это платный вызов по тарифам провайдера.
- Дневник отправляется только с разрешением в настройках и отдельным подтверждением. Передаются до 6 подходящих записей, ссылки указывают только на переданные записи.

Прямой читающий тест ЦБ без Supabase: `npm.cmd run check:cbr`. Успех не подтверждает работу Edge Runtime; для этого нужен `test:cloud -- --integrations` после развёртывания `market-data`. API-ключ ЦБ не требуется.

## 5. Cloudflare Workers Static Assets

Текущая публикация использует GitHub `novikovka/Arcwise`, production branch **`main`**, root directory **`desktop`**, build command **`npm run build`**, deploy command **`npx wrangler deploy`** и Worker **`arcwise-web`**. Настройки источника находятся в Cloudflare → Workers & Pages → arcwise-web → Settings → Build. Изменения из рабочих веток сначала объединяются в `main`. При проверке новой публикации сравнивайте не только доступность URL, но и её код/экраны с ожидаемым коммитом.

После заполнения двух клиентских переменных:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npx.cmd wrangler login
npx.cmd wrangler deploy
```

`wrangler.jsonc` уже содержит `assets.directory = ./dist` и `not_found_handling = single-page-application`. При занятости имени измените `name`. Фактический HTTPS URL берётся из результата deployment; угаданный URL не является опубликованным сайтом. `npm.cmd run deploy` объединяет сборку и публикацию.

Для Cloudflare Dashboard с Git: build `npm run build`, deploy `npx wrangler deploy`, две `VITE_SUPABASE_*` переменные в build environment. Публикуется `dist`, а не исходная папка. Изменение `VITE_*` требует пересборки.

В `public/_headers` CSP разрешает стандартный `*.supabase.co`. Для собственного Supabase-домена добавьте его в `connect-src` и пересоберите.

## 6. Проверка публичного адреса

1. Supabase Authentication → URL Configuration: задайте Site URL и redirect URLs для фактического публичного origin и локальных адресов.
2. Добавьте фактический публичный origin в `APP_ORIGINS` без `/` в конце. При необходимости повторно разверните обе функции после изменения секретов.
3. В приватном окне откройте сайт, зарегистрируйтесь и проверьте один тестовый счёт, CRUD, тему и logout/login.
4. Откройте прямой `/portfolio` и обновите страницу. До входа — форма входа, после входа — портфель; Cloudflare 404 возникать не должен.
5. Проверьте MOEX и чат с публичного origin. При ошибке API не должно быть сообщения об успешной реальной интеграции.
6. Только после проверки запишите рабочий URL в README и отметьте облачные пункты `docs/VERIFICATION.md`.

## Правила реализации

Операции определяют остатки. Их RPC блокируют строку счёта и проверяют журнал по `occurred_at, created_at, id`. Create/update возвращают JSON одной операции; повтор create с тем же `client_request_id` возвращает сохранённую запись.

Удаление счёта каскадно удаляет только его операции и **связанные заметки**. Независимый дневник, другие счета, профиль и seed-маркер сохраняются. Клиент не может напрямую менять операции, маркер, справочник и квоты.

AI читает свои данные через RLS, получает готовую Decimal-сводку без имени/email/названий счетов. История — до 12 сообщений / 12 000 символов; ответ — до 700 токенов; timeout — 30 секунд. Каждая фактическая попытка расходует атомарную дневную квоту; завершённый запрос повторно её не расходует. Lease предотвращает сохранение запоздалого ответа поверх новой попытки.

## Официальные источники

- [Supabase: Authorization / verify_jwt](https://supabase.com/docs/guides/functions/auth-headers)
- [Supabase: getUser](https://supabase.com/docs/reference/javascript/auth-getuser)
- [Supabase CLI: deploy / use-api](https://supabase.com/docs/reference/cli/supabase-functions-deploy)
- [DeepSeek: модели / thinking.disabled](https://api-docs.deepseek.com/api/create-chat-completion/)
- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)

Источники сверены при реализации. Доступность сервисов проверяется отдельно на вашем проекте.
