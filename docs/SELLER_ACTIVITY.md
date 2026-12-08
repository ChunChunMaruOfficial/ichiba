# Аудит продавцов

## Принцип

Клиент в логировании не участвует: браузер лишь выполняет обычные запросы к API, никаких отдельных «логирующих» вызовов у него нет. Запись события происходит на сервере двумя путями:

1. **Триггер БД** `activity_capture` (миграция `20261202090000_seller_activity_log`, уточнена в `20261208090000_activity_meaningful`): при INSERT/UPDATE/DELETE рабочих таблиц он пишет строку в промежуточную таблицу `activity_inbox`. Контекст (кто из запроса, источник) передаётся сервером через SQL-тег Prisma, при откате транзакции отбрасывается и событие.
2. **Сервисные события** `recordActivity()` / `ActivityLogService.log()` там, где намерение знает только код (принятый оффер, заявка бренда, вход и выход, команды бота).

Каждый вид события имеет своё человеческое имя (`AuditAction`, словари — `server/src/activity/messages.ts` для уведомлений, `server/src/telegram/admin/activity-labels.ts` и `client/src/app/admin/log/page.tsx` для журнала). Безликая ветка «выполнил действие <operation>» удалена: **что нельзя описать по-русски одним предложением — не логируется вовсе**. Старые строки такого вида остаются в истории: в журнале и боте к ним подставляется расшифровка из `metadata.operation` (например `shopsource.update` → «изменение · источник магазина»).

Группы уведомлений настраиваются в боте: вещи, цены, продажи/сделки, предложения/аукционы, интерес покупателей (избранное, корзина, подписки, отзывы, чат), профили/жалобы/заявки.

## Покрытие

Публичные пути начинаются с `/api`. Строка события содержит снимок названия и продавца, источник и изменившиеся значения. У таблицы объявлений триггер читает фактические `OLD` и `NEW`. Это охватывает каждую строку массовой операции, включая прямой SQL. При откате транзакции отменяются и события в промежуточной таблице. Рабочий процесс переносит их в журнал пакетами. Для входа, выхода, действий в боте и дополнительных событий сервис запускает запись асинхронно и пишет ошибку в логгер.

Отдельные таблицы получили свои события вместо общего fallback: ставки и автоставки (`bid_placed`, `autobid_set/removed`), избранное и корзина (`favorited/unfavorited`, `cart_added/removed`), подписки (`followed/unfollowed`), подборки, отзывы (`review_created/updated/reply`), правки и удаления сообщений чата, реакции и закрепления, жалобы (`report_filed`), обращения (`complaint_created`), статьи журнала (`journal_submitted/article_edited`), вопросы ассистенту (`assistant_asked`, с выдержкой вопроса), пауза/возобновление импорта канала или магазина (`import_toggled`). Каскадные удаления БД (вместе с вещью или аккаунтом) событиями не считаются. Резерв под сделку получает свой вид `listing_reserved`. Открытие страниц уведомлений, состав образов (обновляется целиком) и служебные таблицы не логируются.


| Вход | Что фиксируется |
|---|---|
| `POST /listings`, `PATCH /listings/:id`, `DELETE /listings/:id` | Черновик, поля карточки, цена, доступные размеры, мягкое удаление |
| `POST /listings/:id/{publish,schedule,bump,hide,sold}`, `DELETE /listings/:id/schedule` | Публикация, планирование и отмена, поднятие, снятие, продажа |
| Привязка Photo и Video при создании и редактировании | Добавление и снятие медиа, порядок, обложка. Загрузка временного файла сама по себе не добавляет фото к товару |
| `POST /assistant/messages`, `POST /assistant/press` | Изменение цен, видимости, поднятие нескольких товаров и отмена с изменениями по каждой строке |
| `POST /telegram/webhook` | Сообщения, команды, обычные и виджетные кнопки. Фактическое изменение карточки получает тот же идентификатор операции Telegram |
| TG-импорт, импорт магазинов, стартовые ручные подборки | Создание, обновление, снятие, удаление, изменение размеров, фотографий, владельца и категории рынка. `PATCH /admin/imports/tg/:channel` и `PATCH /admin/imports/shops/:key` управляют запуском источников |
| `/requests`, `/requests/:id/*`, `/offers/:id/*`, `/offers/likers/:listingId`, `/auctions/:id/*`, `/admin/disputes/:id/resolve` | События сделок, торг и предложения, резервирование, возврат, продажа. Изменение чужого товара покупателем учитывается как системное изменение товара |
| `/admin/listings/:id/{market,block,unblock}`, `/admin/users/:id/{block,unblock,hide-listings,show-listings}`, `/admin/brand-applications/*`, `/admin/db/:table` | Индивидуальные и массовые изменения, в том числе реклассификация товара. Технические счётчики просмотров, избранного и SEO не считаются редактированием карточки |
| `DELETE /users/me`, `DELETE /admin/users/:id`, плановые публикации, окончание аукционов, пересмотр модерации | Изменения затронутых карточек и привязок медиа |
| `/auth/*`, `PATCH /users/me`, `/telegram/link`, `/telegram/prefs`, привязка и отвязка в боте | Успешный вход/выход продавца, фактические изменения профиля, настроек и состояния подключения |
| `POST /threads/:id/messages` и другие действия в переписке | Ответ продавца, изменение сообщения, реакции и закрепления. В журнал не передаются текст, координаты, содержимое вложений |

