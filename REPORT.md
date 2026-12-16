# REPORT

Заполняется по ходу работы и окончательно — в конце.

## Шаг 0. Что выяснено о проекте

- **Стек бота:** NestJS (TypeScript, ESM), Prisma + PostgreSQL, Redis (опционально), `@nestjs/schedule` (`@Cron`), `@nestjs/throttler`. Telegram Bot API через `server/src/telegram/bot-api.ts` (в т.ч. виджет-методы Bot API 10.4: `sendWidget`, `answerWidgetQuery`, `editMessageWidgetData`).
- **Настройки пользователя (`tgPrefs`):** JSON-поле `User.tgPrefs` в `server/prisma/schema.prisma`; разбор и значения по умолчанию — `TG_CATEGORIES` и `tgPrefsOf()` в `server/src/telegram/texts.ts`. Категории: `deals`, `offers`, `auctions`, `chat`, `interest`, `digest`, `favorites`, `account`. Правятся из бота (`shop.prefs`, `widget.ts` `nots`) и через `PATCH /telegram/prefs` (`telegram.ts`).
- **Миграции БД:** `server/prisma/migrations/<timestamp>_<name>/migration.sql`, применяются `npm --prefix server run db:migrate` (`prisma migrate deploy`). Последняя: `20261213090000_notification_delete`. Изменение `tgPrefs`-структуры миграции не требует (JSON); новые поля напоминаний — nullable-колонки.
- **Как запускаются проверки:**
  - сборка и типы: `npm --prefix server run build` (`prisma generate && nest build`)
  - тесты: `npm --prefix server test` (`tsx --test test/unit/*.test.ts`); есть интеграционные `test:int`
  - линтер: `npm --prefix server exec eslint src/telegram` (конфиг `server/eslint.config.mjs`)
  - виджет-исходники: `npm --prefix server run build:widgets`
- **Планировщик/очередь:** `@nestjs/schedule` + `@Cron` с Redis-локом `withJobLock` (`server/src/common/job-lock.ts`). Существующие задачи: `RequestsService.sweep` (`every 10 minutes` — авто-отмена запросов через 48 ч и автозавершение), `OffersService` (`every 10 minutes` — истечение предложений), `TelegramInterest.evening` (`0 21 * * *`, Europe/Minsk — вечерняя сводка), `TelegramInterest` — пинги интереса по событиям. Очередь BullMQ в коде не используется для этих задач; новые напоминания и сводка встраиваются в эти `@Cron`.
- **Где что лежит:**
  - вход/команды/callback-кнопки уведомлений: `telegram.ts`
  - классическое меню магазина: `shop.ts`
  - виджет-меню магазина: `widget.ts`, `widget-view.ts`, `widget-src.ts`, `widget-store.ts`
  - уведомления и клавиатуры: `notifier.ts`, `texts.ts`, `cards.ts`, `widget-notice.ts`
  - подбор: `swipe.ts`
  - сводка и пинги интереса: `interest.ts`
  - профиль бота и список команд: `profile.ts`
  - админ-доступ/ник владельца: `admin/access.ts` (`ownerUsername`), используется в `telegram.ts` (`claim`) и `widget.ts` (кнопка «Админка»).
- **Документ:** `docs/TELEGRAM-BOT-USER.md` (689 строк; в нём есть пустой раздел 4.7, упоминания админки и ника владельца — по плану уберутся в п. 16).

## 1. Коммиты и изменённые файлы

(будет заполнено)

## 2. Статус по пунктам 1–16

(будет заполнено)

## 3. Таблица паритета «классическое меню × виджет»

(будет заполнено в T14.1)

## 4. Новые переменные окружения и миграции

(будет заполнено)

## 5. Ручная проверка

(будет заполнено)

## 6. Что не проверено / в чём не уверен

(будет заполнено)
