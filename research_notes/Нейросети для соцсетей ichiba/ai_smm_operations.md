# Нейросети для операционной части SMM (не написание постов): что реально в 2025–2026 для ichiba

Дата сбора: 2026-11-05. Цены и функции датированы по дате источника. Где источник — вендор или агрегатор, это помечено как «заявление вендора» / «агрегатор». Поиск шёл через WebSearch/WebFetch (сводки поисковика); первоисточники открыты только там, где указан WebFetch-уровень детализации (Meta dev docs, TechWyse, Rework, Telegram Bot API).

## 1. Комьюнити-менеджмент: ИИ-ответы на комментарии и директ (Meta, партнёры Meta, Telegram-боты), модерация, правила Meta

### Takeaway
Самый сильный новый игрок — собственный агент Meta (Meta Business Agent, глобальный запуск 3 июня 2026, бесплатно «пока», дальше подписка); сторонние Meta-партнёры (ManyChat и др.) для Беларуси рискованны из-за санкционного комплаенса. Для Telegram у ichiba уже есть всё нужное: Bot API с Business-подключением позволяет LLM-боту отвечать покупателям от имени аккаунта. Правила Meta: отвечать только на входящие, 24-часовое окно, раскрывать автоматизацию там, где это требует закон.

### Cited Findings
**Meta (нативно)**
- Meta Business Agent: глобальная доступность объявлена 3 июня 2026 на конференции Conversations (Лондон); каналы WhatsApp, Messenger, Instagram; обрабатывает входящие вопросы, рекомендует товары, бронирует, квалифицирует лидов, закрывает продажи, работает 24/7 «на местном языке» и подстраивается под тон бизнеса — [TechWyse, 4.06.2026](https://www.techwyse.com/news/platform-updates/meta-business-agent-global-launch-whatsapp-instagram)
- Цена: бесплатно на старте, платная подписка «в ближайшие месяцы»; крупный бизнес — оплата по токенам, малый — в составе тарифов WhatsApp Business Premium; конкретных цен нет — [TechWyse](https://www.techwyse.com/news/platform-updates/meta-business-agent-global-launch-whatsapp-instagram)
- Meta заявляет >1 млн бизнесов, уже использующих агента в WhatsApp и Messenger (заявление Meta); есть эскалация живому сотруднику в точке, которую задаёт бизнес; «утренняя сводка ночных диалогов» — ограниченный тест с вейтлистом; в планах (не на запуске): маркет-ресёрч, конкурентная разведка — [TechWyse](https://www.techwyse.com/news/platform-updates/meta-business-agent-global-launch-whatsapp-instagram)
- Предыстория: в марте 2025 Meta запустила бесплатный пилот ИИ-агента для SMB с вейтлистом; тесты шли в Индии и Мексике (по сводке поиска) — [CX Today](https://www.cxtoday.com/?p=68282); [Entrepreneur ME](https://mena.entrepreneur.com/business-news/meta-unveils-ai-powered-business-agent-to-automate-customer-engagement-across-whatsapp-messenger-and-instagram)
- Нативный Meta Business Suite: общий инбокс, простые автоответы в директ, быстрые ответы по ключевым словам; вендорские обзоры советуют начинать с бесплатных автоматизаций Meta и докупать платный инструмент для comment-to-DM — [обзор инструментов DM-автоматизации](https://sagnikbhattacharya.com/blog/instagram-dm-automation-tools-compared)

**Правила Meta для автоматизации директа (официальные доки)**
- Писать пользователю можно только после того, как он написал первым; стандартное окно — 24 часа; после клика по Click-to-Direct рекламе окно до 7 дней; для ответа живым оператором есть отдельное 7-дневное окно Human Agent — [Meta Instagram Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Нужен профессиональный аккаунт Instagram, права `instagram_business_basic` + `instagram_business_manage_messages`; Standard Access — для своих аккаунтов, Advanced Access — для чужих (т.е. для своего аккаунта ichiba не нужен App Review уровня Advanced); групповые чаты не поддерживаются — [Meta docs](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Где этого требует закон, автоматизированный чат обязан раскрывать, что отвечает автомат: в начале треда, после долгой паузы и при переходе от человека к автомату; отдельно упомянуты Калифорния и Германия; Meta рекомендует раскрывать и без требования закона; передача диалога между ботом и инбоксом — Handover Protocol — [Meta docs](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Запрещено (вендорский блог, без ссылок на Meta): непрошеные промо-DM не-подписчикам, сообщения вне 24-ч окна, массовые рассылки, «выдача себя за человека без раскрытия» — [dev.to / AppBrewers](https://dev.to/david_friedman_c2808375c1/instagram-dm-automation-in-2026-what-meta-allows-and-what-gets-you-banned-49c5)
- WhatsApp Business API: с 15.01.2026 запрещены «универсальные» ИИ-чат-боты (ChatGPT, Perplexity, Copilot и т.п.); боты поддержки конкретного бизнеса не затронуты — [TechCrunch, 18.10.2025](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform/); [respond.io](https://respond.io/blog/whatsapp-general-purpose-chatbots-ban)

**Сторонние Meta-партнёры и Беларусь**
- ManyChat: официально с 1.08.2024 геоблок России и деактивация аккаунтов «связанных с Россией»; пользователь на форуме ManyChat пересказывает письмо о блокировке как «affiliated with Russia or Belarus» (свидетельство пользователя, не официальное заявление по Беларуси) — [ManyChat Community](https://community.manychat.com/general-q-a-43/restrictions-for-users-in-russia-2670); [ManyChat Community 2](https://community.manychat.com/general-q-a-43/what-restrictions-will-the-service-impose-on-users-from-russia-2728)
- Отзыв пострадавшего: потерял контакты, автоматизации и материалы, удаление без предупреждения — [Product Hunt](https://www.producthunt.com/@valery_alexeev/reviews)
- ManyChat Pro ≈ $39/мес, ИИ-ответы по заполненной базе знаний; CreatorFlow — бесплатный план на 1 аккаунт и 500 DM/мес (вендорский обзор, 2025–2026) — [sagnikbhattacharya.com](https://sagnikbhattacharya.com/blog/instagram-dm-automation-tools-compared)
- SendPulse: приостановил новые продажи в России, старые пользователи РФ работают без поддержки (май 2024); официального статуса для Беларуси не найдено — [SendPulse press statement](https://sendpulse.com/blog/press-statement)
- Прецеденты ухода SaaS из Беларуси по санкциям США: Fibery закрыл доступ для BY и RU; Skrill блокирует аккаунты белорусов — [dev.by: Fibery](https://devby.io/ru/news/fibery-12-sept); [dev.by: Skrill](https://devby.io/news/eschyo-odin-platyozhnyi-servis-nachal-blokirovat-belarusov)
- Vista Social: автоответы на комментарии и DM (единственная из 13 проверенных платформ с автономным engagement), от $79/мес; DM-автоматизация со сбором лидов — $149/мес; нужны заранее заданные правила эскалации — [Rework, 17.08.2026](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)
- Sprout Social: ИИ-черновики ответов только на тарифе Advanced $399/место/мес; сам вендор говорит, что для клиентских коммуникаций нужен человеческий контроль; Sprinklr — автономная модерация комментариев к рекламе и care, цена по запросу — [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)

**Telegram**
- Telegram Business: бот создаётся в @BotFather, включается Business Mode, затем Настройки → Telegram Business → Чат-боты; можно ограничить список чатов; бот отвечает от имени аккаунта только в чатах, активных за последние 24 часа; ответы бота помечены его именем только для владельца, собеседник пометку не видит; SendPulse советует выключать встроенные бизнес-автоответы, чтобы не конфликтовали — [SendPulse KB](https://sendpulse.com/en/knowledge-base/chatbot/telegram/telegram-business); [FlowXO](https://support.flowxo.com/article/337-telegram-business-bots)
- Bot API: события `business_connection` и `business_message`, поле `sender_business_bot`; текущая версия Bot API 10.3 от 24.08.2026 (10.1–10.3: Rich Messages, ephemeral messages, Communities) — [Telegram Bot API](https://core.telegram.org/bots/api)

### Inferences
- Для ichiba (уже есть свой бэкенд, каталог и Telegram-бот) самый дешёвый и не зависящий от санкций путь — свой LLM-агент: Telegram (бот + Business-подключение к личному аккаунту основателя) и Instagram DM через официальный Messaging API на своём приложении Meta (Standard Access для собственного аккаунта). Ответы опираются на каталог (наличие, размер, цена, ссылка на товар) — то, что универсальный SaaS не знает.
- Meta Business Agent — главный кандидат «из коробки» для Instagram DM, пока бесплатен, но: русский язык явно не подтверждён, страна не подтверждена, после перехода на подписку цена неизвестна, а данные каталога ichiba туда не подключить без интеграций уровня Shopify/Zendesk. Стоит проверить в Business Suite аккаунта ichiba, предлагается ли агент.
- ManyChat и похожие западные Meta-партнёры для белорусского юрлица/ФЛ — риск внезапной деактивации с потерей подписчиков и сценариев; если пользоваться, то не хранить в них единственную копию базы.
- Автоответы обязаны раскрывать, что отвечает бот (минимум — в начале диалога), и сразу давать путь к человеку.

### Gaps
- Не найдено официального списка стран и языков Meta Business Agent; доступность в Беларуси и качество русского не подтверждены. Первоисточник Meta (about.fb.com) не открыт — данные из пересказа TechWyse.
- Отвечает ли Meta Business Agent на публичные комментарии (а не только DM) — в источнике не сказано.
- Официальные лимиты private replies на комментарии (срок, одно сообщение на комментарий) и rate limits Messaging API не нашлись на открытой странице Meta.
- Официальная позиция Chatfuel, SendPulse, Wati, Respond.io по Беларуси не найдена.
- Отмена требования Telegram Premium для бизнес-ботов с 8.05.2026 упоминается в одном из найденных гайдов (Smart Sender / LeeLoo docs: [1](https://smartsendereu.atlassian.net/wiki/spaces/docsru/pages/1954938950/Telegram+Business+Accounts), [2](https://leelooai.atlassian.net/wiki/spaces/DOC/pages/4073390094/Telegram+Business+connection)), в документации Telegram не подтверждено.
- Инструменты модерации/антиспама комментариев для Instagram/Telegram конкретно не исследованы (кроме Sprinklr).

## 2. Планирование и отложенный постинг с ИИ (западные и русскоязычные сервисы)

### Takeaway
Почти все планировщики в 2026 — «ассистенты»: ИИ пишет/переписывает подпись и подсказывает время, а публикует человек по календарю. Дешёвые западные варианты — Buffer (бесплатно/от $5 за канал), Metricool (бесплатно на 1 бренд, от ~$22–25), но оплата белорусской картой не гарантирована. Русскоязычный SMMplanner (ИИ-ассистент на GPT-4o-mini, «AI SMM-щик») — от ~750 ₽/мес, но поддержку Instagram/Threads и оплату из Беларуси надо проверять.

### Cited Findings
| Сервис | ИИ-функции | Цена (дата источника) | Источник |
|---|---|---|---|
| Buffer | AI Assistant: переписывание, тон, подсказки ответов; только текст, автономных действий нет | Free (3 канала); Essentials $5/канал/мес (08.2026) | [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026) |
| Metricool | помощь с подписями; ИИ-рекомендация времени публикации (Advanced/Custom) | Free: 1 бренд, 20 постов/мес, 30 дн. аналитики, AI-ассистент, Metricool MCP (офиц. справка); Starter $25 / 10 брендов $45 / Advanced $67 (CostBench, 08.2026); другой гайд (05.2026): Starter $22, Advanced $54 | [Metricool Help](https://help.metricool.com/plans-add-ons-and-api-access-explained-xux1u); [CostBench](https://costbench.com/software/social-media-management/metricool/); [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026) |
| Metricool доп. | Advanced Analytics: от 10€/12$ (Starter) и 30€/36$ (Advanced) в мес; X — платный аддон (Rework: $10/мес за аккаунт) | — | [Metricool Help](https://help.metricool.com/plans-add-ons-and-api-access-explained-xux1u) |
| Hootsuite | Wisdom AI: черновики, время, прогноз трендов; публикует человек | Standard $99/польз./мес (годовая оплата), до 10 аккаунтов | [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026) |
| Later | Caption Writer, идеи под сетку; AI-кредиты ≤100/мес даже на топ-тарифе | Starter $18.75/мес (годовая); нет вечного free | [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026) |
| Publer | Genie AI: генерация/переписывание подписей | Free; от $5/аккаунт/мес | [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026) |
| Ocoya | мультиязычный текст и картинки из URL или товарного фида, затем планирование | $15/мес ($12 при годовой) | [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026) |
| Lately | нарезка длинного контента в посты по вашим лучшим постам | $19/мес (только черновики); Growth $239; «100% автоматизация» только Enterprise | [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026) |
| Predis.ai | генерирует месяц контента по бренд-киту и публикует; ревью по умолчанию ВЫКЛЮЧЕНО | Core $19/мес ($230/год); автопостинг — Rise $40/мес; агрегаторы дают и $32/$79 — расхождение | [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026); [Capterra](https://www.capterra.com/p/231932/Predisai/pricing/) |
| SMMplanner (RU) | ChatGPT в форме поста + раздел «AI ассистент» (GPT-4o-mini): посты, сторис, контент-планы; «AI SMM-щик» генерирует посты по заданному контексту и сразу ставит в расписание; «Холст» удаляет фон | ИИ с тарифа «Профи»: 750 ₽/мес или 9000 ₽/год; «Бизнес» 1875 ₽/мес; пробный 7 дней (дата статьи не указана) | [Bitrix24 журнал](https://www.bitrix24.ru/journal/nejroseti-dlya-smm); [SMMplanner блог](https://smmplanner.com/blog/ai-assistient-i-ai-smm-shchik-v-smmplanner-duet-kotoryi-ekonomit-vriemia/); [SMMplanner: 2026 – год нейросетей](https://smmplanner.com/blog/nieirosieti-v-smm-uchimsia-avtomatizirovat-vsio/amp/) |

- Начальный тариф SMMplanner — публикации в 5 соцсетей, 1 участник (по пересказу поиска) — [Bitrix24](https://www.bitrix24.ru/journal/nejroseti-dlya-smm)
- Обзор 13 платформ: «автопилотные» бренды не равны автономии (пример — Postwise) — [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)

### Inferences
- Для соло-основателя планировщик ценен прежде всего как «одно окно» и очередь публикаций, ИИ в нём вторичен (тексты уже пишутся Claude-скиллами). Минимальный набор: Buffer free или Metricool free (лимит 20 постов/мес на бесплатном может не хватить) — либо вовсе свой планировщик на бэкенде ichiba (см. раздел 5), раз публикация через API Instagram и Telegram и так доступна.
- Русскоязычные сервисы (SMMplanner и др.) снимают проблему оплаты белорусской картой с высокой вероятностью (рубли, СНГ-платёжки), но их ИИ — тот же генератор текста, который у основателя уже есть.

### Gaps
- Postmypost, Amplifr, Onlypult: актуальные ИИ-функции, цены и оплата из Беларуси не найдены (поиск дал нерелевант). Сайт SMMplanner не открылся (ECONNREFUSED), поэтому цены SMMplanner — из пересказа Bitrix24 без даты.
- Работает ли оплата Buffer/Metricool/Later белорусскими картами — прямых подтверждений не найдено (материалы про оплату зарубежных сервисов в основном о РФ: [vc.ru](https://vc.ru/2789933), [dtf.ru](https://dtf.ru/howto/3748346-oplata-chat-gpt-v-rossii-i-belarusi)).
- Поддержка Threads и TikTok в каждом планировщике не проверялась; русский интерфейс у Metricool/Buffer не проверялся.

## 3. Аналитика и отчётность с ИИ (лучшее время, конкуренты, тренды; Telegram и TikTok)

### Takeaway
«ИИ-аналитика» в массовых инструментах — это в основном подсказка времени публикации и сводки; глубокого ИИ-анализа нет. Для СНГ-реалий (Instagram + Telegram + TikTok на русском) базовые инструменты — LiveDune (от ~1900 ₽/мес), Popsters (от ~799 ₽), TGStat (бесплатное ядро); TikTok-специализированные Exolyt/Pentos дороги ($250+ /мес) и избыточны для маленького маркетплейса.

### Cited Findings
- LiveDune: «Блогер» 1900 ₽/мес (5 аккаунтов, 1 пользователь, −10% за год), «Бизнес» 3500 ₽/мес (10 аккаунтов, 2 пользователя), пробный 7 дней; Instagram, Telegram, VK, TikTok, YouTube; проверка аккаунтов на накрутку; ИИ-функции в найденных источниках не упоминаются (агрегатор, дата не указана) — [toolfox: LiveDune](https://toolfox.ru/services/s/livedune)
- Отзыв: LiveDune иногда «не видит» бизнес-профили — [a2is.ru](https://a2is.ru/catalog/programmy-upravleniya-marketingom-v-sotsialnykh-setyakh/compare/tserebro-target/livedune)
- Popsters: от 799 ₽, аналитика контента и конкурентов в 12 соцсетях, нет мониторинга упоминаний бренда (агрегатор toolfox, страница альтернатив) — [toolfox](https://toolfox.ru/services/s/tgstat/alternatives)
- TGStat: многое бесплатно (поиск каналов по ключевым словам и др.); альтернативы — Telemetr, Telegrator — [vc.ru обзор TGStat](https://vc.ru/id2417772/1959009-tgstat-analitika-telegram); [vc.ru рейтинг 2026](https://vc.ru/telegram/1351556-servisy-analitiki-telegram-kanalov-reiting-luchshih-platform-v-2026-godu)
- Metricool: ИИ-рекомендации времени публикации на Advanced/Custom; Hootsuite Wisdom AI — прогноз трендов; Sprout Social — мониторинг вовлечения и тональности, флаги «нарастающих сюжетов» — [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)
- Exolyt (только TikTok): аккаунты конкурентов, история, инфлюенсеры; цена от €250 (Capterra) / $330/мес при годовой и $400 помесячно (streamer.guide); Pentos — тренды звуков и хэштегов, оценки от $39–49/мес до $999 или «по запросу» — источники противоречат — [Capterra Exolyt](https://www.capterra.com/p/10015638/Exolyt/); [streamer.guide](https://streamer.guide/guides/best-tiktok-analytics-tools); [virlo (конкурент, предвзят)](https://virlo.ai/compare/exolyt-vs-pentos)
- Meta Business Agent в планах (не на запуске): маркет-ресёрч, выявление продуктовых инсайтов, конкурентная разведка — [TechWyse](https://www.techwyse.com/news/platform-updates/meta-business-agent-global-launch-whatsapp-instagram)

### Inferences
- Для ichiba реалистично: родная статистика Instagram/TikTok/Telegram + выгрузка в Claude раз в неделю (уже есть скилл `ig-audit` для разбора инсайтов) — это закрывает «ИИ-отчёт» бесплатно. LiveDune/Popsters нужны, когда понадобится регулярно сравнивать себя с конкурентами (белорусские шоурумы/винтажки) — тогда это дешёвые рублёвые сервисы.
- Ключевая метрика маркетплейса — переходы и продажи по UTM в собственной аналитике (Метрика/GA4 уже стоят), а не охваты; ИИ-агрегатор соцсетей этого не видит.

### Gaps
- Актуальные (2026) тарифы TGStat, Popsters, LiveDune с официальных сайтов не открыты; есть ли у них ИИ-сводки — не подтверждено.
- Оплата LiveDune/Popsters из Беларуси не проверена.
- Независимых тестов точности «лучшего времени» от ИИ не найдено.

## 4. «ИИ-SMM-менеджер / агент», который ведёт аккаунт целиком: что реально делает

### Takeaway
По независимой-ish оценке 13 платформ (август 2026) лишь единицы действительно действуют сами: Predis.ai публикует без ревью (по умолчанию), Vista Social сам отвечает на комментарии/DM, Sprinklr — энтерпрайз; остальные — ассистенты с ярлыком «автопилот». Типичные сбои автопилота — «тихие» неудачи публикации и посты без проверки; рекомендация отрасли — публикация только с одобрением человека.

### Cited Findings
- Из 13 платформ «агентами» названы: Sprinklr (с админ-гейтом), Predis.ai (публикует без ревью по умолчанию), Vista Social (только engagement), Taplio (LinkedIn, лимит 50 запросов/день), Lately (полная автоматизация только Enterprise); Sprout — «assistant plus»; Hootsuite, Buffer, Later, Metricool, Publer, Ocoya, Postwise — только ассистенты. Автор — Rework (продуктовый маркетинг, свой продукт не в списке) — [Rework, 17.08.2026](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)
- Predis.ai: у Core кредиты «могут заканчиваться», публичных ответов нет — [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)
- Типовой сбой агентского постинга — «тихий»: агент рапортует об успехе, а публикации нет; частичные сбои (часть платформ опубликовала, часть нет); ретраи обычно не помогают; совет — требовать живой URL поста, а не ID отправки (вендор публикационного слоя, заинтересован) — [Blotato](https://www.blotato.com/blog/how-ai-agents-post-to-social-media)
- Рекомендация по управлению: публикация и планирование — только с одобрением, с лимитами охвата, автономию расширять по мере надёжности — [Pedowitz Group](https://www.pedowitzgroup.com/can-ai-agents-handle-social-media-management-autonomously-governance-playbooks)
- Совет разделять «полосы»: если один агент и ищет, и пишет, и постит, каждый шаг становится таким же опасным, как самый опасный — [marketmai](https://marketmai.pages.dev/blog/ai-social-automation-agent-lanes-2026/)
- Meta Business Agent — «агент» в узком смысле (продажи/поддержка в чатах), а не ведение контента — [TechWyse](https://www.techwyse.com/news/platform-updates/meta-business-agent-global-launch-whatsapp-instagram)

### Inferences
- «Купить ИИ-SMM-щика» для ichiba смысла нет: генерация уже закрыта Claude, а автономный постинг без ревью у Predis — риск для бренда маркетплейса (чужие товары, цены, наличие). Реалистичная схема — «конвейер с кнопкой»: бэкенд готовит черновики из каталога → основатель одобряет пачкой (в Telegram-боте) → публикация через API → проверка, что пост реально вышел (URL).
- Стоимость «агента» на своём бэкенде ≈ стоимость токенов LLM + время на интеграцию; SaaS-агенты стоят $40–149+/мес и не знают каталог.

### Gaps
- Независимых (не вендорских) тестов качества/частоты ошибок автопилотных SMM-агентов за 2025–2026 не найдено; G2/Capterra-сводки по Predis/Vista Social не открывались.

## 5. Каталог → контент: автогенерация постов/сторис/Telegram-постов из товарного фида

### Takeaway
Для маркетплейса со своим бэкендом это самая выгодная автоматизация, и официальные API её позволяют: Instagram Content Publishing API публикует фото, карусели до 20 элементов, Reels и Stories (до 100 постов/сутки по одной части доков, 50 — по другой), Telegram Bot API — посты в канал. SaaS вроде Predis.ai/Ocoya заточены под Shopify/WooCommerce-фиды и ichiba не дают ничего сверх своего конвейера.

### Cited Findings
- Instagram Content Publishing API: нужен профессиональный аккаунт; вход через Instagram Login (`instagram_business_basic`, `instagram_business_content_publish`) или Facebook Login; медиа должно лежать на публично доступном сервере в момент публикации — [Meta Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing)
- Лимит: «100 API-published posts within a 24-hour moving period», карусель = 1 пост; но в разделе каруселей той же страницы — 50 постов/24 ч, и справочник `content_publishing_limit` тоже говорит о квоте 50 — Meta противоречит сама себе — [Meta Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing); [content_publishing_limit](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit)
- Поддерживаются: одиночные фото/видео, карусели до 20 фото/видео, Reels (`media_type=REELS`, в т.ч. trial reels), Stories (`media_type=STORIES`); ограничения: только JPEG, без shopping-тегов, без фильтров, alt_text не для Reels/Stories — [Meta Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing)
- Predis.ai: импорт каталога Shopify/WooCommerce, превращение карточек в промо-видео, AI-генератор рекламы (обзоры/агрегаторы) — [aiproductivity: Predis для e-commerce](https://aiproductivity.ai/guides/predis-ai-ecommerce-marketing/)
- Ocoya: копирайт и картинки из URL или товарных фидов + планирование — [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)
- Telegram Bot API (v10.3, 24.08.2026) — бот может публиковать сообщения/медиа; Rich Messages и новые типы блоков в 10.1–10.3 — [Telegram Bot API](https://core.telegram.org/bots/api)
- Реклама: с 01.09.2025 в РФ реклама в Instagram/Facebook считается нарушением закона «О рекламе» (важно, только если таргетироваться на Россию) — [ComNews, 31.03.2025](https://www.comnews.ru/content/238537/2025-03-31/2025-w14/1002/lovko-ty-eto-pridumal-zapreta-reklamy-instagram-vyigrayut-gosudarstvo-i-rossiyskie-socseti-no-nikak-ne-polzovateli-i-malyy-biznes)

### Inferences
- Для ichiba реалистичный конвейер (за дни, не недели, т.к. фото товаров уже в R2, каталог и TG-бот есть): (1) cron выбирает новинки/подборки по правилам (новые поступления продавца, «до 50 BYN», бренд недели); (2) Claude-скилл пишет подпись; (3) рендер карусели 1080×1350 JPEG из фото товаров (шаблон); (4) карточка на одобрение в Telegram-бот основателю; (5) публикация в Telegram-канал и Instagram (карусель/Stories) через API; (6) проверка, что пост появился, и UTM на ссылки. Лимит Instagram 50/сутки — с большим запасом.
- Ограничение: в API нет shopping-тегов — ссылка на товар идёт через Stories link sticker вручную/в bio/директ (comment-to-DM своим ботом).
- TikTok и Threads в этом конвейере требуют отдельных API — не исследованы.

### Gaps
- Meta Advantage+ catalog ads (динамические креативы из каталога) и возможность белорусскому рекламодателю оплачивать рекламу Meta белорусской картой — достоверных данных не найдено.
- TikTok Content Posting API (требования аудита приложения), Threads API — не исследованы в этой сессии.
- Pencil, Hunch — не исследованы.
- Лимиты Telegram на частоту отправки в канал не проверены по официальному FAQ.

## 6. Поиск и проверка микроблогеров с ИИ (Беларусь)

### Takeaway
Инструменты проверки накрутки есть (trendHERO, HypeAuditor, LiveDune), но покрытие именно белорусских микроблогеров и оплата из Беларуси не подтверждены. Для маленького локального рынка поиск, скорее всего, останется ручным (хэштеги/гео Минска, подписчики конкурентов) + проверка аккаунта на накрутку платным сервисом поштучно.

### Cited Findings
- trendHERO: поиск и проверка Instagram-блогеров, выявление накрученной аудитории; проверка одного аккаунта — от $1 (по словам автора VistaCreate); у пользователей из РФ были проблемы с оплатой российскими картами — [VistaCreate](https://create.vista.com/ru/blog/kak_proverit_blogera/); [vc.ru: Yoloco vs trendHERO vs LabelUp](https://vc.ru/marketing/636264-kakuyu-platformu-dlya-poiska-blogerov-vybrat-sravnivaem-yoloco-trendhero-i-labelup)
- HypeAuditor: ИИ-платформа инфлюенс-маркетинга (Instagram, YouTube, TikTok, Twitch), сильная сторона — детекция накрутки (обзор) — [The Daily Workflow](https://thedailyworkflow.com/ru/service/HypeAuditor)
- Epicstars: российская B2B-площадка рекламодатели ↔ блогеры, по своим данным аналитика >800 000 блогеров — [Хабр Карьера](https://career.habr.com/companies/epicstars)
- dev.by: белорусы сделали «поисковик» по блогерам (подробности не извлечены) — [dev.by](https://devby.io/news/easy-bloggers-belarus)
- LiveDune также умеет проверять аккаунты на накрутку — [toolfox](https://toolfox.ru/services/s/livedune)

### Inferences
- Для ichiba ИИ полезен тут как помощник: Claude по списку найденных вручную аккаунтов ранжирует по нише/стилю, пишет персональный первый DM (есть скилл `ig-dm`); платная проверка на накрутку — только для тех, кому реально платить.

### Gaps
- Покрытие белорусских аккаунтов в базах trendHERO/HypeAuditor, цены 2026 и оплата из Беларуси не найдены; статья dev.by про белорусский поисковик не открыта.

## 7. Что ИИ делает плохо и должно остаться у человека

### Takeaway
Данные устойчиво показывают недоверие клиентов к ИИ в обслуживании (Gartner: 64% предпочли бы без ИИ) и главную боязнь — не добраться до человека и получить неверный ответ. Даже вендоры (Sprout) требуют человеческий контроль клиентских ответов; Meta требует раскрытия автоматизации и предусматривает передачу человеку. Человеку остаются: конфликты/претензии и споры продавец↔покупатель, кризисные ответы, партнёрства с брендами и блогерами, голос бренда и финальное одобрение публикаций.

### Cited Findings
- Gartner (опрос 5 728 клиентов, дек. 2023; релиз 9.07.2024): 64% предпочли бы, чтобы компании не использовали ИИ в обслуживании; 53% рассмотрели бы переход к конкуренту; опасения — трудно добраться до человека (60%), потеря рабочих мест (46%), неверная информация (42%) — [Gartner](https://www.gartner.com/en/newsroom/press-releases/2024-07-09-gartner-survey-finds-64-percent-of-customers-would-prefer-that-companies-didnt-use-ai-for-customer-service)
- Sprout Social Index 2025 (4 000+ потребителей, 900 SMM-специалистов, 300 руководителей): 48% маркетологов планируют увеличить инвестиции в ИИ, 97% считают важным умение команды работать с ИИ; потребители ждут своевременных персональных ответов; прямой цифры об отношении к ИИ-ответам в 2025 не найдено (по сводке, в Index 2023 — 42% потребителей настороженно относятся к ИИ во взаимодействии брендов в соцсетях) — [Sprout Social Index 2025](https://sproutsocial.com/insights/index/)
- Sprout (вендор) сам указывает, что его системам нужен человеческий контроль в клиентских коммуникациях; Vista Social требует заранее настроенных правил эскалации — [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)
- Meta: раскрытие автоматизации и Handover Protocol; отдельное 7-дневное окно для ответа живого оператора — [Meta docs](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Риск зависимости от SaaS: удаление аккаунта ManyChat без предупреждения с потерей контактов и сценариев — [Product Hunt](https://www.producthunt.com/@valery_alexeev/reviews)
- Автопилот-постинг: «тихие» сбои и публикации без ревью по умолчанию (Predis) — [Blotato](https://www.blotato.com/blog/how-ai-agents-post-to-social-media); [Rework](https://resources.rework.com/tools/ai-agents/best-ai-agents-for-social-media-2026)

### Inferences
**Сводная карта для ichiba (вывод из всех разделов; цены — по датам выше)**

| Операция | Реалистичный вариант для соло-основателя | Цена | Русский | Беларусь | Человек нужен |
|---|---|---|---|---|---|
| Ответы в Telegram (покупатели) | Свой LLM-бот + Telegram Business-подключение, ответы по каталогу | токены LLM | да (свой промпт) | да, без SaaS | эскалация споров, возвратов |
| Ответы в Instagram DM | Meta Business Agent (бесплатно пока) ИЛИ свой бот через Messaging API (Standard Access) | 0 / токены | «local language» — не подтв. | агент — не подтв.; API — без санкц. посредника | раскрытие бота + передача человеку |
| Comment-to-DM («пришлите ссылку») | Свой вебхук на комментарии вместо ManyChat | 0 | да | ManyChat — риск блокировки | нет |
| Модерация спама в комментах | Нативные фильтры Instagram + правила в своём боте | 0 | — | — | спорные кейсы |
| Планирование | Свой конвейер на бэкенде или Buffer/Metricool free; SMMplanner — рублёвая альтернатива | 0–750 ₽/мес | SMMplanner да | западные — оплата не гарантирована | одобрение пачки |
| Каталог → посты/сторис/TG | Свой конвейер: cron → Claude → JPEG-карусель → одобрение в TG → API | токены + рендер | да | да | одобрение, отбор вещей |
| Аналитика/отчёт | Родная статистика + еженедельный разбор Claude (`ig-audit`); LiveDune/Popsters при сравнении с конкурентами | 0 / от ~799–1900 ₽ | да | оплата не проверена | выводы и решения |
| Поиск блогеров | Ручной поиск + Claude для ранжирования и DM; поштучная проверка накрутки | от ~$1/проверка | частично | оплата не проверена | переговоры, отношения |
| Кризис/претензии/партнёрства | Только человек; ИИ — черновик | — | — | — | да |

- Принцип: автоматизировать то, что повторяется и проверяемо фактами из каталога (наличие, размер, цена, доставка), и оставлять человеку то, где цена ошибки — доверие (спор покупателя и продавца, обвинение в подделке, жалоба на продавца).

### Gaps
- Не найдено исследований о восприятии ИИ-ответов брендов именно русскоязычной/белорусской аудиторией.
- Кейсы публичных провалов ИИ-ответов брендов в соцсетях (2025–2026) отдельно не собирались.
