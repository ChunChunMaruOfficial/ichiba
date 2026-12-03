# Нейросети для визуала и видео в соцсетях ichiba (каталог инструментов, 2025–2026)

Дата сбора: 2026-11-05. Все цены в USD, если не указано иное. Большинство «обзоров 2026» на цены — агрегаторы и блоги конкурентов; официальные страницы цен у многих вендоров не отдают цифры ботам. Где вендор хвалит сам себя — помечено «(маркетинг вендора)». Firecrawl в этой сессии был недоступен (кончились кредиты), поиск шёл через обычный веб-поиск + чтение страниц.

---

## 1. Чистка фото товара: фон, свет, апскейл, flat-lay → каталожный кадр

### Takeaway
Удаление/замена фона, тени, ресайз — зрелая и безопасная часть (Depop встроил это прямо в листинг через Photoroom). Генеративные «перерисовки» (Nano Banana Pro, AI-фоны с перегенерацией товара) дают красивую картинку, но сдвигают цвет, добавляют аксессуары, перерисовывают фактуру — для секонд-хенда это недопустимо без ручной проверки. Adobe Firefly и приложение Gemini (Nano Banana) официально недоступны в Беларуси.

### Сводная таблица

| Инструмент | Что делает для одежды | Цена (дата) | Качество / сбои | Беларусь |
|---|---|---|---|---|
| **Photoroom** | удаление/замена фона, AI-фоны, relight, Image Enhancer, AI Fashion Models, batch, видео-реклама (Max+) | Pro ≈ $12.99/мес или $7.50/мес при оплате за год; Max $34.99/мес (или $20.83/мес за год) — по агрегатору; Ultra поднят с $82.50 до $99/мес 07.07.2026; API отдельно (~$0.02/вызов от ~$20/мес) | быстрый для простых каталожных задач; ghost mannequin — «вторичная» функция (по оценке конкурента) | доступ/оплата из BY не проверены (пробел) |
| **Claid.ai** | flat-lay / ghost mannequin / фото на модели → on-model, 100+ AI-моделей, 4K, ghost mannequin, пакетные сцены | цены не проверены: официальная страница не отдала данные; агрегатор: от $9/мес (фон) | «разумный результат на массовой одежде»; «дорого для маленьких магазинов» (обзоры) | не проверено |
| **Pic Copilot** (Alibaba) | 12 инструментов: замена фона, улучшение фото/видео, virtual try-on, генерация рекламы | бесплатный тариф (кредиты); платный $8.99/мес (старый обзор) или Pro+ $14.9/мес; кредиты Pcoins сгорают ежемесячно; загрузка своих моделей — только на старших тарифах | «сильнее в одежде, чем в hard goods» (обзор 2026, близкий к вендору) | не проверено |
| **Adobe Firefly / Express** | генеративная заливка, фоны | — | — | **Firefly недоступен в РФ, BY, Китае** (комьюнити-менеджер Adobe, 26.05.2025) |
| **Nano Banana / Nano Banana Pro** (Google Gemini 3 Pro Image) | редактирование по промпту, смена фона, try-on | через Gemini app / API | лучший в бенчмарке переноса одежды (8/12), но сдвиг цвета красный→розовый, смещение лица, добавленные аксессуары; Fstoppers: «слишком неряшливо» для коммерческой съёмки | **приложение Gemini официально недоступно в Беларуси и России** |

