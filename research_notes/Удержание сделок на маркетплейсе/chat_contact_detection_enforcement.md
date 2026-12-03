# Контакты в чатах и объявлениях маркетплейсов: обнаружение, маскирование, блокировка и наказания за сделки вне платформы

> Методика и ограничения. Поиск шёл 2026-10-26. Firecrawl был без кредитов, поэтому использовались WebSearch и WebFetch. Часть страниц ответила 403 (help.fiverr.com, support.grailed.com, bezformata) или пришла нечитаемым PDF. Такие факты взяты из поисковых сниппетов официальных страниц и помечены «(сниппет)». Метки: **[ОФИЦ]** — справка или правила самой платформы; **[СМИ]** — пресса; **[ВТОР]** — блоги, вендоры, гайды; **[АНЕКДОТ]** — форумы, Trustpilot, отзывы.

## 1. Как платформы обращаются с контактами в чате, описаниях и фото

### Takeaway
Почти все крупные площадки запрещают передавать контакты ради сделки вне платформы. Различаются три вещи:
- момент, когда контакт становится доступен: Airbnb раскрывает телефон только после подтверждённой брони, eBay выдаёт временный email-алиас;
- насколько жёстко работает фильтр: Airbnb блокирует сообщение целиком, Авито «скрывает» его;
- лестница наказаний: Grailed ведёт Account Health и снижает видимость, Upwork берёт плату за «выкуп» клиента.

Главный аргумент в коммуникации с пользователем у всех один: вне площадки вы теряете защиту покупателя.

