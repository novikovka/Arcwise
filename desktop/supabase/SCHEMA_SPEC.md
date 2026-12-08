# Что Codex должен реализовать в миграциях

Создать SQL-файлы в supabase/migrations, документировать порядок применения.
Это постановка для реализации миграций; готовая база этим файлом не создаётся.

## Таблицы

- profiles: id FK auth.users, display_name, nickname, demo_seeded_at, demo_plan (base/plus), created_at.
- accounts: id, user_id, name, broker_label, account_type (broker/iis), is_demo, created_at.
- instruments: secid PK, title, asset_class, engine, market, board, currency, price_kind (rub/percent), face_value. Общий справочник, клиент только читает.
- operations: id, user_id, account_id, type, secid nullable, occurred_at, quantity nullable, price_rub nullable, amount_rub nullable, fee_rub numeric default 0, note, created_at, client_request_id.
- targets: user_id PK, stocks/bonds/funds/cash numeric, сумма 100.
- risk_profiles: user_id PK, answers jsonb, score, horizon, drawdown.
- diary_entries: id, user_id, operation_id nullable, secid nullable, body, tags, mood nullable, created_at, updated_at.
- conversations: id, user_id, title, created_at.
- messages: id, user_id, conversation_id, role (user/assistant), content, status, client_request_id, created_at.
- notifications: id, user_id, kind, subject_key, body, route, read_at, created_at. Уникальность события для защиты от дублей обновления.
- settings: user_id PK, theme, quote_refresh, allow_diary_context, mask_account_names, notification_rules jsonb.
- market_cache: secid, quote jsonb, fetched_at. Чтение разрешено вошедшим, записи только через server function.
- ai_usage: user_id, utc_day, count. Публичный клиент не изменяет. Также глобальный счётчик на день.

## Доступ

Для пользовательских таблиц SELECT/INSERT/UPDATE/DELETE ограничены owner = auth.uid(), TO authenticated.
Для операций и сообщений проверять владельца родителя. Ввести составные ограничения FK либо эквивалентную серверную валидацию.
Не давать клиенту менять demo_seeded_at, ai_usage или справочник.
Пароли принадлежат Supabase Auth.
Таблицы с отсутствующими RLS-политиками не должны открывать чужие строки.
Пользовательские RPC устанавливают владельца из сессии и не принимают доверенный user_id из клиента.

## RPC

1. bootstrap_demo_user() — профиль, seed и настройки, атомарность и идемпотентность из docs/DATA.md.
2. create/update/delete_operation — блокировка строки счёта, проверка владения, расчёт и проверка последующего журнала перед commit.
3. delete_account — подтверждение в UI, атомарное удаление своего счёта и операций; заметки к удалённым операциям удалить либо превратить в независимые с явным сохранением исходного текста, выбрать и документировать один вариант.
4. consume_ai_quota — атомарный лимит на пользователя и на приложение, без возможности пользовательской правки.

Для изменяющих RPC, где требуются SECURITY DEFINER, использовать закрытый search_path, схему-qualified имена, проверки auth.uid(), REVOKE execute FROM public/anon и явный GRANT TO authenticated. Возвратить только данные текущего пользователя.
У create_operation уникальный (user_id,client_request_id) защищает от дубля при повторе сети.
Сервер возвращает сохранённую запись на повтор с тем же idempotency key.

## Edge Functions

market-data: сессия, проверенные secids, фиксированный источник ISS, общий cache, нормализованный JSON.
assistant: сессия, проверка владения диалогом, quota, собственная сводка из базы, DeepSeek secret.
Для пользовательского доступа проверять JWT внутри обработчика официальным способом Supabase.
CORS обрабатывает OPTIONS, локальный origin и публичный origin из APP_ORIGINS.
При 401 исправить токен и verify settings по актуальной документации; не отключать проверку ради исчезновения ошибки.


## Добавочное UX-обновление 30.11.2026

`202611300001_usability.sql` расширяет cover_id до девяти вариантов, добавляет operations.mood, settings.assistant_model, messages.model_id, ai_requests.model_id и instruments.risk_facts. Настроение синхронизируется с diary_entries внутри RPC и той же транзакции. bind_ai_request_model доступна только service_role, проверяет lease и не позволяет изменить модель повтора запроса. finish_ai_request сохраняет её в ответе. Клиент не может записывать справочник risk_facts. Старые строки и seed-маркеры сохраняются.


## Дополнение 30.11.2026 — новые классы активов

Смарт-счёт означает ЦФА Т-Инвестиций. Валюта учитывается в единицах, металлы — в граммах, ПДС — фактическими денежными потоками. Старый журнал биржевых бумаг сохраняется. Таблицы, RPC, RLS, точность, источники оценок и правила консолидации описаны в [MULTI_ASSET.md](../docs/MULTI_ASSET.md). Добавочная миграция: `202611300002_multi_asset.sql`. Цели дополнены классами currency/metals/pds/dfa с исходной долей 0; сумма восьми классов равна 100.


## Дополнение 08.12.2026 — классы целей

Миграция `202612080001_goal_preferences.sql` сохраняет старые цели и добавляет settings.goal_classes со значением всех восьми классов. Клиент не может менять этот столбец напрямую. RPC save_goal_preferences проверяет auth.uid(), блокирует свои settings/targets и сохраняет выбор вместе с целью в одной транзакции. Набор непустой, скрытые цели нулевые, сумма равна 100. Ошибка откатывает обе строки. Guard targets не разрешает старому клиенту присвоить скрытому классу ненулевую цель. Обычная запись темы/приватности не затрагивает goal_classes.