### Cited Findings
- Photoroom: тарифы Free/Pro/Max/Ultra/Enterprise; Pro $12.99/мес или $7.50/мес при годовой оплате; Max $34.99/мес или $20.83/мес; Free — 250 экспортов/мес — [Activepieces, 2026](https://www.activepieces.com/blog/photoroom-pricing-all-plans-and-costs-2026-guide); PricingSaaS даёт Max $20.99 — [PricingSaaS](https://pricingsaas.com/companies/photoroom) (расхождение).
- Photoroom 07.07.2026 поднял верхний план Ultra с $82.50 до $99/мес — [CostBench changelog](https://costbench.com/changelog/photoroom-price-increase-2026-07/); по снимку UsagePricing на 22.07.2026 с потребительской страницы цен убрали карточку Free (остались Pro/Max/Ultra/Enterprise) — [UsagePricing](https://usagepricing.com/blueprint/activity/photoroom-2026-07-22-packaging); CostBench при этом пишет, что бесплатный план есть на август 2026 — [CostBench](https://costbench.com/software/ai-design-tools/photoroom/free-plan/) (противоречие).
- Официальная страница Photoroom (без цифр в выдаче): Pro — 1 000 экспортов и 8 000 AI-кредитов/мес, AI Fashion Models до 1 600 генераций в 1K (2K/4K нет); Max — 3 000 экспортов, 25 000 кредитов, видеореклама и продуктовые видео (в Pro их нет); 4K только в Ultra; API в подписки не входит — [photoroom.com/pricing](https://www.photoroom.com/pricing).
- API Photoroom тарифицируется отдельно, ~$0.02 за вызов на отдельном Basic-плане ≈$20/мес — [DailyAIFixs](https://dailyaifixs.com/blog/photoroom-pricing-2026-the-api-isn-t-included).
- Кейс Depop × Photoroom: продавцы Depop прямо в листинге удаляют фон, добавляют AI-тени, ресайзят; «1M+ листингов» (маркетинг вендора) — [Photoroom customer story](https://www.photoroom.com/pt-br/customer-stories/depop). Depop также запустил создание листинга из одного фото через AI (2024) — [The Next Web](https://thenextweb.com/news/depop-ai-generates-listings-from-one-photo).
- Claid сам описывает входы: flat-lay, ghost mannequin, существующие фото на модели, несколько вещей — [Claid blog](https://claid.ai/blog/article/flatlay-to-model-ai-tools); 100+ моделей, 4K — [Vantaige](https://vantaige.io/ai-tool/claid); агрегатор указывает «от $9/мес» (это цена удаления фона) — [Toolradar](https://toolradar.com/tools/claid-ai/pricing).
- Ghost mannequin: Claid — «reasonable output on mainstream apparel»; у мелких инструментов «почти белый градиент», не проходящий автоматическую проверку Amazon — [Apiway (вендор-сравнение)](https://studio.apiway.ai/blog/best-ai-ghost-mannequin-tools-2026); Photoroom: ghost mannequin «добавлен как вторичная функция» — [Rewarx (конкурент)](https://www.rewarx.com/blogs/photoroom-review-2026-ghost-mannequin-photography). Независимого head-to-head теста Vmake/Zeg/Claid/Photoroom не найдено.
- Pic Copilot: 12 one-click инструментов (фон, улучшение фото/видео, try-on, реклама); «10 000+ продавцов, 80 000+ фото моделей» (маркетинг Alibaba) — [PR Newswire](https://prnewswire.com/news-releases/alibaba-international-officially-launches-pic-copilotan-ai-powered-e-commerce-design-tool-302322364.html); цены $8.99 / Pro+ $14.9, Pcoins сгорают ежемесячно, собственные модели — не на младшем тарифе — [SaaSCRMReview 2026](https://saascrmreview.com/pic-copilot-review/).
- Adobe: «Adobe Firefly isn't available in Russia, Belarus, and China» — ответ Community Manager Adobe от 26.05.2025 (форум, не официальная политика) — [Adobe Community](https://community.adobe.com/bug-reports-403/yrfd-yshtghl-1483080).
- Список стран Gemini Apps: Беларуси и России нет — [Google Gemini Help](https://support.google.com/gemini/answer/13575153?hl=en).
- Nano Banana Pro для e-com: «не замена фотографу… для коммерческой работы пока слишком неряшливо» — [Fstoppers](https://fstoppers.com/artificial-intelligence/can-ai-make-useable-e-commerce-fashion-photography-901418); в 16 тестах: лицо смещается, появляются аксессуары, которых не было — [Suzuki Shoten, часть 2](https://suzuki-shoten.pages.dev/blog/metafit-genai-part2); цвет сдвинут красный→розовый, Vertex AI VTO сохранил красный — [часть 3](https://suzuki-shoten.pages.dev/blog/metafit-genai-part3); бенчмарк переноса одежды: Nano Banana Pro 8/12 (лучший), Nano Banana 7/12 — [Springus (зеркало)](https://hn.jakechampion.name/reader/http://springus.io/image-editing-benchmarks); академически: «превосходит по перцептивному качеству, отстаёт по метрической точности» — [arXiv 2512.15110](https://arxiv.org/html/2512.15110).

### Inferences
- Для секонд-хенда безопасный периметр: сегментация (вырезать вещь) + нейтральный/брендовый фон + тень + кроп/ресайз; пиксели самой вещи не трогать. Генеративный relight/upscale/«улучшение» может «дорисовать» ткань — это уже изменение вещи.
- Для ichiba это скорее функция для обложек и каруселей в соцсетях (единый фон-стиль ichiba), чем замена фото продавца в карточке.
- Фон можно убирать и локально/своими силами (на сайте уже есть пайплайн фото-векторов), но это вне скоупа этой заметки.

### Gaps
- Официальные цены Photoroom/Claid на 11.2026 не удалось снять (страницы не отдают цифры); Pebblely, Picsart, Canva Magic Studio — цены и качество не проверены.
- Работает ли оплата Photoroom/Claid/Pic Copilot с белорусских карт и доступны ли сервисы по BY IP — источников нет.

---

## 2. Одежда на AI-моделях / virtual try-on / ghost mannequin

### Takeaway
Технология массово используется крупными ритейлерами (Zalando, H&M), но все источники сходятся: принты, логотипы, пуговицы, строчки, цвет — главные точки сбоя. Для б/у вещей (дефекты, потертости) try-on по определению «чистит» вещь — это прямой риск обмана покупателя. Публичные репутационные риски: скандал Guess × Vogue (2025).

### Сводная таблица

| Инструмент | Модель цены | Цена (дата) | Замечания |
|---|---|---|---|
| **FASHN.ai** | кредиты | Basic $19/200 кр., Pro $49/800, Agency $98/1600 (по конкуренту Photta); API — изменение цен с 01.03.2025 | AI-модели, try-on, смена позы |
| **Botika** | в основном через отдел продаж | «от $15» (снимок 05.2026) / «от $40/мес при годовой» (10.2026) | 150+ AI-моделей, on-model из flat-lay/манекена; рейтинг 2.7/5 у конкурента |
| **Kling Kolors Virtual Try-On v1.5** | за генерацию через API | $0.07/генерация (fal.ai); у Google try-on ~6¢ | лицензия открытых весов на HF — вопрос по коммерческому использованию без ответа |
| **WeShop AI** | кредиты | цен не найдено | с 01.2026 try-on переписан на Nano Banana Pro (по их блогу) |
| **Pic Copilot** | кредиты | см. п.1 | try-on — одна из основных функций |
| **Google Doppl / try-on в Shopping** | бесплатно | — | Doppl — США, эксперимент «завершается»; try-on в Shopping: США + с 10.2025 Австралия, Канада, Япония. Для BY неприменимо |
| **Lalaland.ai, Zeg.ai, Vmake** | — | не проверено | см. Gaps |

### Cited Findings
- FASHN: Basic $19 (200 кредитов), Pro $49 (800), Agency $98 (1 600) — [Photta (конкурент)](https://www.photta.app/pricing-and-reviews/fashn-ai); API-цены изменены с 01.03.2025 — [FASHN blog](https://fashn.ai/blog/pricing-update-for-developer-api).
- Botika: продажи через форму, «from $15» (снимок сайта, май 2026) — [xpay](https://www.xpay.sh/saas-pricing/botika-io/); «от $40/мес при годовой оплате», 150+ моделей (обновлено 10.2026) — [Gappsy](https://www.gappsy.com/tools/botika/); 2.7/5 и жалобы на цены — [Photta (конкурент)](https://www.photta.app/pricing-and-reviews/botika).
- Kling Kolors try-on v1.5: $0.07 за генерацию, «для коммерческого try-on» — [fal.ai](https://fal.ai/models/fal-ai/kling/v1-5/kolors-virtual-try-on/api); сравнение: Google ≈6¢, Kling ≈7¢ за изображение, бесплатные модели — некоммерческая лицензия — [Picassoia](https://blog.picassoia.com/virtual-try-on-api-free-google-and-kling-options-compared); вопрос о коммерческой лицензии на HF — [Hugging Face discussion](https://huggingface.co/spaces/Kwai-Kolors/Kolors-Virtual-Try-On/discussions/167).
- WeShop: в 01.2026 try-on полностью переделан на базе Nano Banana Pro; в 12.2025 снижены затраты на вычисления (без цифр) — [WeShop blog](https://www.weshop.ai/blog/tag/virtual-try-on).
- Сбои try-on (академически): диффузионные методы «часто не сохраняют мелкие детали — логотипы и печатный текст» — [arXiv DualFit](https://arxiv.org/html/2508.12131v1); вендор BFL перечисляет типичные сбои: исчезают логотипы, деградирует строчка, принты неверны, пропадают пуговицы (маркетинг FLUX VTO, 28.05.2026) — [BFL](https://bfl.ai/blog/flux-vto-virtual-try-on-at-catalog-scale); тест 5 инструментов: на платье с принтом — несовпадающие швы и смещённые принты, «4 из 5 провалили» (малый тест, автор — вендор) — [Rewarx](https://www.rewarx.com/blogs/ai-virtual-try-on-tools-tested-ecommerce). Строгого независимого бенчмарка «галлюцинаций принтов» по коммерческим инструментам за 2026 не найдено.
- Google Doppl: страница Labs — эксперимент завершается, try-on перенесён в листинги и картинки Google — [labs.google/doppl](https://labs.google/doppl); try-on в Google Shopping расширен на Австралию, Канаду, Японию (08.10.2025) — [TechCrunch](https://techcrunch.com/2025/10/08/googles-virtual-try-on-shopping-tool-expands-to-more-countries-now-lets-you-try-on-shoes/).
- Кейсы крупных игроков: H&M 02.07.2025 — первая кампания с AI-«цифровыми двойниками» 30 реальных моделей (с Uncut), модели сохраняют права и оплату, на изображениях водяные знаки — [FashionUnited](https://fashionunited.com/news/fashion/h-m-turns-to-ai-digital-twins-in-new-campaign-as-fashion-grapples-with-blurred-realities/2025070466982); Zalando: генеративный AI сократил производство изображений с 6–8 недель до 3–4 дней и затраты на 90%; ~70% изображений редакционных кампаний в Q4 2024 — AI (Reuters) — [The Star/Reuters](https://www.thestar.com.my/tech/tech-news/2025/05/07/zalando-uses-ai-to-speed-up-marketing-campaigns-cut-costs).
- Репутационный риск: AI-модели Guess в Vogue (август 2025), мелкая подпись «Produced by Seraphinne Vallora on AI», волна критики («lazy and cheap») — [ContentGrip](https://www.contentgrip.com/guess-vogue-ai-model/), [ABC7](https://abc7.com/post/controversy-stirs-ai-generated-models-new-guess-ads-appearing-vogue/17390923/).
- Секонд-хенд-контекст: правила Vinted требуют, чтобы фото были «сделаны вами для Vinted»; исследователи нашли сервисы, предлагающие продавцам Vinted «превратить фото товара в фото на человеке в один клик»; AI-листинги используются в дропшиппинг-схемах — [Science Feedback](https://science.feedback.org/genai-powered-dropshipping-scams-vinted/); AI-фото «повреждённых» вещей используются для мошеннических возвратов (инцидент OECD, 03.2026) — [OECD.AI](https://oecd.ai/en/incidents/2026-03-02-16b3).

### Inferences
- Для ichiba: try-on/AI-модели допустимы только (а) для новых вещей локальных брендов, (б) с явной пометкой «AI-визуализация», (в) рядом с реальным фото. Для вещей б/у — нет: модель «перерисовывает» ткань и теряет дефекты, ровно то, что покупатель должен видеть.
- Самый дешёвый способ проверить качество на своём ассортименте — API-эндпойнт try-on по $0.06–0.07 (через реселлер), но оплата иностранных API из BY — отдельная проблема (п.7).
- Возможная безопасная ниша: AI-модель как «атмосферный» контент бренда (лукбук), а не как замена фото в карточке.

### Gaps
- Lalaland.ai, Zeg.ai, Vmake — актуальные цены и независимые тесты не найдены (только вендорские сравнения).
- Нет данных, насколько try-on сохраняет потертости/пятна/катышки — исследования это не измеряют вообще.
- Доступность FASHN/Botika/WeShop из BY не проверена.

---

## 3. Image-to-video: Reels/TikTok из фото вещей

### Takeaway
Ландшафт сильно изменился в 2026: **OpenAI закрыл Sora** (приложение — 26.04.2026, API — 24.09.2026). Цены упали: Veo 3.1 Lite — $0.05–0.08/сек, Hailuo/Runway Turbo ~ $0.05/сек, Kling 3.0 Pro ~ $0.22–0.28/сек. Для BY: Gemini/Veo в приложении официально недоступен; Kling не принимает Белкарт и карты санкционных банков; бесплатная российская альтернатива — Kandinsky Video в ГигаЧате (5 сек).

### Сводная таблица (цена за секунду, API, если не указано иное)

| Модель | Цена | Лимиты / звук | Источник даты |
|---|---|---|---|
| **Google Veo 3.1 Lite** | $0.05 (720p) / $0.08 (1080p) | со звуком; 4K нет; без free tier | 31.03.2026 запуск |
| **Veo 3.1 Fast** | $0.10 (720p, снижено с $0.15 07.04.2026) / $0.12 (1080p) / $0.30 (4K) | со звуком | 04.2026 |
| **Veo 3.1 Standard** | $0.40 (720/1080p) / $0.60 (4K) | со звуком; 8 сек 1080p ≈ $3.20 | 04.2026 |
| **Kling 3.0 Pro** (через fal.ai) | $0.224 без звука / $0.28 со звуком | до 15 сек | 07.04.2026 |
| **Kling (подписка)** | Standard ≈ $6.99–10/мес; Pro 3 000 кредитов ($25.99 первый месяц, затем $32.56); 3.0 — 6–12 кредитов/сек, 30 для 4K; API $0.14/unit | бесплатные кредиты (66/день — данные разнятся) | 2026, агрегаторы |
| **Runway Gen-4 Turbo / Gen-4.5** | $0.05 / $0.12 (API: $0.01/кредит; Turbo 5 кр/сек, Gen-4 12 кр/сек); Standard $15/мес ($12 при годовой) = 625 кредитов | без звука, до 10 сек | 2026 |
| **Hailuo 2.3 Standard** (MiniMax) | $0.047 (720p) | без звука, до 6 сек | 07.04.2026 |
| **Higgsfield** (агрегатор моделей + Marketing Studio) | Starter $15, Plus $39–49, Ultra $99–129 (данные разнятся) | try-on, видео-реклама из URL товара | 05–07.2026 |
| **OpenAI Sora 2** | — | **закрыт**: app/web 26.04.2026, API 24.09.2026 | 24.03.2026 анонс |
| **Kandinsky 5.0 / 6.0 Video** (Сбер, ГигаЧат) | бесплатно | 5 сек, с 10.2026 — со звуком, Full HD | 07–10.2026 |
| **Instagram Edits** «animate» | бесплатно | анимация стоп-кадров AI | 2025–2026 |

### Cited Findings
- Sora: анонс закрытия 24.03.2026, app/web закрыты 26.04.2026, API — 24.09.2026; данные удаляются после окна экспорта — [OpenAI Help Center](https://help.openai.com/en/articles/20001152-what-to-know-about-the-sora-discontinuation); [The Decoder](https://the-decoder.com/openai-sets-two-stage-sora-shutdown-with-app-closing-april-2026-and-api-following-in-september/).
- Veo 3.1 Lite $0.05/$0.08 за сек, Fast снижен до $0.10 с 07.04.2026 — [The Decoder](https://the-decoder.com/googles-veo-3-1-lite-cuts-video-generation-costs-by-more-than-half/); таблица Fast 720p/1080p/4K $0.10/$0.12/$0.30, Standard $0.40/$0.60; free tier для Veo 3.1 отсутствует — [BenchLM](https://benchlm.ai/media-pricing/veo).
- Сравнение на 07.04.2026: Hailuo 2.3 Standard $0.047/сек 720p без звука, макс 6 сек; Runway Gen-4 Turbo $0.05, Gen-4.5 $0.12, без звука, до 10 сек; Kling 3.0 Pro (fal.ai) $0.224/$0.28, до 15 сек — [DEV/Skila AI](https://dev.to/skilaai/google-just-made-ai-video-50-cheaper-openai-killed-sora-heres-the-new-pricing-math-1ag4).
- Kling подписка: Standard от ~$6.99; Pro $25.99 первый месяц → $32.56, 3 000 кредитов; Kling 3.0 — 6–12 кредитов/сек, 30 для 4K; API $0.14/unit; «66 кредитов в день» — в старых статьях, Atlas Cloud пишет «66 в месяц» (противоречие) — [eesel](https://eesel.ai/blog/kling-ai-pricing), [Atlas Cloud](https://www.atlascloud.ai/blog/tips/kling-ai), [Magic Hour](https://magichour.ai/blog/kling-ai-pricing); русскоязычные обзоры (06.2026): Standard ~$10, Pro ~$37 — [vc.ru](https://vc.ru/services/2980075-kling-podpiska-tarify-i-oplata-iz-rossii) (расхождение с англоязычными).
- Runway: Gen-4 12 кредитов/сек, Turbo 5; Standard $15/мес ($12 годовая) за 625 кредитов; API $0.01/кредит — [eesel](https://eesel.ai/blog/runway-ai-pricing).
- Higgsfield: Starter $15 / Plus $49 / Ultra $129 (UsagePricing, восстановлено из вторичных источников) — [UsagePricing](https://usagepricing.com/blueprint/higgsfield); Starter $15 (годовая), Plus $39, Ultra $99 (07.2026) — [Layer3 Labs](https://www.layer3labs.io/guides/higgsfield-ai-pricing); в 05.2026 добавлен шестой план и поднят верхний до $129 — [CostBench](https://costbench.com/changelog/higgsfield-plan-added-2026-05/); Marketing Studio делает рекламный ролик из URL товара; есть virtual try-on (обзоры) — [Creatify](https://creatify.ai/blog/higgsfield-ai-review-(2026)-is-it-worth-it).
- Kandinsky 5.0 Video Lite/Pro — бесплатно в ГигаЧате (Android, giga.chat, Telegram, Max), ролик 5 сек по промпту или стартовому кадру — [3DNews](https://3dnews.ru/1132735); Kandinsky 6.0 Video со звуком, Full HD, бесплатно, до 5 сек, можно загрузить первый кадр — [ppc.world](https://ppc.world/news/gigachat-ot-sbera-nauchilsya-sozdavat-video-so-zvukom-v-full-hd-besplatno/), [iPhones.ru](https://www.iphones.ru/1390940).
- Российские агрегаторы (в т.ч. Telegram-боты) продают доступ к Veo, Runway, Kling, Midjourney за рубли с наценкой посредника (обзоры рекламного характера) — [vc.ru](https://vc.ru/ai/2955227-top-agregatorov-nejrosetej-v-rossii), [Sostav](https://www.sostav.ru/blogs/291659/95353).

### Inferences
- Бюджетная оценка: ролик 8 сек 1080p ≈ $0.64 (Veo Lite) – $0.96 (Veo Fast) – ~$2.2 (Kling 3.0 Pro со звуком); 30 роликов/мес на Veo Lite ≈ $20 + неудачные дубли (обычно 2–4 генерации на годный — оценка, не источник).
- Генеративное видео заново «симулирует» драпировку, принт и посадку — это та же проблема, что и try-on, только хуже контролируемая. Для секонд-хенда безопаснее «псевдо-видео» из реальных фото: pan/zoom, склейки, переходы, текст (CapCut/Edits шаблоны), а генерацию использовать для атмосферных вставок (интро, фоны, переходы), где вещи нет или она не главная.
- Для BY реалистичные варианты без иностранной карты: Kandinsky (бесплатно, качество ниже лидеров — независимых сравнений не найдено), Instagram Edits (бесплатно), агрегаторы в Telegram (серая зона, наценка).

### Gaps
- Luma (Ray3), Pika, Seedance — актуальные цены и доступность не проверены.
- Нет независимых тестов «image-to-video на одежде» (сохранение принта/цвета в движении).
- Официальная тарифная сетка Hailuo (consumer) не найдена; цифры $9.99/мес и $0.01–0.08/сек — только у реселлеров.
- Работает ли сайт Kling из BY без VPN — источники молчат.

---

## 4. Говорящие аватары, AI-ведущие и русская озвучка

### Takeaway
HeyGen поддерживает русский в Avatar IV, сайт из BY не блокируется, но оплата белорусскими картами не проходит. **ElevenLabs официально закрывает доступ из Беларуси и России** (санкционный список в их help center). Реальные русские альтернативы для озвучки: MiniMax Speech 2.6 (40+ языков, вкл. русский, $60–100 за 1M символов), SaluteSpeech (Сбер, бесплатно для физлиц/пакеты), Yandex SpeechKit.

### Cited Findings
- ElevenLabs: «обязаны ограничивать доступ» из Беларуси, Кубы, Ирана, КНДР, России, Сирии, Крыма, Донецкой и Луганской областей; сервер может блокироваться, если облако ассоциирует IP с этими странами — [ElevenLabs Help Center](https://elevenlabs.io/docs/help-center/legal/do-you-restrict-access-to-the-service-and-platform-for-any-specific-countries).
- HeyGen (статья 07.02.2026, рекламирует посредника): доступ из BY/РФ в феврале 2026 не блокируется; Mir, Visa, Mastercard российских и белорусских банков и Белкарт не проходят; UnionPay нестабилен; карту отклоняет платёжный шлюз (Stripe/Chargebee), не банк; Creator $24/мес ($288/год); бесплатный план — 1 кредит/мес (~1 мин видео) с водяным знаком — [vc.ru](https://vc.ru/services/2726330-oplata-heygen-iz-rossii-i-belarusi).
- HeyGen Avatar IV: русский — среди поддерживаемых языков — [WaveSpeed guide](https://wavespeed.ai/blog/posts/heygen-avatar-iv-complete-guide-2026); липсинк «дрейфует на быстрой речи и взрывных согласных»; Avatar IV ~20 кредитов/мин (help center в разное время: 16/31/48); перевод видео 4–10 кредитов/мин; в EUR: €25 Creator, €42 Pro, €128 Business — [eesel](https://eesel.ai/blog/heygen-pricing), [Creatify](https://creatify.ai/blog/heygen-pricing-(2026)-plans-and-what-you-ll-actually-pay). Тестов липсинка именно на русском не найдено.
- Captions (компания переименована в Mirage, 04.09.2025): Max $24.99/мес за 500 кредитов; тариф Pro $9.99 убран между июнем и августом 2026; бесплатный план без AI-кредитов; AI-дубляж 30+ языков (русский явно не подтверждён) — [eesel](https://www.eesel.ai/blog/captions-ai), [Hooked](https://www.hooked.so/compare/captions-ai-pricing).
- MiniMax Speech 2.6: 40+ языков, русский в списке (сторонние страницы); HD $100 / Turbo $60 за 1M символов ($0.06 за 1 000 символов); Voice Design $3 за голос — [WaveSpeed](https://www.wavespeed.ai/models/minimax/speech-2.6-turbo), [InVideo](https://invideo.io/blog/minimax-ai-voice-models/).
- SaluteSpeech (Сбер): физлица — бесплатно или платные пакеты, до 5 параллельных потоков; умеет делать субтитры — [Sber developers, тарифы](https://developers.sber.ru/docs/ru/salutespeech/tariffs/individual-tariffs); Yandex SpeechKit — тарификация за месяц, цифр в выдаче нет — [Yandex Cloud](https://yandex.cloud/ru/docs/speechkit/pricing).
- Ценовой ориентир 2025: ElevenLabs $11–99/мес, HeyGen $29–349/мес — [Smapse](https://smapse.ru/pay-to-russia/news/oplata-zarubeznyx-neirosetei-v-2025-godu/) (посредник, справочно).

### Inferences
- Для маркетплейса одежды «AI-ведущий» малополезен: в fashion-Reels работают руки/вещь/живой человек; аватар узнаётся и снижает доверие (параллель со скандалом Guess). Озвучка за кадром (TTS) поверх реальных фото вещей — более реалистичный сценарий.
- Связка для BY: текст — Claude; голос — MiniMax (через API/реселлер) или SaluteSpeech; субтитры — CapCut/Edits.

### Gaps
- Synthesia, D-ID, Hedra — цены 2026, русский язык и доступ из BY не проверены.
- Качество русской речи у MiniMax vs SaluteSpeech vs Yandex — независимых слепых тестов не найдено.
- Fish Audio — данных по русскому нет.

---

## 5. Автомонтаж и переупаковка: CapCut, Opus Clip, Captions, Submagic, Instagram Edits

### Takeaway
Русские авто-субтитры есть у Submagic и OpusClip (и у SaluteSpeech). Instagram Edits — бесплатный и встроен в экосистему Instagram (анимация фото AI, AI-ассистент с 06.2026, relight, cutouts). CapCut Pro подорожал (с $9.99 до $19.99/мес в 05.2025); из РФ оплатить картой напрямую нельзя, по BY данных нет. OpusClip заточен под нарезку длинных видео — у ichiba длинного видео почти нет.

### Cited Findings
- CapCut: Standard от $5.99/мес ($89.99/год), Pro от $19.99/мес ($179.99/год); фактическая цена зависит от региона аккаунта — [eesel](https://www.eesel.ai/blog/capcut-pricing); удвоение Pro с $9.99 до $19.99 в мае 2025 (маркетинговый сайт) — [Walastech](https://walastech.com/news/capcut-to-raise-prices-add-features-in-subscription-overhaul/); оплатить CapCut AI российской картой напрямую нельзя — [DTF](https://dtf.ru/howto/3999819-kak-oplatit-capcut-ai-v-rossii); подписка через App Store/Google Play продлевается там же — [DTF](https://dtf.ru/howto/5207315-kak-oplatit-podpisku-capcut).
- Submagic: отдельная страница русских авто-субтитров — [Submagic](https://www.submagic.co/auto-subtitle-generator/russian); 50+ языков, вкл. русский (сторонний) — [Reap](https://reap.video/blog/reap-vs-submagic-opusclip-descript-language-support).
- OpusClip: русские субтитры — [OpusClip](https://opus.pro/tools/add-russian-subtitles-to-video); help center — 25 поддерживаемых языков видео — [OpusClip Help](https://intercom.help/immersively-inc/en/articles/7439036-how-many-languages-does-opusclip-support).
- Instagram Edits: AI-анимация стоп-кадров бесплатно — [Social Samosa](https://www.socialsamosa.com/news-2/instagram-introduces-ai-features-in-edits-app-8685574); в 06.2026 анонсированы AI-ассистент (анализ инсайтов, идеи) и десктоп-версия, AI-функции пока не у всех — [AlternativeTo](https://alternativeto.net/news/2026/6/meta-is-adding-an-ai-assistant-and-a-new-desktop-version-to-its-edits-video-editing-app/), [Hypebeast](https://hypebeast.com/2026/6/instagram-edits-app-adds-beat-markers-and-ai-tools); AI-стилизованные шрифты и стили — [Croma](https://www.croma.com/unboxed/instagram-edits-gets-new-ai-style-fonts-precise-controls-and-better-content-discovery). Официального changelog Meta с региональной доступностью не найдено.

### Inferences
- Базовый бесплатный стек: Instagram Edits (Reels под Instagram/Threads) + CapCut Free (TikTok) с русскими авто-субтитрами; платные Submagic/Opus нужны только при большом объёме говорящего видео.
- Для Telegram-канала видеомонтаж вторичен — там работают альбомы фото + текст.

### Gaps
- Качество распознавания русской речи в CapCut и Edits не измерено; работает ли CapCut Pro/Edits AI в BY и как платить — источников нет.
- Цены Submagic/OpusClip на 11.2026 не сняты.

---

## 6. Карусели и графика: Canva AI, Adobe Express, Figma AI, шаблоны из бренд-токенов

### Takeaway
Санкционная картина главная: **Canva ушла из России в июне 2022 (блок по IP)**; по Беларуси подтверждения блокировки не найдено. **Adobe Firefly недоступен в BY** (форум Adobe, 05.2025). Figma не продаёт платные планы новым клиентам в России; страница «для России и Беларуси» по Беларуси конкретики не содержит. Для ichiba с уже свёрстанной айдентикой рациональнее генерировать карусели кодом из бренд-токенов (HTML→PNG), чем зависеть от SaaS с санкционными рисками.

### Cited Findings
- Canva заблокировала доступ из России с 01.06.2022 «бессрочно» (~1.4 млн пользователей), блокировка по российским IP, через VPN работало — [AIN](https://en.ain.ua/2022/06/01/canva-leaves-russia-completely), [Habr](https://habr.com/ru/news/668954/); предоплатившие клиенты в РФ возврата не получили — [Inc. Russia](https://incrussia.ru/news/canva-bans-russia/). Условия Canva: «No Service to Sanctioned Parties» (страны не названы) — [ConductAtlas](https://conductatlas.com/platform/canva/canva-terms-of-use/no-service-to-sanctioned-parties/). Упоминаний блокировки Canva в Беларуси не найдено.
- Figma: аккаунты под санкциями США/ЕС/UK ограничены; прочим в России доступ не заморожен; платные услуги новым клиентам в России не предоставляются, платежи не принимаются; страница названа «для России и Беларуси», но текст только про Россию — [Figma Help](https://help.figma.com/hc/en-us/articles/4685987514519-FAQ-for-users-in-Russia-and-Belarus).
- Adobe Firefly недоступен в РФ, BY, Китае — [Adobe Community, 26.05.2025](https://community.adobe.com/bug-reports-403/yrfd-yshtghl-1483080).

### Inferences
- Шаблонная генерация каруселей из токенов (1080×1350) уже по силам связке Claude + скрипт рендера; это убирает зависимость от Canva/Adobe и гарантирует фирменный стиль.
- Если Canva работает в BY — бесплатного плана достаточно для быстрых сторис; платный Pro с BY-карты — под вопросом (общая проблема Stripe-биллингов, см. п.7).

### Gaps
- Canva Pro/Magic Studio цена 2026, доступ и оплата из BY — не подтверждено.
- Adobe Express (без Firefly) в BY — не проверено.
- Figma AI (First Draft, Make) — доступ для BY и бесплатные лимиты не проверены.

---

## 7. Доступность и оплата из Беларуси (санкции, карты, обходы)

### Takeaway
Три уровня ограничений: (1) **гео-блок сервиса** — ElevenLabs (BY в списке), Adobe Firefly (BY), Google Gemini app/Nano Banana/Veo в приложении (BY нет в списке стран), Canva (точно РФ; BY — не подтверждено); (2) **отказ платёжного шлюза** — HeyGen, Kling и др. на Stripe/Chargebee: Белкарт не принимается, Visa/MC белорусских банков — зависит от банка, санкционные банки отклоняются сразу; (3) **сервис закрыт совсем** — Sora. Обходы — личная карта зарубежного банка или посредник (комиссия 5–40%, серая зона, риск потери аккаунта).

### Сводная таблица доступности (на 11.2026)

| Сервис | Доступ из BY | Оплата BY-картой | Источник |
|---|---|---|---|
| ElevenLabs | **заблокирован** (официально) | — | help center |
| Adobe Firefly | **недоступен** | — | форум Adobe 05.2025 |
| Google Gemini app (Nano Banana, Veo в приложении) | **нет в списке стран** | — | Gemini Help |
| Google Doppl / try-on | только США и др. | — | Google Labs |
| OpenAI Sora | **закрыт для всех** | — | OpenAI |
| HeyGen | сайт открывается (02.2026) | BY-карты и Белкарт не проходят | vc.ru |
| Kling | не подтверждено | Белкарт — нет (Stripe); Visa/MC — зависит от банка | DTF (09.2026) |
| Canva | не подтверждено (РФ — блок с 2022) | не подтверждено | AIN/Habr |
| Figma | free — вероятно да (по аналогии с РФ) | новые платные — нет (РФ) | Figma Help |
| Kandinsky (ГигаЧат) | российский сервис, бесплатен | не требуется | 3DNews |
| SaluteSpeech | российский сервис | бесплатно для физлиц | Sber |

### Cited Findings
- ElevenLabs — Беларусь в списке ограниченных стран — [ElevenLabs](https://elevenlabs.io/docs/help-center/legal/do-you-restrict-access-to-the-service-and-platform-for-any-specific-countries).
- Gemini Apps — Беларуси и России нет в списке стран — [Google](https://support.google.com/gemini/answer/13575153?hl=en).
- Kling из BY: Белкарт Stripe не принимает; Visa/MC белорусских банков — по-разному: карты санкционных банков отклоняются сразу, у других международные онлайн-платежи могут быть выключены или лимитированы; обход — карта зарубежного банка на своё имя или посредник (статья — реклама посредника Payholder, «по состоянию на сентябрь 2026») — [DTF](https://dtf.ru/howto/5207337-oplata-kling-ai); российские карты Kling не принимает с запуска — [РБК Компании](https://companies.rbc.ru/news/tAFkBZ8Dk4/kak-oplatit-kling-ai-iz-rossii-v-2026-godu-aktualnyie-sposobyi/); klingai.com теперь редиректит на kling.ai — [vc.ru](https://vc.ru/services/2754205-kak-oplatit-kling-ai-iz-rossii).
- HeyGen из BY: карта отклоняется шлюзом Stripe/Chargebee; обходы — зарубежная карта (Казахстан, Армения, Грузия, ЕС; KYC строже, пополнение 5–15%), предоплаченные виртуальные карты (Stripe отклоняет 60–80%, комиссия 10–15%), посредники; покупать «безлимитные» аккаунты в Telegram — обычно краденые — [vc.ru](https://vc.ru/services/2726330-oplata-heygen-iz-rossii-i-belarusi) (статья продвигает посредника).
- Wise не открывает счета резидентам Беларуси из-за санкций (это закрывает один из «типовых» обходов) — [Wise Help](https://wise.com/help/articles/4MI2tcuZgzOMNKGzf5nd9J/i-cant-sign-up-for-wise-in-belarus).
- Обзор способов оплаты нейросетей из РФ на 2026 (9 способов с рисками) — [Habr](https://habr.com/ru/articles/1037638/) (не прочитан полностью).

### Inferences
- Практический порядок для соло-фаундера в BY: сначала бесплатные/доступные (Instagram Edits, CapCut Free, Kandinsky, SaluteSpeech, свой рендер каруселей), затем — один платный «универсальный» доступ через агрегатор/посредника к Veo/Kling, только если тест показал пользу. Подписки, требующие Stripe с BY-карты, планировать как «может не пройти».
- Использование гео-заблокированных сервисов через VPN/посредников (ElevenLabs, Firefly) нарушает их условия — риск бана аккаунта без возврата; для бизнес-процесса это хрупкая зависимость.

### Gaps
- Не найдено ни одного источника по Беларуси для Canva, Photoroom, Claid, CapCut, Instagram Edits AI-функций, Runway, Hailuo, Higgsfield, Captions.
- Белорусские обзоры (marketing.by и т.п.) по AI-инструментам для SMM не нашлись — поиск выдал только российские материалы.
- Принимают ли App Store / Google Play в Беларуси оплату in-app подписок (обходной путь для CapCut/Photoroom/Captions) — не проверено.