### Cited Findings
**Airbnb**
- [ОФИЦ] Система может блокировать отправку сообщения, если находит «слова или числа, которые могут содержать контактную информацию, отсылки к другим сайтам, внешние ссылки», а также нарушения политики off-platform и прозрачности сборов. Пользователя могут попросить удалить такой текст. — [Airbnb Help 1121](https://www.airbnb.com/help/article/1121) (сниппет); [Airbnb Help 209](https://www.airbnb.com/help/article/209)
- [ОФИЦ] До подтверждения брони хост не вправе предлагать гостю общаться вне Airbnb, через мессенджер, SMS или другую платформу. — [Airbnb Help 209](https://www.airbnb.com/help/article/209)
- [ОФИЦ] Телефон хоста, адрес жильё и инструкцию по заезду видят только гости с подтверждённой бронью: эти данные приходят в письме-подтверждении и появляются во вкладке Trips. — [Airbnb Help 4116](https://www.airbnb.com/help/article/4116)
- [ОФИЦ] Телефон гостя тоже доступен хосту только после подтверждения брони. Некоторым гостям Airbnb выдаёт временный номер: он включается при подтверждении и перестаёт работать через 2 дня после выезда. — [Airbnb Help 4155](https://www.airbnb.com.au/help/article/4155) (сниппет)
- [ОФИЦ] Гость, который платит вне Airbnb, теряет защиту AirCover. Для отелей есть исключение: депозиты и сборы вне платформы допустимы, если они раскрыты в объявлении или в разбивке цены. — [Airbnb Help 209](https://www.airbnb.com/help/article/209)
- [ВТОР] По документации интегратора Conduit, Airbnb отклоняет сообщение целиком, частичной доставки нет. Отказ возможен даже без явного номера или адреса, если текст «подразумевает» перенос разговора, брони или оплаты за пределы Airbnb. Маскировка формата, по их словам, не помогает, и платформа «может всё равно распознать». — [Conduit docs](https://docs.conduit.ai/setting-up-conduit/airbnb-messaging)

**eBay**
- [ОФИЦ] Member-to-Member Contact Policy запрещает предлагать купить или продать вне eBay. Запрещено и делиться личными данными, кроме имени: email, телефоном, платёжными реквизитами, ссылками на соцсети. Правило действует во всех сообщениях, включая My Messages и Best Offer, а также в объявлениях, отзывах и обзорах. — [eBay M2M contact policy](https://ebay.co.uk/help/policies/member-behavior-policies/membertomember-contact-policy?id=4262) (сниппет)
- [ОФИЦ] eBay может мониторить переписку на мошенничество, спам и нарушения политик и хранит копии всех сообщений. Вместо личного email покупателю показывается алиас вида `...@members.ebay.com`, уникальный для пары «продавец–покупатель». Продавец может подключить служебный телефон поддержки, но только как бизнес-линию для вопросов после покупки. Ссылки из объявлений за пределы eBay запрещены. Исключения: видео товара, сервисы грузоперевозки, обязательная юридическая информация. — [eBay M2M](https://ebay.co.uk/help/policies/member-behavior-policies/membertomember-contact-policy?id=4262) (сниппет)
- Источники расходятся в сроке жизни алиаса. Одна страница справки упоминает «14 дней после продажи», пользователь форума пишет «около года». — [eBay community](https://community.ebay.com/t5/Selling/Member-to-Member-contact-policy-How-do-I-request-a-sellers-e/td-p/31753061) [АНЕКДОТ]

**Etsy**
- [ОФИЦ] House Rules: в Messages нельзя передавать личные контакты, финансовую информацию, внешние ссылки и **QR-коды** ради сделки вне платформы. Обсуждение заказа должно идти через Etsy Messages. Под кейс-систему подпадают только покупки через checkout Etsy. — [Etsy House Rules (buyers)](https://www.etsy.com/legal/buyers/)
- [АНЕКДОТ] Продавцы на форуме рассказывают, что за fee avoidance у них отключали отправку сообщений, а за повторный спам отключали навсегда. — [Etsy community «Messaging Has been Disabled»](https://community.etsy.com/t5/Technical-Issues/Messaging-Has-been-Disabled/m-p/143724200/highlight/true)

**Fiverr**
- [ОФИЦ] Community Standards, раздел Off-platform policy: нельзя делиться email, телефоном и сторонними мессенджерами ради работы вне Fiverr, направлять пользователей на внешние платформы и предлагать иные способы оплаты. Аккаунтам-нарушителям грозит «permanent suspension». — [Fiverr Off-platform policy](https://help.fiverr.com/hc/en-us/articles/38728907371665) (сниппет, сама страница отдала 403); [Policy Violations Explained](https://help.fiverr.com/hc/en-us/articles/48022851354385-Policy-Violations-Explained)
- [ОФИЦ] При ограничении аккаунта (например, после проваленной проверки личности) пользователь может переписываться только с покупателями, у которых есть активный заказ. — [Fiverr Account restrictions](https://help.fiverr.com/hc/en-us/articles/34551010553489-Account-restrictions) (сниппет)
- [АНЕКДОТ / форум Fiverr] Предупреждение выдаётся за нарушение правил, и одно предупреждение «обычно не имеет серьёзных последствий». — [Fiverr community blog, 2025-06](https://community.fiverr.com/public/blogs/warnings-restrictions-flags-and-disabled-what-do-they-all-mean-2025-06-02)

**Upwork**
- [ОФИЦ] Circumvention — это перевод оплаты за пределы Upwork без уплаты conversion fee. Upwork называет это серьёзным нарушением раздела 7 User Agreement и грозит блокировкой аккаунта. Исключений два: уплаченный conversion fee и клиенты, которые пришли со стороны по программам «Bring Your Own». — [Upwork Support «Why Can't I Get Paid Directly»](https://support.upwork.com/hc/en-us/articles/360048105134)
- [АНЕКДОТ, цитата ToS 2022 на форуме] Non-Circumvention Period длится 24 месяца с начала отношений. Conversion fee составляет 13,5% от оценки заработка за 12 месяцев, минимум $1 000, максимум $50 000; после двух лет плата символическая, $1. Цифры нужно сверить с текущим User Agreement. — [Upwork community 2022](https://community.upwork.com/t5/Freelancers/TOS-Change-Never-Announced/td-p/1151243/page/2); [Upwork «What is Circumvention» 2021](https://community.upwork.com/t5/Announcements/What-is-Circumvention-Table-Community-Resource/ba-p/865358)

**Vinted**
- [ОФИЦ] Community standards: всё общение ведётся внутри Vinted, личные и финансовые данные в сообщениях не передаются. Покупка в обход Vinted, например прямым банковским переводом, лишает защиты покупателя. Если собеседник просит уйти из Vinted или присылает реквизиты скриншотом, по SMS или email, на него нужно пожаловаться. — [Vinted UK help 349](https://www.vinted.co.uk/help/349); [Vinted AU help 349](https://www.vinted.com.au/help/349)

**Depop**
- [ВТОР] Попытки оплаты вне приложения — один из главных поводов для блокировки. По словам вторичных источников, автоматика Depop сканирует описания, сообщения **и изображения**. Временная блокировка длится от нескольких дней до нескольких недель, за тяжёлые или повторные нарушения аккаунт деактивируют насовсем. Официальная справка Depop в выдачу не попала. — [Vendoo](https://blog.vendoo.co/depop-account-suspended-what-you-need-to-know); [Closo](https://closo.co/blogs/beginner-guides-how-tos/the-silence-of-the-ban-surviving-a-depop-account-suspension)

**Grailed**
- [ОФИЦ] «Offsite activity» — это любая попытка поделиться контактами или перенести разговор или сделку с сайта. Она отражается в **Account Health**. Grailed может снизить видимость объявлений, заблокировать аккаунт или удалить пользователя насовсем. На сделки вне сайта Purchase Protection не распространяется. Пользователь получает отдельное уведомление «offsite activity warning». — [Grailed: What is an offsite activity warning?](https://support.grailed.com/hc/en-us/articles/30283091694093-What-is-an-offsite-activity-warning) (сниппет, страница отдала 403)

**Poshmark**
- [ОФИЦ] Публиковать личные контакты в публичных местах (комментарии, листинги) запрещено. Сделка, начатая на Poshmark, включая торг, должна завершиться на Poshmark. Нельзя просить связаться по телефону, email и иными способами вне платформы. Покупка или продажа не через checkout Poshmark считается запрещённой «offline transaction». Приватного чата до покупки нет: общение идёт через публичные комментарии и предложения (это по вторичному источнику). — [Poshmark Community Guidelines](https://poshmark.com/community_guidelines) (страница, вероятно, ~2023 г.); [Poshmark support 348084547](https://support.poshmark.com/s/article/348084547?language=en_US); [Closo](https://closo.co/blogs/community/how-to-contact-a-seller-on-poshmark-step-by-step-guide-2025) [ВТОР]

**StockX**
- [ОФИЦ] В Enforcement Policy нарушением названы «off-platform solicitation» и попытки обойти защитные механизмы маркетплейса. Серьёзные нарушения ведут к усиленной проверке и санкциям, но конкретных шагов в найденном тексте нет. Модель StockX анонимна по устройству: покупатель и продавец не общаются напрямую, всё идёт через аутентификацию StockX. — [StockX Enforcement Policy](https://stockx.com/lp/enforcement-policy/) (сниппет)

**Авито**
- [СМИ] «Защита номера»: в объявлении показывается временный подменный номер, который периодически меняется и переадресует звонок на реальный. Звонки с сомнительных номеров отсеиваются. С февраля 2022 г. защита включена у всех частных продавцов во всех категориях, кроме «Резюме», и отключить её нельзя. Раньше она работала только в «Авто» и «Недвижимости». Цель — защита от спама, мошенников и парсеров, которые собирают номера на продажу: номер нельзя привязать к аккаунту. По тестам Авито, спам-звонков стало **не менее чем на 40% меньше** (данные самой компании). — [Т—Ж](https://t-j.ru/news/avito-anonymous/); [Anti-Malware, 2022-02-09](https://www.anti-malware.ru/news/2022-02-09-114534/38151); [Mobile-review](https://mobile-review.com/all/press_releases/avito-zashhitil-nomera-vseh-chastnyh-prodavczov/)
- [СМИ] Часть продавцов осталась недовольна обязательной защитой номера (так написано в заголовке источника). — [Anti-Malware, 2022](https://www.anti-malware.ru/news/2022-02-09-114534/38151)
- [ОФИЦ-продукт] Можно выбрать способ связи «Только сообщения»: тогда кнопки звонка и показа телефона пропадают. — [Т—Ж](https://t-j.ru/news/avito-anonymous/); [Lifehacker](https://lifehacker.ru/pokupka-na-avito/)
- [СМИ] Представитель безопасности Авито: перевод общения в сторонний мессенджер — «знак» мошенничества. Сейчас за это выносится предупреждение, а в будущем планируются штрафы «и вплоть до блокировки». Новость примерно 2026 г., точную дату и вступление штрафов в силу проверить не удалось. — [Bezformata/Екатеринбург](https://ekaterinburg.bezformata.com/listnews/avito-nachnet/157960866/) (сниппет, страница 403)
- [ВТОР] Автофильтр распознаёт в тексте объявлений цифровые последовательности, похожие на номер. Сообщения с номером в чате «скрываются фильтром» и не доходят до получателя. Попытки обойти фильтр приводят к временной заморозке аккаунта или ограничению чата. Изображения тоже проходят модерацию, хотя OCR читает их не всегда. — [Авито Гид](https://avito-guide.ru/articles/k/ka/kak-na-avito-napisat-nomer-telefona-v-soobshchenii.html); [Авито Гид (описание)](https://avito-guide.ru/articles/k/ka/kak-ukazat-nomer-telefona-na-avito-v-opisanii.html)
- [ВТОР] Ссылка на внешний ресурс или номер, написанный буквами, могут быть расценены системой как мошенническая схема. Ограничение переписки срабатывает автоматически, а при блокировке за мошенничество телефоны и устройства уходят в чёрный список. — [e-vito.ru](https://e-vito.ru/avito-blokiruet-soobshheniya-pochemu-vveli-ogranichenie-na-otpravku-i-kak-ego-obojti/)
- [СМИ] Авито тестирует «личные чаты» с отдельным от основного профилем. Это легальный внутренний канал вместо ухода в мессенджеры. — [vc.ru](https://vc.ru/services/3210229-avito-testiruet-lichnye-chaty-dlya-obshcheniya)

**Куфар (Беларусь)**
- [ОФИЦ] Куфар советует переписываться только через «Центр сообщений» в профиле. Просьба указать номер карты и ссылка, присланная в Viber или Telegram, — признак мошенничества. Настоящий заказ с «Куфар Оплатой» виден в разделе «Мои заказы». Поддержка Куфара никогда не пишет в мессенджерах. — [Куфар helpcenter 274879](https://helpcenter.kufar.by/knowledge_base/item/274879); [Куфар 267950](https://helpcenter.kufar.by/knowledge_base/item/267950); [Куфар 274912](https://helpcenter.kufar.by/knowledge_base/item/274912)
- [ОФИЦ] При «Куфар Оплате и Доставке» деньги покупателя замораживаются на счёте банка-партнёра и переводятся продавцу после получения товара. При отказе покупателя площадка компенсирует продавцу доставку. — [Куфар 267950](https://helpcenter.kufar.by/knowledge_base/item/267950); [safety.kufar.by](https://safety.kufar.by/sellers)
- Публичного описания автофильтра контактов в чате Куфара не найдено.

**Wildberries**
- [СМИ, 2023] В тестовых чатах продавца с покупателем было запрещено собирать персональные данные, переманивать в другие магазины, соцсети и мессенджеры и обмениваться контактами. За попытку получить контакт покупателя полагался штраф **25 000 ₽**, за нарушения — приостановка работы. — [Forbes.ru](https://www.forbes.ru/biznes/485851-wildberries-zapustit-caty-prodavcov-s-pokupatelami-i-nacal-ih-testirovanie); [ADPASS](https://adpass.ru/wildberries-razreshit-poboltat-prodavtsam-s-pokupatelyami-osobenno-boltlivyh-oshtrafuyut-na-25-tys-rublej/); [Oborot](https://oborot.ru/news/wildberries-testiruet-chaty-prodavcov-s-pokupatelyami-tam-predusmotreny-nabor-pravil-i-shtrafy-i181310.html)
- [СМИ] WB штрафует на **50 000 ₽** за контакты продавца на упаковке или флаере с призывом оставить отзыв. Это офлайн-канал утечки, вкладыш в посылке. — [Oborot](https://oborot.ru/news/shtraf-50-tysyach-pishut-chto-wildberries-teper-nakazyvaet-za-kontakty-prodavca-na-upakovke-tovara-ili-flaere-s-prizyvom-ostavit-otzyv-i178028.html)
- [ВТОР, 2026-07, единственный источник] Якобы продавцу теперь разрешено передавать собственные телефон, email и сайт, а штраф за это отменён. Требует проверки в WB Partners. — [br-code.ru](https://br-code.ru/2026/07/27/gde-najti-chat-s-prodavczom-na-wildberries/)

**Ozon**
- [ВТОР] Чат с покупателями запустили в начале 2021 г. В конце 2022 г. у части пользователей переписку отключили «в целях безопасности» и оставили её там, где общение необходимо, например при доставке силами продавца. Правила общения с покупателями распространяются и на ответы на отзывы. — [zapuski.com](https://zapuski.com/blog/otvety-otzyvy-wb-ozon-prodavcu.html) (сводка поиска)

### Inferences
- Сделать контакт бесполезным до оплаты надёжнее и спокойнее для пользователя, чем ловить контакты в тексте. Так работают подменный номер Авито, временный номер Airbnb (живёт до выезда + 2 дня) и email-алиас eBay.
- В fashion-ресейле (Grailed, Depop, Vinted, Poshmark) первый аргумент — «вне платформы нет защиты покупателя». Наказания там мягче и встроены в рейтинг: у Grailed Account Health влияет на видимость.
- На российских маркетплейсах (WB, Ozon) продавцам грозят деньгами (штраф 25–50 тыс. ₽) либо чат просто отключают, а не подключают тонкую фильтрацию.

### Gaps
- Юла: правил о контактах в чате не найдено. Отдельный поиск не делался из-за лимита запросов.
- Точный текст предупреждения в чате Авито и официальная страница support.avito.ru о контактах в сообщениях не найдены.
- Текущие правила Fiverr и Grailed проверены только по сниппетам: страницы отдали 403.

## 2. Кто скрывает реальный телефон (виртуальные и подменные номера) и зачем

### Takeaway
Авито подменяет номер у всех частных продавцов: защита от спама и парсинга, минимум −40% спам-звонков по своим данным. Airbnb открывает телефон и адрес только после подтверждения брони и иногда выдаёт временный номер. eBay заменяет email алиасом. Poshmark и StockX вообще не дают приватного канала до сделки.

### Cited Findings
- Авито: подменный номер периодически меняется, его нельзя связать с аккаунтом, отключить нельзя. Цель — сорвать массовый сбор номеров и спам, эффект не менее 40% (тест Авито). — [Т—Ж](https://t-j.ru/news/avito-anonymous/); [Anti-Malware 2022](https://www.anti-malware.ru/news/2022-02-09-114534/38151)
- Airbnb: временный номер гостя активен с момента подтверждения брони до 2 дней после выезда. — [Airbnb Help 4155](https://www.airbnb.com.au/help/article/4155) (сниппет)
- Airbnb: по мнению вторичного источника, номера до подтверждения скрыты, чтобы не бронировали в обход. — [Zeevou](https://zeevou.com/blog/no-email-alias-to-your-airbnb-guests-do-you-really-need-it/) [ВТОР]
- eBay: email-алиас `@members.ebay.com`, уникальный для пары пользователей. — [eBay M2M](https://ebay.co.uk/help/policies/member-behavior-policies/membertomember-contact-policy?id=4262) (сниппет)
- Патент USPTO описывает временные обфусцированные телефонные номера: они маршрутизируют вызов на реальный и истекают при отсутствии коммуникации. Это prior art подхода. — [USPTO patent 8391798](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8391798)

### Inferences
- Подменный номер решает две задачи: безопасность (спам, мошенники) и удержание сделки, потому что звонок идёт через платформу и логируется. Официально Авито говорит только о безопасности.

### Gaps
- Нет данных, как подменный номер Авито повлиял на долю сделок вне платформы.

## 3. Подходы к обнаружению и приёмы обхода

### Takeaway
Базовый уровень — регулярки и словари: телефоны, email, ссылки, названия мессенджеров. Над ним ML-скоринг намерения уйти с платформы и OCR изображений. Главная проблема — обфускация: цифры словами, разделители, подмена символов, эмодзи, Unicode, текст на картинках. Паттерн-фильтр не видит намерения («пишите напрямую»), поэтому продвинутые системы оценивают контекст и отправляют спорное человеку.

### Cited Findings
- [АКАДЕМ] На фриланс-платформе для каждого чата считали «disintermediation score». Веса «чувствительных слов» обучали на большом массиве прошлых сделок. Для каждого сообщения веса суммировались, а в качестве оценки задания бралось максимальное значение по всем сообщениям: одно явное сообщение важнее частоты. — [Gu, Wharton Mack Institute working paper](https://mackinstitute.wharton.upenn.edu/wp-content/uploads/2021/03/Gu-Grace_Technology-and-Disintermediation-in-Online-Marketplaces.pdf) (по сводке поиска, PDF не прочитан)
- [АКАДЕМ] Gu & Zhu, *Management Science* 2021, RCT на фриланс-маркетплейсе. Рост доверия к платформе помогает нанимать более качественных фрилансеров. Но при «достаточно высоком» доверии растёт и уход с платформы, и он съедает прирост выручки. Склонность к обходу сильно различается между клиентами и фрилансерами. — [Management Science, DOI 10.1287/mnsc.2020.3583](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.2020.3583); [SUFE summary](https://academicnewsletter.sufe.edu.cn/info/390411)
- [АКАДЕМ] Исследование на данных Airbnb: скрытие телефонов хостов в тексте объявлений измеримо не снизило сделки вне платформы, потому что стороны обмениваются контактами сразу после первой сделки на платформе. — [BU Platform Strategy 2022, paper 37](https://questromworld.bu.edu/platformstrategy/wp-content/uploads/sites/49/2022/07/PlatStrat2022_paper_37.pdf) (по сводке поиска, PDF вернул 403; авторство и цифры не проверены)
- [ВТОР, вендор] Обход фильтров вроде Airbnb: номер записывают буквами. Вендор модерации ловит контакты, замаскированные подменой символов и пробелами. Сначала AI-шаг нормализует обфусцированный email к обычному виду, затем идёт классификация. — [Sharetribe Academy](https://www.sharetribe.com/academy/how-to-discourage-people-from-going-around-your-payment-system/); [Lasso Moderation PII detection](https://www.lassomoderation.com/features/text-moderation/pii-detection/)
- [ВТОР] Контент-фильтр «никогда не поймает намерение»: он видит шаблоны контактов, но не фразы вроде «напишите нам напрямую». Поэтому нужны ML/NLP-модели контекста, а помеченные кейсы уходят на ручную проверку. — [Mercur](https://www.mercurjs.com/marketplace-academy/marketplace-disintermediation); [LatentView](https://www.latentview.com/blog/how-to-prevent-disintermediation-at-the-marketplace/)
- [АКАДЕМ, смежная область] Для объявлений, связанных с трафикингом, собран датасет из 100 000 состязательно отформатированных телефонов. Техники обфускации: подмена символов и слов, разделители, эмодзи, Unicode. — [arXiv 2605.04080](https://arxiv.org/pdf/2605.04080) (по сводке поиска)
- [ВТОР] Обфускация на Авито: номер буквами, ссылки, картинки с текстом. Фильтр реагирует и на номер буквами. OCR картинок «не всегда корректен», но изображения модерируются. — [e-vito.ru](https://e-vito.ru/avito-blokiruet-soobshheniya-pochemu-vveli-ogranichenie-na-otpravku-i-kak-ego-obojti/); [Авито Гид](https://avito-guide.ru/articles/k/ka/kak-na-avito-napisat-nomer-telefona-v-soobshchenii.html)
- [ОФИЦ] Etsy отдельно запрещает QR-коды, то есть контакт в изображении. — [Etsy House Rules](https://www.etsy.com/legal/buyers/)
- [ВТОР] Depop сканирует описания, сообщения и изображения. — [Vendoo](https://blog.vendoo.co/depop-account-suspended-what-you-need-to-know)
- [ВТОР] Airbnb отклоняет сообщения по смыслу («подразумевает перенос»), а не только по шаблону. Это указывает на классификатор намерения поверх регулярок. — [Conduit docs](https://docs.conduit.ai/setting-up-conduit/airbnb-messaging)

### Inferences
- Рабочая схема для ichiba из нескольких слоёв:
  1. нормализация текста: слова-цифры «восемь девять…», удаление пробелов, точек и эмодзи между символами, гомоглифы кириллица↔латиница, «t . me» → «t.me»;
  2. регулярки на телефон, email, @handle, t.me / instagram / wa.me / vk.com, номера карт;
  3. оценка намерения с порогом по максимуму в диалоге;
  4. OCR фото объявлений на QR и текст;
  5. ручная проверка пограничных случаев.
- Схема Gu «максимум по сообщениям» хорошо подходит для отбора диалогов на ручную проверку.

### Gaps
- Публичных инженерных статей Авито на Хабре именно о детекции контактов в чате не нашлось. Хабр-статья 937022 не загрузилась.
- Метрик precision/recall для детекторов контактов у крупных площадок в открытом доступе не найдено.

## 4. Лестницы наказаний и как платформы о них сообщают

### Takeaway
Типичная лестница: блокировка или скрытие конкретного сообщения → предупреждение → ограничение функций (отключение чата, переписка только по активным заказам) → снижение видимости (Grailed) → временная, затем постоянная блокировка. Есть и денежные меры: Upwork берёт conversion fee до $50k, WB штрафует продавцов на 25–50 тыс. ₽. Авито заявляло о планах штрафовать.

### Cited Findings
- Grailed [ОФИЦ]: warning → Account Health → снижение видимости листингов → блокировка → удаление навсегда. — [Grailed](https://support.grailed.com/hc/en-us/articles/30283091694093-What-is-an-offsite-activity-warning) (сниппет)
- Fiverr [ОФИЦ]: обычный путь — предупреждение, затем ограничения при повторе. За off-platform грозит permanent suspension. При ограничении переписка разрешена только по активным заказам. — [Fiverr Policy Violations](https://help.fiverr.com/hc/en-us/articles/48022851354385-Policy-Violations-Explained); [Fiverr Account restrictions](https://help.fiverr.com/hc/en-us/articles/34551010553489-Account-restrictions) (сниппеты)
- Upwork [ОФИЦ + форум]: блокировка аккаунта либо легальный выкуп через conversion fee (13,5%, $1k–$50k, в течение 24 мес.; цифры из ToS 2022). — [Upwork Support](https://support.upwork.com/hc/en-us/articles/360048105134); [Upwork community 2022](https://community.upwork.com/t5/Freelancers/TOS-Change-Never-Announced/td-p/1151243/page/2)
- Etsy [АНЕКДОТ]: отключение возможности писать сообщения, временно или навсегда. — [Etsy community](https://community.etsy.com/t5/Technical-Issues/Messaging-Has-been-Disabled/m-p/143724200/highlight/true)
- Airbnb [ВТОР]: за нарушение off-platform policy возможна блокировка аккаунта. В сообществе обсуждаются письма «off platform violation letter». — [Guesty](https://help.guesty.com/hc/en-gb/articles/32079380971805-Troubleshooting-Airbnb-communication-sync); [Airbnb community](https://community.withairbnb.com/t5/Support-with-your-bookings/off-platform-violation-letter/m-p/2022977) [АНЕКДОТ]
- Авито [СМИ/ВТОР]: предупреждение; планируются штрафы «вплоть до блокировки». Ограничение чата или заморозка срабатывают автоматически, при мошенничестве телефоны и устройства попадают в чёрный список. — [Bezformata](https://ekaterinburg.bezformata.com/listnews/avito-nachnet/157960866/) (сниппет); [e-vito.ru](https://e-vito.ru/avito-blokiruet-soobshheniya-pochemu-vveli-ogranichenie-na-otpravku-i-kak-ego-obojti/)
- Wildberries [СМИ 2023]: штраф 25 000 ₽ за попытку получить контакт и приостановка сотрудничества; 50 000 ₽ за контакты на упаковке или флаере. — [Forbes.ru](https://www.forbes.ru/biznes/485851-wildberries-zapustit-caty-prodavcov-s-pokupatelami-i-nacal-ih-testirovanie); [Oborot](https://oborot.ru/news/shtraf-50-tysyach-pishut-chto-wildberries-teper-nakazyvaet-za-kontakty-prodavca-na-upakovke-tovara-ili-flaere-s-prizyvom-ostavit-otzyv-i178028.html)
- Depop [ВТОР]: временная блокировка на дни или недели, затем постоянная деактивация. Повторная регистрация считается ban evasion. — [Vendoo](https://blog.vendoo.co/depop-account-suspended-what-you-need-to-know); [Closo](https://closo.co/blogs/beginner-guides-how-tos/the-silence-of-the-ban-surviving-a-depop-account-suspension)
- Коммуникация с пользователем. Почти все объясняют запрет потерей защиты: AirCover у Airbnb, Purchase Protection у Grailed, buyer protection у Vinted, кейс-система Etsy, «eBay не сможет помочь». — источники выше

### Inferences
- Для небольшой площадки разумна мягкая лестница в духе Grailed: предупреждение, понижение в выдаче, блокировка. Денежные штрафы (WB, Upwork) работают только там, где у платформы есть деньги продавца или продавец сильно от неё зависит.

### Gaps
- Нет официальных данных о числе страйков до блокировки ни у одной площадки.

## 5. Что работает, а что раздражает честных пользователей

### Takeaway
Измеренных данных мало. Авито: минимум −40% спама от подменных номеров. Исследование на данных Airbnb: скрытие телефона в листинге не снизило уход с платформы. Gu & Zhu: чем больше доверие, тем больше обход. Из жалоб: Airbnb отклоняет сообщения целиком без объяснения, продавцы Авито недовольны обязательной защитой номера, интеграторов блокируют как спам. Законные нужды — адрес доставки, телефон для курьера — платформы закрывают раскрытием контакта после оплаты, а не ослаблением фильтра.

### Cited Findings
- Защита номера на Авито: не менее −40% спам-звонков (тест компании, независимой проверки нет). — [Т—Ж](https://t-j.ru/news/avito-anonymous/)
- Недовольство продавцов обязательной защитой номера. — [Anti-Malware 2022](https://www.anti-malware.ru/news/2022-02-09-114534/38151)
- Скрытие телефонов хостов в листингах Airbnb не дало измеримого снижения off-platform, потому что контакты обмениваются после первой сделки (не верифицировано). — [BU PlatStrat 2022 paper 37](https://questromworld.bu.edu/platformstrategy/wp-content/uploads/sites/49/2022/07/PlatStrat2022_paper_37.pdf)
- Компромисс доверия и обхода (RCT). — [Gu & Zhu 2021, Management Science](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.2020.3583)
- Airbnb отклоняет сообщение целиком, даже без явного контакта. Вендор советует сокращать текст и убирать упоминания других каналов. — [Conduit docs](https://docs.conduit.ai/setting-up-conduit/airbnb-messaging) [ВТОР]
- [АНЕКДОТ] Сообщения host-софта через сторонние системы блокировались Airbnb как спам, поддержка не помогла. — [Airbnb community: Whitelisting an email address](https://community.withairbnb.com/t5/Community-cafe/Whitelisting-an-email-address/m-p/1548072)
- Законная потребность в контакте во многих странах предусмотрена законом. Zeevou упоминает, что раскрытие контактной информации бывает обязательным по закону. — [Zeevou](https://zeevou.com/blog/no-email-alias-to-your-airbnb-guests-do-you-really-need-it/) [ВТОР]
- Ozon в 2022 г. вообще отключил часть чатов «в целях безопасности» и оставил их только там, где общение необходимо, например для доставки продавцом. — [zapuski.com](https://zapuski.com/blog/otvety-otzyvy-wb-ozon-prodavcu.html) [ВТОР]
- Куфар решает задачу адреса и доставки внутри продукта: «Куфар Оплата и Доставка», эскроу банка-партнёра, выдача в почтовом отделении. Обменивать адрес в чате не нужно. — [Куфар 267950](https://helpcenter.kufar.by/knowledge_base/item/267950)

### Inferences
- Самые «дружелюбные» решения убирают саму нужду в контакте: встроенная доставка с эскроу (Куфар), автоматическое раскрытие после оплаты (Airbnb), алиасы (eBay). Так фильтр не мешает честному обмену адресом после заказа.
- Блокировка без объяснения (Airbnb) раздражает больше всего. Лучше подсвечивать фрагмент и объяснять причину: «вне платформы нет защиты».

### Gaps
- Опубликованных долей ложных срабатываний (false positive rate) у какой-либо крупной площадки не найдено.
- Не найдено количественных данных о том, сколько сделок «утекает» после введения фильтров на Авито, Etsy или Fiverr.
