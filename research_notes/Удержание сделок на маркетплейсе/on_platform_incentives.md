# Стимулы завершать сделку на платформе (value-added services против ухода в Telegram/Instagram)

> Состояние на 2026-10-26. Ограничение по сбору: Firecrawl закончил кредиты, часть официальных справок (Upwork, Vinted help) отдала 403/пустую навигацию, поэтому ряд фактов взят из поисковых выдержек и вторичных источников; это отмечено. «Официально» = справка/пресс-релиз/политика платформы; «вторично» = блог, СМИ; «анекдот» = единичная жалоба/мнение.

## 1. Как площадки устроены с защитой покупателя и что теряет покупатель при оплате вне платформы

### Takeaway
Почти везде один и тот же рычаг: защита (возврат, споры, проверка подлинности) действует только если деньги прошли через чекаут платформы, и это прямо написано в правилах (eBay, Etsy, Poshmark, Upwork). Kufar в Беларуси делает то же самое без лицензии на хранение денег: деньги резервируются на транзитном счёте банка-партнёра (МТБанк) до получения посылки.

### Cited Findings
**Kufar (Беларусь) — официально**
- «Куфар Оплата» работает только для товаров с «Куфар Доставкой»; покупатель платит картой, деньги резервируются на транзитном счёте банка-партнёра, продавец получает их только после того, как покупатель забрал посылку — [Kufar: Куфар Оплата для покупателя](https://helpcenter.kufar.by/knowledge_base/item/267959); [Kufar: Преимущества Куфар Оплаты](https://helpcenter.kufar.by/knowledge_base/item/267958) (статья обновлена 25.10.2026).
- Возврат денег и комиссии на карту, если заказ отменён любой стороной, не доставлен или покупатель отказался от посылки; срок возврата до 5 банковских дней — [Kufar Доставка](https://dostavka.kufar.by/).
- Kufar не хранит платёжные реквизиты, данные защищены по PCI DSS — [Kufar: Преимущества Куфар Оплаты](https://helpcenter.kufar.by/knowledge_base/item/267958).
- Партнёр-банк по онлайн-оплате — МТБанк (новость о запуске; дата старая, указанная там комиссия 2% устарела) — [МТбанк](https://www.mtbank.by/about/news/kufar-i-mtbank-zapustili-servis-online-oplaty-5327-p/); на странице доставки МТБанк упомянут в одном разделе, в другом — «банк-партнёр» — [Kufar Доставка](https://dostavka.kufar.by/).
- Комиссия за онлайн-оплату платит покупатель: 3% (мин. 0,49 BYN); при оплате «Куфар Картой» 1,5% — [Kufar](https://helpcenter.kufar.by/knowledge_base/item/267958).
- Позиционирование Kufar для покупателя: «один раз привязать карту — дальше оплата в один клик»; «оплата показывает серьёзность намерений»; «золотая середина, когда продавец не отправляет без предоплаты, а покупатель не хочет наложенный платёж» — [Kufar](https://helpcenter.kufar.by/knowledge_base/item/267958).
- Kufar отдельно учит отличать настоящий заказ от мошеннического: фейковые «страницы предоплаты» со ссылкой, где просят ввести карту; статус заказа проверять только в профиле — [Kufar: как отличить настоящий заказ](https://helpcenter.kufar.by/knowledge_base/item/274883). (Т.е. защита работает и как анти-фрод аргумент: «ссылки на оплату вне Kufar = мошенники».)

**Avito (Россия)**
- «Самовывоз с онлайн-оплатой»: покупатель платит заранее (карта/СБП/кредит), при встрече называет продавцу код; пилот с мая 2025, доступен ~70 000 продавцам — [retail.ru, 17.05.2025](https://www.retail.ru/news/avito-podklyuchil-optsiyu-samovyvoza-s-onlayn-oplatoy-17-maya-2025-264668/); [CNews, 16.05.2025](https://www.cnews.ru/news/line/2025-05-16_v_avito_dostavke_poyavilsya); [ppc.world](https://ppc.world/news/avito-dostavka-zapustila-opciyu-samovyvoza-s-onlayn-oplatoy/).
- С конца октября 2025 Авито сделал онлайн-оплату обязательной (Авито Доставка или самовывоз с онлайн-оплатой) в части категорий «Мода» (~20% категорий раздела по данным СМИ); объявления без неё снимаются — [retail.ru, 28.10.2025](https://www.retail.ru/news/servis-avito-vvel-obyazatelnuyu-onlayn-oplatu-pri-samovyvoze-v-chasti-kategoriy-28-oktyabrya-2025-270715/); [oborot.ru](https://oborot.ru/news/tolko-onlajn-oplata-avito-rasshirila-spisok-kategorij-v-kotoryh-nelzya-budet-kupit-tovar-pri-vstreche-za-nalichnye-i274085.html). Расширение списка подкатегорий одежды/обуви с 29.07.2026 — по вторичной сводке (Telegram-канал, не проверено по первоисточнику), упомянуто в выдаче по [oborot.ru](https://oborot.ru/news/tolko-onlajn-oplata-avito-rasshirila-spisok-kategorij-v-kotoryh-nelzya-budet-kupit-tovar-pri-vstreche-za-nalichnye-i274085.html).
- Авито Доставка начала выдачу заказов по коду из приложения с безналичной оплатой («как у маркетплейсов») — [oborot.ru](https://oborot.ru/news/vsyo-kak-u-marketplejsov-avito-dostavka-nachala-vydavat-zakazy-po-kodu-poluchennomu-cherez-prilozhenie-i-s-beznalichnoj-oplatoj-i243674.html).
- Важный вывод: одежда — первая категория, где Авито перешёл от «пряника» к принуждению (запрет наличных при встрече).

**eBay — официально**
- Money Back Guarantee не покрывает покупки, где любая часть оплаты прошла вне eBay (банковский перевод, наличные, денежные переводы, escrow-сервисы); покрыты только оплаты через eBay checkout — [eBay MBG policy](https://www.ebay.com/help/policies/ebay-money-back-guarantee-policy/ebay-money-back-guarantee-policy?id=4210); [eBay export policy](https://export.ebay.com/en/fees-regulations-policies/ebay-policies/ebay-money-back-guarantee-policy/).
- Типовая схема мошенничества: «оплати вне eBay», затем жалоба — вторично — [mywifequitherjob.com](https://mywifequitherjob.com/is-ebay-safe/); [ShopBack](https://www.shopback.com/blog/savings/safe-buy-ebay-sellers-protects).

**Etsy — официально**
- Etsy Payments, Purchase Protection и Case System не распространяются на сделки вне Etsy, даже если стороны познакомились на Etsy; запрещены офферы вне Etsy и QR-коды, уводящие с платформы; «сделка, начатая на Etsy, не может быть завершена вне Etsy» — [Etsy Off-platform transactions policy](https://www.etsy.com/legal/policy/off-platform-transactions/1254654515806); [Etsy House Rules for buyers](https://www.etsy.com/legal/buyers/).

**Vinted — официально + вторично**
- Buyer Protection fee — обязательная плата покупателя, ~3–8% + £0,30–0,80 (вторично по выдаче help-страницы) — [Vinted help 342](https://www.vinted.co.uk/help/342-buyer-protection-fee-on-vinted); [Vinted pricelist](https://www.vinted.co.uk/pricelist).
- С 5 окт. 2026 (Европа) и 8 окт. 2026 (US/UK/AU) плата переименована в «Vinted fee» («вклад в работу сайта»), а права на возврат вынесены в отдельную Refund Policy (утеряно, повреждено, существенно не соответствует, контрафакт); срок для продавца доказать подлинность после флага увеличен с 24 до 48 ч — [Value Added Resource, окт. 2026](https://valueaddedresource.net/vinted-us-uk-australia-terms-october-2026/) (вторично, разбор ToS).
- Item Verification (люкс): опция покупателя, £10/товар, от ~£85 (в 2023 при запуске порог был £100); Electronics Verification ~£5, только UK и DE — [Vinted pricelist](https://www.vinted.co.uk/pricelist); [Vinted help 1147](https://www.vinted.co.uk/help/1147); [TheIndustry.fashion, 2023](https://www.theindustry.fashion/vinted-combats-counterfeiting-with-item-verification-service/).

**Poshmark — вторично**
- Posh Authenticate: для товаров от $500 бесплатно для покупателя, проверка в офисе Poshmark до отправки, при неподтверждении — полный возврат; ниже $500 подлинность — забота покупателя — [Cheapism](https://www.cheapism.com/is-poshmark-legit/); [crosslist.com](https://crosslist.com/?p=11573).
- Оплата вне Poshmark = полная потеря покрытия Posh Protect — [chargebacks911](https://chargebacks911.com/poshmark-scams/); [nifty.ai](https://nifty.ai/post/is-poshmark-legit).

**Upwork — официально (по выдержкам; страница отдала 403)**
- Уход с платформы без уплаты Conversion Fee — «circumvention», серьёзное нарушение ToS (раздел 7 User Agreement); последствие — блокировка аккаунта; запрет действует для отношений младше 2 лет с момента знакомства на Upwork — [Upwork: Why Can't I Get Paid Directly](https://support.upwork.com/hc/en-us/articles/360048105134-Why-Can-t-I-Get-Paid-Directly-); [Upwork Community: What is Circumvention](https://community.upwork.com/t5/Announcements/What-is-Circumvention-Table-Community-Resource/ba-p/865358).
- Upwork прямо перечисляет потери: нет публичного отзыва, нет payment protection, нет прозрачной истории работ, нет поддержки — [Upwork Community: How circumvention hurts the marketplace](https://community.upwork.com/t5/Announcements/Stay-Safe-Online-How-circumvention-hurts-the-marketplace-and/ba-p/865365).

### Inferences
- Шаблон сообщения пользователю одинаковый у всех: «защита = только при оплате здесь» + «просят оплатить по ссылке/переводом — это мошенник». Это дешёвый в реализации текстовый слой, работающий даже до появления реальных денежных сервисов.
- Kufar — ближайший релевантный образец для Минска: escrow реализован как «резерв на транзитном счёте банка-партнёра», а не деньги на счёте площадки.

### Gaps
- Youla, Depop, Grailed, StockX, Fiverr, Airbnb AirCover — не удалось проверить первоисточники в лимите вызовов (Firecrawl без кредитов). Нужны: Grailed Purchase Protection / Authentication, StockX Verified, Depop Purchase Protection (платёж через Depop Payments), Fiverr Terms (запрет обмена контактами, оплата только через Fiverr), Airbnb Terms (AirCover только для бронирований через Airbnb).
- Текущий размер Upwork Conversion Fee не найден.
- Не найдено, покрывает ли Vinted чем-то оплату вне платформы (почти наверняка нет, но первоисточник не прочитан).

## 2. Отзывы/рейтинги только после оплаченного заказа на платформе

### Takeaway
Отзывы, привязанные к сделке, — стандарт (Etsy, Авито, Upwork), и Upwork прямо использует «не будет отзыва» как аргумент против ухода. Авито дополнительно связывает «уровень сервиса» (включая доставку и отзывы) с показом в поиске и рекомендациях.

### Cited Findings
- Etsy: отзыв можно оставить только после покупки, в течение 100 дней от ожидаемой даты доставки — вторично — [crosslist.com](https://crosslist.com/blog/how-to-leave-a-review-on-etsy); только верифицированные покупатели — вторично — [NichePursuits](https://www.nichepursuits.com/how-to-leave-a-review-on-etsy/).
- Upwork: при уходе с платформы «нет публичного отзыва» — официально — [Upwork Community](https://community.upwork.com/t5/Announcements/Stay-Safe-Online-How-circumvention-hurts-the-marketplace-and/ba-p/865365).
- Авито: с 2024 продавцы в «Товарах» могут оценивать покупателей в течение 14 дней после завершения сделки; отзывы обеих сторон публикуются одновременно после модерации (в 2024 оценки от продавцов не входили в рейтинг) — [ppc.world, 2024](https://ppc.world/news/prodavcy-avito-teper-smogut-ostavlyat-otzyvy-na-pokupateley/).
- Авито «уровень сервиса»: пользователи в «зелёной» зоне получают больше показов в рекомендациях и выше в поиске; по заголовку iGuides — «более 85% контактов на Авито приходятся на продавцов с высоким уровнем сервиса» — [iguides.ru](https://www.iguides.ru/main/other/bolee_85_kontaktov_na_avito_prikhodyatsya_na_prodavtsov_s_vysokim_urovnem_servisa/) (страницу открыть не удалось, цифра из заголовка/выдачи).
- Авито: значок «Оригинал» в премиум-сегменте после онлайн-проверки подлинности — [new-retail.ru](https://new-retail.ru/business/doverie_i_bezopasnost_kak_prodavat_lyuksovye_brendy_na_avito_premium/); кейс о доверии покупателей — [AdIndex, 30.11.2023](https://adindex.ru/case/2023/11/30/317575.phtml); как россияне проверяют продавцов — [retail.ru, 16.12.2025](https://www.retail.ru/news/analitiki-avito-vyyasnili-kak-rossiyane-proveryayut-prodavtsov-pered-pokupkoy-16-dekabrya-2025-272609/).
- Анекдот: продавец услуг на vc.ru жалуется, что после массового удаления положительных отзывов Авито снял с него значок «Надёжный исполнитель» — [vc.ru](https://vc.ru/claim/2747839-avito-udalyaet-polozhitelnye-otzyvy).
- Kufar: на странице Kufar Доставки ничего не сказано о привязке отзывов к заказам — [Kufar Доставка](https://dostavka.kufar.by/).

### Inferences
- Для небольшой площадки «отзыв только по заказу» + значок/бейдж за N завершённых заказов — самый дешёвый «пряник», не требующий лицензии: продавцу выгодно провести сделку через платформу ради накопления репутации, которую нельзя перенести в Telegram.
- Исследование Gu & Zhu (см. п.5) предупреждает: показ высокой репутации может *усиливать* уход с платформы, если покупатель уже доверяет продавцу; значит репутация должна давать продавцу то, что работает только на платформе (ранжирование, бейдж в выдаче), а не только доверие.

### Gaps
- Официальные критерии «Надёжного продавца» Авито не найдены (курс Альфа-Банка упоминает рейтинг ≥4,5 и ≥30 оценок, но неясно к какому статусу — [kurs.alfabank.ru](https://kurs.alfabank.ru/courses/biznes-na-avito-lyogkaya-prodazha-tovarov/lesson/3/)).
- Etsy Star Seller, Fiverr levels, Posh Ambassador — критерии не проверены в этом раунде.

## 3. Доставка в Беларуси: Европочта, Белпочта, CDEK и как их использует Kufar

### Takeaway
Kufar Доставка интегрирует Белпочту и Европочту (CDEK не упоминается), с наложенным платежом или онлайн-оплатой через Kufar Оплату. Европочта даёт API для интеграции по сервисному номеру от менеджера.

### Cited Findings
- Белпочта в Kufar Доставке: >2800 отделений, до 5 кг, отделение–отделение; 4,5 BYN до 1 кг, 5,5 BYN 1–3 кг, 6,5 BYN 3–5 кг; доставку оплачивает покупатель при получении; хранение 30 дней (7 бесплатно, далее 0,40 BYN/день); при возврате продавец платит пересылку в обе стороны — [Kufar Доставка](https://dostavka.kufar.by/); [Kufar: Белпочта для продавца](https://helpcenter.kufar.by/knowledge_base/item/309940).
- Европочта в Kufar Доставке: 201 отделение в 61 населённом пункте, до 2 кг, 6,35 BYN (с 01.12.2025); осмотр вложения 1,50 BYN (опция); продавец платит перевозчику, покупатель компенсирует; хранение 29 дней (7 бесплатно, далее 0,48 BYN/день); возврат — продавец платит 50% тарифа — [Kufar Доставка](https://dostavka.kufar.by/); [Kufar: Европочта для покупателя](https://helpcenter.kufar.by/knowledge_base/item/267744).
- Наложенный платёж: 3% у Белпочты (скидки от 200 BYN), 1,5% у Европочты — [Kufar Доставка](https://dostavka.kufar.by/).
- Условия: только частные объявления от 15 BYN; верхний предел на странице противоречив (3 395 vs 2 058 BYN) — [Kufar Доставка](https://dostavka.kufar.by/).
- Kufar заявляет «почти 1 млн» товаров с доставкой по Беларуси; кешбэк 10% (до 5 BYN) по Kufar Card за заказы с Kufar Оплатой, до 31.10.2026 — [Kufar Доставка](https://dostavka.kufar.by/).
- Kufar учит продавцов «как продать в другой город и не разочароваться» — [Kufar help 292340](https://helpcenter.kufar.by/knowledge_base/item/292340); краткая схема для продавца и покупателя — [Kufar help 267736](https://helpcenter.kufar.by/knowledge_base/item/267736).
- Европочта API: доступ (сервисный номер) выдаёт менеджер Европочты; есть готовые интеграции в CRM (SalesRender) — [SalesRender wiki](https://wiki.salesrender.com/ru/home/plugin/europochta).

### Inferences
- Для минской площадки самая простая «безопасная сделка» без лицензии — Европочта/Белпочта наложенным платежом с опцией осмотра вложения (Европочта 1,50 BYN): деньги держит перевозчик, покупатель смотрит вещь до оплаты. Платформа лишь создаёт отправку через API и ведёт статус заказа — этого достаточно, чтобы заказ и отзыв жили на платформе.

### Gaps
- CDEK в Беларуси и его условия для C2C не проверены; Kufar его не использует.
- Тарифы/условия API Европочты и Белпочты для юрлиц-маркетплейсов не найдены.
- Нет данных о доле сделок с доставкой на Kufar (только «почти 1 млн товаров»).
- Другие белорусские площадки (Onliner барахолка, Deal.by и т.п.) не изучены.

## 4. Опубликованные цифры эффекта

### Takeaway
Твёрдых публичных цифр мало; лучшее, что есть, — внутренние цифры Авито через блоги и общие финансовые показатели Vinted, где buyer fee — основной доход.

### Cited Findings
- Авито: объявления с подключённой доставкой получают в среднем на 59% больше органического охвата (внутренняя аналитика Авито, пересказ в блоге) — [selsup.ru](https://selsup.ru/blog/avito-dostavka-2026-polnyj-gid-po-modelyam-raboty-riskam-i-avtomatizatsii-dlya-sellerov/).
- Авито: «Одежда и аксессуары» — 30% всех отправок с доставкой, хобби 15%, запчасти 10% (дата не указана) — [РИАМО](https://riamo.ru/news/ekonomika/avito-rossijane-stali-delat-bolshe-zakazov-s-dostavkoj/).
- Авито: число заказов через самовывоз/сервис выросло в 1,5 раза за 2024 — [retail.ru, 28.10.2025](https://www.retail.ru/news/servis-avito-vvel-obyazatelnuyu-onlayn-oplatu-pri-samovyvoze-v-chasti-kategoriy-28-oktyabrya-2025-270715/).
- Авито: Почта России доставила почти 30 млн товаров с Авито в 2023 — [retail.ru, 28.03.2024](https://www.retail.ru/news/pochta-rossii-dostavila-v-2023-godu-pochti-30-mln-tovarov-s-avito-28-marta-2024-239196/).
- Авито, тариф «оплата за сделку»: требование, чтобы ≥90% заказов шли через Авито Доставку (блог, не официально) — [bidline.ru](https://bidline.ru/blog/tarif-za-sdelku-avito-oplata-za-prodazhu).
- Vinted 2025 (отчёт апрель 2026): выручка ~€1,1 млрд (+38%), GMV €10,8 млрд (+47%), чистая прибыль €62 млн (почти −20%), adj. EBITDA €151 млн (−5%); снижение прибыли объяснено в т.ч. запуском собственной доставки в Испании и Португалии — [Hargreaves Lansdown/Sharecast](https://www.hl.co.uk/shares/stock-market-news/company--news/vinted-reports-strong-revenue-growth,-profits-decline); [Silicon Canals](https://siliconcanals.com/n-in-2008-a-woman-in-vilnius-was-moving-flat-with-more-clothes-than-would-fit-so-a-friend-built-her-a-website-to-give-them-away-to-friends-in-2025-that-website-moved-e10-8-billion-of-second-hand-goods/).
- Vinted: продавцу платная опция «Bump» (продвижение) — [HL](https://www.hl.co.uk/shares/stock-market-news/company--news/vinted-reports-strong-revenue-growth,-profits-decline).
- Gu & Zhu (Management Science, 2021, RCT на фриланс-площадке): рост доверия повышает найм качественных исполнителей, но при достаточно высоком доверии растёт и дисинтермедиация, съедая выручку — [INFORMS](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.2020.3583); [RePEc](https://ideas.repec.org/a/inm/ormnsc/v67y2021i2p794-807.html).
- Gu (Management Science, 2024): блокировка Skype в Китае (natural experiment) снизила дисинтермедиацию — ограничение внешних каналов связи работает — [Wharton Mack Institute draft](https://mackinstitute.wharton.upenn.edu/wp-content/uploads/2021/03/Gu-Grace_Technology-and-Disintermediation-in-Online-Marketplaces.pdf).
- Контрпример: Astashkina, Bray, Momot, Salikhov — «A Disquieting Lack of Evidence for Disintermediation in a Home-Cleaning Platform» (выводы не проверены, только заголовок) — [Kellogg](https://www.kellogg.northwestern.edu/faculty/bray/doc/disintermediation/disintermediation.pdf).
- Типовые защиты платформ (обзорно): ограничение коммуникаций, гарантии/страховка, альтернативные модели выручки (подписки, реферальные сборы); они дороги и часто лечат симптомы — [MPRA 126803](https://mpra.ub.uni-muenchen.de/126803/1/MPRA_paper_126803.pdf); теоретическая модель Hagiu & Wright (2024) о «утечке» — [TSE WP 1645](https://publications.ut-capitole.fr/50863/1/wp_tse_1645.pdf); [Wright slides, TSE 2025](https://tse-fr.eu/sites/default/files/TSE/documents/conf/2025/digital/wright_slides.pdf).

### Inferences
- Для одежды разовые сделки между незнакомцами (как C2C на Kufar) менее подвержены утечке, чем повторные услуги (фриланс, уборка); главный риск для ichiba — постоянные магазины-продавцы с собственными Telegram-каналами, где повторные покупки естественно уходят в канал.

### Gaps
- Нет официальной доли сделок Авито с доставкой/онлайн-оплатой; нет доли покупок Vinted с Item Verification; нет данных о снижении мошенничества в цифрах ни у одной платформы.
- HBR-статья Hagiu & Wright о дисинтермедиации и эссе a16z/Lenny не прочитаны в этом раунде.

## 5. Что реально без лицензии платёжного провайдера (не держа деньги покупателя)

### Takeaway
Почти всё, кроме собственного escrow: репутация по заказам, бейджи, ранжирование, интеграция доставки с наложенным платежом и осмотром, анти-фрод предупреждения. Escrow можно получить через банк-партнёра (модель Kufar + МТБанк), а не держать деньги самому.

### Cited Findings
- Kufar реализует удержание средств через «транзитный счёт банка-партнёра», не храня реквизиты карт — [Kufar](https://helpcenter.kufar.by/knowledge_base/item/267958); партнёр МТБанк — [МТбанк](https://www.mtbank.by/about/news/kufar-i-mtbank-zapustili-servis-online-oplaty-5327-p/).
- Наложенный платёж Европочты (1,5%) / Белпочты (3%) с осмотром вложения — деньги держит перевозчик — [Kufar Доставка](https://dostavka.kufar.by/).
- Ранжирование за уровень сервиса (Авито) и +59% охвата для объявлений с доставкой — механика без денег на счету платформы — [ppc.world](https://ppc.world/news/prodavcy-avito-teper-smogut-ostavlyat-otzyvy-na-pokupateley/); [selsup.ru](https://selsup.ru/blog/avito-dostavka-2026-polnyj-gid-po-modelyam-raboty-riskam-i-avtomatizatsii-dlya-sellerov/).
- Ограничение внешних контактов снижает утечку (Gu 2024) — [Wharton draft](https://mackinstitute.wharton.upenn.edu/wp-content/uploads/2021/03/Gu-Grace_Technology-and-Disintermediation-in-Online-Marketplaces.pdf); Etsy прямо запрещает обмен контактами/QR ради сделки вне площадки — [Etsy](https://www.etsy.com/legal/policy/off-platform-transactions/1254654515806).

### Inferences (рейтинг по «цена/эффект» для маленькой минской площадки)
1. Отзывы только по заказу + бейдж «N продаж на ichiba» + буст в выдаче — без денег, нужен только объект «заказ».
2. Заказ через платформу с отправкой Европочтой (API) наложенным платежом с осмотром — «безопасная сделка» силами перевозчика.
3. Анти-фрод тексты в чате («оплата по ссылке/переводом — мошенники, защита только для заказов здесь»), как у Kufar/eBay.
4. Позже — онлайн-оплата через банк-партнёра с удержанием до получения (модель Kufar/МТБанк); требует договора с банком, не лицензии самой площадки (юридическую сторону в РБ не проверял).
5. Платная проверка подлинности (Vinted £10, Poshmark бесплатно от $500) — имеет смысл только для брендовых вещей и требует экспертизы.

### Gaps
- Не проверено белорусское регулирование: нужна ли площадке регистрация (например, как платёжного агента) при работе с транзитным счётом банка; требования к реестру торговых объектов/интернет-магазинов для C2C.
- Нет условий банков РБ (МТБанк, Альфа, Приорбанк и т.п.) для подключения маркетплейса к «безопасной сделке».