Сайт распознаётся по сессионной cookie, авторизованный API-клиент — по Bearer. Продавец для событий входа и бота определяется по наличию объявлений или допуску бренда/магазина. В отчётах активность продавцов считается без системных изменений. История, перенесённая из прежнего журнала, помечена `metadata.legacy`. Прежние строки без снимков используют доступные данные для отображения.

## Деплой на VPS

Сначала опубликуйте изменения в ветке, которую получает сервер. Сохраните резервную копию БД перед миграцией. При имеющихся локальных правках (включая Caddyfile) выполните:

```sh
cd /opt/ichiba && git stash && git pull && git stash pop
```

Если рабочая копия чистая, достаточно `git pull`. Если применение stash сообщит о конфликте, сохраните локальные директивы Caddyfile при объединении, затем проверьте `git diff -- deploy/Caddyfile` перед сборкой. В `deploy/.env.server` задайте `ADMIN_TELEGRAM_CHAT_ID` и проверьте `TELEGRAM_BOT_TOKEN`. Для отдельного админ-бота укажите его `TELEGRAM_ADMIN_BOT_TOKEN` и публичный `TELEGRAM_ADMIN_WEBHOOK_URL=https://ваш-домен/api/telegram/admin-webhook`. Основной webhook остаётся на `/api/telegram/webhook`.

```sh
cd deploy && docker compose up -d --build
docker compose ps
docker compose logs --tail=80 server
curl -fsS http://127.0.0.1:4000/health
```

Сервер применяет миграцию перед стартом. Откройте `/admin` в привязанном личном чате, затем `/today` и `/activity`. Измените цену тестового объявления один раз, проверьте старую и новую цены в журнале и сообщение после окна агрегации. Повторное сохранение той же цены не создаёт новую запись об изменении цены.

## Файлы реализации

Пути указаны от корня репозитория.

- Окружение и документация — `README.md`, `docs/SELLER_ACTIVITY.md`, `deploy/env.server.example`, `server/.env.example`.
- Клиент — `client/src/app/terms/page.tsx`, `client/src/app/admin/log/page.tsx`.
- База и зависимости — `server/package.json`, `server/package-lock.json`, `server/prisma/schema.prisma`, `server/prisma/migrations/20261202090000_seller_activity_log/migration.sql` и `down.sql` в той же директории.
- Журнал — `server/src/activity/` содержит изменённые `activity.ts`, `admin-activity.controller.ts` и новые `activity-log.service.ts`, `activity.interceptor.ts`, `bot-input.ts`, `commands.ts`, `context.ts`, `messages.ts`.
- Подключение и доменные сервисы — `server/src/app.module.ts`, `server/src/prisma/prisma.service.ts`, `server/src/maintenance/maintenance.ts`, `server/src/moderation/admin-data.ts`, `server/src/chat/chat.ts`, `server/src/users/users.service.ts`, `server/src/listings/listings.service.ts`, `server/src/requests/requests.service.ts`, `server/src/assistant/assistant.service.ts`, `server/src/assistant/tools/listings.ts`, `server/src/assistant/tools/price.ts`.
- Telegram — `server/src/telegram/telegram.ts`, `server/src/telegram/widget.ts`, `server/src/telegram/admin/activity-labels.ts`, `server/src/telegram/admin/admin-bot.ts`, `server/src/telegram/admin/log-notifier.ts`, `server/src/telegram/admin/notify.ts`.
- Тесты — `server/test/unit/seller-activity.test.ts`, `server/test/int/seller-activity.test.ts`, `server/_e2e-telegram-widget.mjs` (очистка тестовых событий).
