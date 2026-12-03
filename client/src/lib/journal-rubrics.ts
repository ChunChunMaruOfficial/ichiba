/**
 * The journal's six sections (docs/SEO-JOURNAL.md). Each is a hub page at /journal/<slug> with its own search
 * cluster and its own way into the catalogue; the kanji only decorates and repeats the Russian name, as on the home
 * sections (売 selling, 買 buying, 産 local produce, 古着 old clothes, 手入 care, 数 numbers).
 */
export interface Rubric {
  slug: string;
  name: string;
  kanji: string;
  /** The <title> of the hub page, without « · ichiba». */
  title: string;
  /** The hub's meta description. */
  description: string;
  /** The hub's own text: an answer to the section's question, not a teaser. */
  intro: string[];
  /** Catalogue pages the section leads to (paths without the leading slash). */
  catalog: Array<{ path: string; name: string }>;
}

export const RUBRICS: Rubric[] = [
  {
    slug: "sell",
    name: "Продать",
    kanji: "売",
    title: "Как продать одежду в Беларуси: фото, цена, замеры, доставка",
    description: "Как сфотографировать вещь, выбрать цену и подготовить её к продаже.",
    intro: [
      "Продать вещь, которую вы не носите, можно за вечер: сфотографировать при дневном свете, снять три замера, честно описать состояние и назначить цену по рынку. В этом разделе собраны пошаговые инструкции по каждому шагу — от первого фото до передачи вещи покупателю.",
      "Разбираем объявления на ichiba и показываем, какие фотографии и детали описания помогают покупателю выбрать вещь.",
    ],
    catalog: [
      { path: "sell", name: "Продать вещь" },
      { path: "resale", name: "Вторичка" },
      { path: "wardrobes", name: "Гардеробы" },
    ],
  },
  {
    slug: "buy",
    name: "Купить и не прогадать",
    kanji: "買",
    title: "Как покупать б/у одежду онлайн: проверка, размеры, подделки, торг",
    description: "Что спросить у продавца, как сверить замеры и проверить подлинность.",
    intro: [
      "Покупка вещи с рук отличается от покупки в магазине: нет примерочной, но есть замеры, фото дефектов и живой продавец, которому можно задать вопрос. Здесь — как пользоваться этим: читать описание, сверять размеры с собственными, проверять подлинность по деталям и торговаться так, чтобы согласились.",
      "Отдельно — про аукционы: как ставить, когда ставка выигрывает и как не переплатить в последнюю минуту.",
    ],
    catalog: [
      { path: "resale", name: "Вторичка" },
      { path: "resale?chip=auctions", name: "Аукционы" },
      { path: "c/shoes", name: "Обувь" },
      { path: "c/bags", name: "Сумки" },
    ],
  },
  {
    slug: "brands-by",
    name: "Бренды Беларуси",
    kanji: "産",
    title: "Белорусские бренды одежды: гиды, размеры, цены новых и б/у вещей",
    description: "Кто шьёт в Беларуси, как выбрать размер и сколько стоят вещи.",
    intro: [
      "В Беларуси десятки марок одежды — от базового трикотажа до стритвира и небольших дизайнерских студий. В этом разделе мы разбираем их по одной: история, крой и размерная сетка, где покупать новое и сколько стоит та же вещь на вторичном рынке.",
      "Часть брендов продаёт на ichiba напрямую, поэтому в гидах есть живые вещи и реальные цены, а не только названия.",
    ],
    catalog: [
      { path: "brands", name: "Все бренды" },
      { path: "c/outerwear", name: "Верхняя одежда" },
      { path: "c/knitwear", name: "Свитера и худи" },
    ],
  },
  {
    slug: "vintage",
    name: "Винтаж и секонд",
    kanji: "古着",
    title: "Винтаж и секонд-хенд в Беларуси: что это, где искать, как отличить",
    description: "Где искать винтаж и как определить возраст вещи по бирке.",
    intro: [
      "Винтаж — это не просто старая одежда: это вещи, которым двадцать и больше лет и которые пережили своё время благодаря качеству. Секонд-хенд — всё ношеное независимо от возраста. Здесь мы объясняем разницу, показываем, как по бирке понять десятилетие, и рассказываем, где в Минске и онлайн искать и то и другое.",
      "На ichiba можно найти винтаж из магазинов и личных гардеробов. Фотографии и описание состояния ищите в карточке вещи.",
    ],
    catalog: [
      { path: "resale", name: "Вторичка" },
      { path: "c/jeans", name: "Джинсы" },
      { path: "c/outerwear", name: "Верхняя одежда" },
    ],
  },
  {
    slug: "care",
    name: "Уход и ремонт",
    kanji: "手入",
    title: "Уход за одеждой и обувью: стирка, хранение, подготовка к продаже",
    description: "Как стирать шерсть, чистить кожу и хранить вещи между сезонами.",
    intro: [
      "Ухоженная вещь живёт дольше и продаётся дороже. В этом разделе — короткие инструкции по уходу за материалами, из которых чаще всего состоят гардеробы: кашемир, шерсть, деним, пух, кожа. Без магии, с температурами и временем.",
      "Отдельная тема — подготовка вещи к продаже: что сделать за час, чтобы фото были честными, а покупатель получил вещь в том виде, в каком ждал.",
    ],
    catalog: [
      { path: "c/knitwear", name: "Свитера и худи" },
      { path: "c/outerwear", name: "Верхняя одежда" },
      { path: "c/shoes", name: "Обувь" },
    ],
  },
  {
    slug: "data",
    name: "Цены и данные",
    kanji: "数",
    title: "Цены на б/у одежду в Беларуси: данные ichiba",
    description: "Как меняются цены и какие вещи покупают чаще всего на ichiba.",
    intro: [
      "У маркетплейса есть то, чего нет у отдельного магазина: цифры по тысячам вещей разных продавцов. Здесь мы публикуем их в понятном виде — сколько стоит б/у куртка или кроссовки, какие бренды теряют в цене меньше других, какие размеры и цвета выставляют чаще всего.",
      "Каждый обзор указывает период и объём данных, по которым посчитан, и обновляется, когда цифры заметно меняются.",
    ],
    catalog: [
      { path: "resale", name: "Вторичка" },
      { path: "brands", name: "Все бренды" },
    ],
  },
];

export const rubricBySlug = (slug: string) => RUBRICS.find((r) => r.slug === slug);
/**
 * A reader may name a rubric of their own (/journal/write): it is stored as typed and shown as a label, with no hub
 * page, so its slug is empty. Anything that isn't one of the six slugs is such a name.
 */
export const ownRubric = (name: string): Rubric => ({ slug: "", name, kanji: "読", title: name, description: "", intro: [], catalog: [] });
export const rubricOrOwn = (value: string): Rubric | null => rubricBySlug(value) ?? (value.trim() ? ownRubric(value.trim()) : null);
export const isRubric = (slug: string) => RUBRICS.some((r) => r.slug === slug);
