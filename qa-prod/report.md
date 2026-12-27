# ichiba.by · Проверка продакшена

[Реестр 282 пунктов](checklist.csv) · [Исходный план](../docs/ichiba-QA.md)

Прогон частичный. В 126 пунктах выполнена часть действий, в 51 открыт только экран. Для 43 не было условий или нужной роли, ещё 62 не проверены. Ни один составной пункт не отмечен как полностью пройденный на всех устройствах. Успешные отдельные цепочки перечислены ниже.

## Как смотреть

В проекте оставлены 59 кадров, на которые ссылается отчёт. Полная галерея из 927 снимков доступна в истории Git в коммите [dd30027](https://github.com/ChunChunMaruOfficial/ichiba/tree/dd3002793349e67c89d831b44ad4f3bc41c15b56/qa-prod). Чтобы открыть её локально, выполните из корня проекта и распакуйте архив в отдельную папку.

```sh
git archive --format=zip --output=../ichiba-qa-dd30027.zip dd3002793349e67c89d831b44ad4f3bc41c15b56 qa-prod docs/ichiba-QA.md
```

Откройте файл `qa-prod/index.html` из архива. Там есть 105 исходных кадров и 822 дополнительных снимка с ПК (1920×1080) и мобильного Chromium (390×844). Номера кадров не совпадают с номерами плана. CSV считает совпадения по пути, поэтому редиректы и переходы между вкладками могут дать ноль или показать только исходный кадр. На снимках возможны состояния загрузки. Визуальная проверка каждого кадра остаётся за владельцем.

## Что удалось воспроизвести

| Сценарий | Результат | Кадры |
|---|---|---|
| Покупатель отменяет, продавец отказывает | Отдельные запросы №20 и №19 перешли в CANCELLED и DECLINED | [cancelled-end](evidence/cancelled-end.png) [declined-end](evidence/declined-end.png) |
| Встреча №22 | Продавец отметил передачу, покупатель подтвердил с телефона. COMPLETED и запрос оценки в чате | [handed-end](evidence/handed-end.png) [received-end](evidence/received-end.png) |
| Отправка №21 | Проверено пустое поле трека. С тестовым номером статус изменился на IN_TRANSIT | [tracking-empty](evidence/tracking-empty.png) [track-end](evidence/track-end.png) |
| Возврат №16 | Запрос и отзыв покупателем | [ret0-after](evidence/ret0-after.png) [withdraw-after](evidence/withdraw-after.png) |
| Возврат №17 | Отклонение продавцом | [ret1-after](evidence/ret1-after.png) [decline-return-after](evidence/decline-return-after.png) |
| Возврат №18 | Согласование, обратный трек, подтверждение получения. Без движения денег | [approve-after](evidence/approve-after.png) [backtrack-after](evidence/backtrack-after.png) [arrived-after](evidence/arrived-after.png) [return-end](evidence/return-end.png) |
| Отправления | Фильтр в пути, выбор страницы и печатный вид | [post-active](evidence/post-active.png) [post-check](evidence/post-check.png) [print-layout](evidence/print-layout.png) |
| Чат | Тестовое сообщение у собеседника, меню сообщения, вложения и форма проблемы | [sent-msg](evidence/sent-msg.png) [mobile-thread](evidence/mobile-thread.png) [message-menu-true](evidence/message-menu-true.png) [attachment-true](evidence/attachment-true.png) [phone-dispute](evidence/phone-dispute.png) |
| Гостевая корзина | При переключении двух позиций сумма прошла 320 → 120 → кнопка покупки скрыта → 200 → 320 BYN | [gm-full](evidence/gm-full.png) [gm-check0-false](evidence/gm-check0-false.png) [gm-check1-false](evidence/gm-check1-false.png) [gm-check0-true](evidence/gm-check0-true.png) [gm-check1-true](evidence/gm-check1-true.png) |
| Два продавца | Три товара на 475 BYN. Открыты оба заказа, комментарий, переход назад, заполнение адреса и сводка. Корзина подготовлена заранее | [mo-comment](evidence/mo-comment.png) [mo-order-b-delivery](evidence/mo-order-b-delivery.png) [mo-order-return](evidence/mo-order-return.png) [phone-filled](evidence/phone-filled.png) [phone-summary](evidence/phone-summary.png) |
| Таблица размеров | На товаре 100000237 три раза подряд открылась и закрылась свайпом. На ПК повторено через Escape | [t-chart0](evidence/t-chart0.png) [t-closed0](evidence/t-closed0.png) [t-chart1](evidence/t-chart1.png) [t-closed1](evidence/t-closed1.png) [t-chart2](evidence/t-chart2.png) [t-closed2](evidence/t-closed2.png) |
| Аукцион | На скрытой вещи выбраны сроки 1, 7 и 3 дня. Введены шаг, резерв и выкуп. Без публикации | [t-auction-1](evidence/t-auction-1.png) [t-auction-7](evidence/t-auction-7.png) [t-auction-3](evidence/t-auction-3.png) [t-auction-filled](evidence/t-auction-filled.png) |
| Настройки бренда | Пресеты 3/5/7, порог 285 BYN, ручная ступень, сохранение и сброс | [tiers-saved](evidence/tiers-saved.png) [max-saved](evidence/max-saved.png) [reset-terms](evidence/reset-terms.png) |
| Фильтры | Джинсы, женское, чёрный, обратный и равный диапазоны цен, применение и очистка | [touch-black](evidence/touch-black.png) [touch-result](evidence/touch-result.png) [touch-reset](evidence/touch-reset.png) |
| Гардероб и настройки | Список, сортировка, сохранение профиля, адреса, размеров, смена вида карточек | [t-list](evidence/t-list.png) [t-sort](evidence/t-sort.png) [profile-reload](evidence/profile-reload.png) [address-saved](evidence/address-saved.png) [mobx-sizes](evidence/mobx-sizes.png) [mini-feed](evidence/mini-feed.png) [detailed-feed](evidence/detailed-feed.png) |

## Что стоит посмотреть в первую очередь

1. В №22 нажатия «Передано» и «Я получил вещь» сразу изменили состояние. Дополнительного подтверждения и видимой отмены не было. Риск случайно закрыть сделку. Сравните [handed-before](evidence/handed-before.png) и [handed-end](evidence/handed-end.png), затем [received-before](evidence/received-before.png) и [received-end](evidence/received-end.png).
2. После отзыва или отказа по возврату повторная заявка в проверенном состоянии не показана. Если покупатель ошибся, дальнейший путь неочевиден. Смотрите [dt-withdrawn](evidence/dt-withdrawn.png) и [dt-refused](evidence/dt-refused.png). Это наблюдение об интерфейсе, бизнес-правило требуется уточнить.
3. Два прямых адреса статей в плане ответили 404. В репозитории обе статьи помечены черновиками. Также 404 получены для закрытого профиля, страницы автора без публикаций и прямой ссылки редактирования черновика. Через собственный кабинет форма скрытой вещи открылась. Эти ответы не классифицированы как дефекты.

## Границы

Состояния восьми сделок подготовлены на сервере. Переходы проверялись из браузера. Нет полного цикла от публикации до расчёта за заказ. На момент проверки не было активных аукционов. Ставки, автопродление и победитель не проверены. Нет проверки реальных почтовых операторов, платежей, SMS, внешнего входа, Telegram Mini App, админских очередей или физического iPhone. Полный перечень оставшихся действий в CSV.

Шесть тестовых аккаунтов, десять вещей, восемь сделок, восемь чатов и связанные записи тестовой активности удалены. Контрольные счётчики по тестовой группе после транзакции нулевые. Публичные объявления и настоящие отправления не создавались. Общие агрегаты посещаемости и системные логи не менялись вручную. Код сайта и деплой не затронуты.
