export const SLOGAN = "всё, что тебе идёт";
export const JOURNAL_DESCRIPTION = "Журнал ichiba о белорусских брендах, винтаже и уходе за одеждой. Поделитесь находкой, расскажите о любимой вещи или напишите о своём опыте покупки и продажи.";
/**
 * Позиционирование: ichiba — витрина брендов, бутиков и магазинов Беларуси; частный ресейл живёт ТОЛЬКО в
 * закрытом разделе /resale («Вторичка»). Сквозные тексты (title/description главной, футер, контакты, манифест)
 * говорят о новых коллекциях, брендах и магазинах; слова «гардероб», «б/у», «винтаж» в них не появляются —
 * они разрешены только внутри /resale и у карточек с явным бейджем состояния.
 */
export const MARKETPLACE = "Маркетплейс одежды, обуви и аксессуаров в Беларуси";
/** Bumped whenever the preview picture (app/opengraph-image.tsx) changes: messengers cache the image by its URL, and
    the query in it is the only thing telling them the picture is new (docs/LINK-PREVIEWS.md). */
export const OG_VERSION = 3;
export const OG_IMAGE_ALT = `ichiba. ${MARKETPLACE}`;
export const ASSORTMENT = "Коллекции локальных брендов, проверенные магазины и дизайнерские вещи на одной площадке.";
/** Главная: title и описание по SEO-ядру маркетплейса (бренды/магазины, гео — Беларусь и Минск); до лимита ~158. */
export const SITE_DESCRIPTION = "Маркетплейс одежды, обуви и аксессуаров в Беларуси. Коллекции локальных брендов, проверенные магазины и дизайнерские вещи. Доставка по Минску и Беларуси.";
/** og: выдача под мессенджеры: слоган + краткое обещание. */
export const HOME_OG_TITLE = "ichiba — маркетплейс одежды, обуви и аксессуаров в Беларуси";
export const HOME_OG_DESCRIPTION = "Всё, что тебе идёт. Бренды, магазины и трендовая одежда на одной платформе с доставкой по Беларуси.";
export const HOME_TITLE = `ichiba — маркетплейс брендов, магазинов и модной одежды в Беларуси`;
export const HOME_DESCRIPTION = SITE_DESCRIPTION;
