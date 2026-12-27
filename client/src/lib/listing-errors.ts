import type { ListingValues } from "./listing-form";

const measurementNames = {
  shoulders: "Плечи", chest: "Грудь (ПОГ)", waist: "Талия", hips: "Бёдра",
  length: "Длина", sleeve: "Рукав", inseam: "Шаговый шов", foot_length: "Длина стельки",
};

const hints: Record<string, [string, string]> = {
  photos: ["Фото", "Добавьте от 1 до 10 фотографий и дождитесь загрузки"],
  video: ["Видео", "Загрузите MP4 длительностью до 30 секунд или уберите видео"],
  title: ["Название", "Введите название до 80 символов"],
  category: ["Категория", "Выберите категорию из списка"],
  subcategory: ["Подкатегория", "Выберите подкатегорию для текущей категории"],
  size: ["Размер", "Выберите до 15 размеров из одной сетки"],
  condition: ["Состояние", "Выберите состояние вещи"],
  multipleItems: ["Несколько товаров", "Выберите, продаёте ли вы несколько экземпляров"],
  stockQuantity: ["Количество", "Укажите от 1 до 999999 или оставьте поле пустым"],
  expectedStock: ["Остаток", "Обновите страницу и проверьте количество"],
  hasTags: ["Бирка", "Укажите, сохранилась ли бирка"],
  defects: ["Дефекты", "Укажите, есть ли дефекты"],
  defectsDescription: ["Описание дефектов", "Опишите дефекты в пределах 1 000 символов"],
  brand: ["Бренд", "Сократите название до 60 символов"],
  gender: ["Для кого", "Заново выберите женское или мужское"],
  color: ["Цвет", "Выберите цвет из палитры"],
  season: ["Сезон", "Выберите сезон из списка"],
  material: ["Материал", "Выберите материал из списка"],
  measurements: ["Замеры", "Введите число больше 0 и не больше 300 см"],
  description: ["Описание", "Сократите текст до 2 000 символов"],
  city: ["Город", "Выберите город из списка"],
  deliveryOptions: ["Способ передачи", "Выберите личную передачу или доставку"],
  price: ["Цена", "Введите целое число от 1 до 100 000 BYN"],
  priceNegotiable: ["Договорная цена", "Укажите цену или включите договорную цену"],
  acceptsOffers: ["Торг", "Заново выберите, принимаете ли вы предложения"],
  saleType: ["Формат продажи", "Выберите фиксированную цену или аукцион"],
  auctionHours: ["Длительность аукциона", "Выберите 1, 3 или 7 дней"],
  auctionStep: ["Шаг ставки", "Введите целое число от 1 до 10 000 BYN"],
  auctionReserve: ["Резервная цена", "Введите целое число от 1 до 100 000 BYN"],
  auctionBuyNow: ["Купить сейчас", "Введите целое число от 2 до 100 000 BYN"],
  minOfferPrice: ["Автоотказ", "Введите целую сумму от 1 BYN ниже цены вещи"],
  autoAcceptPrice: ["Автопринятие", "Введите целую сумму выше автоотказа и ниже цены вещи"],
  originalPrice: ["Цена в магазине", "Введите целую сумму выше вашей цены, до 1 000 000 BYN"],
  labels: ["Печати", "Оставьте одну печать или снимите все"],
  madeToMeasure: ["Пошив по меркам", "Заново выберите, доступен ли пошив"],
  madeToMeasureDays: ["Срок пошива", "Укажите целое число от 1 до 90 дней"],
  scheduledAt: ["Время публикации", "Выберите время от 5 минут до 30 дней от текущего момента"],
  styleTags: ["Метки стиля", "Уберите автоматические подсказки и повторите сохранение"],
  aiAttributes: ["Анализ фото", "Уберите автоматические подсказки и повторите сохранение"],
};

const aliases: Record<string, string> = {
  sizes: "size", extraSizes: "size", sizeValue: "size", sizeSystem: "size", defectsPresent: "defects",
  videoId: "video", at: "scheduledAt", aiModelVersion: "aiAttributes",
};
export const priceFields = new Set(["multipleItems", "stockQuantity", "expectedStock", "price", "priceNegotiable", "acceptsOffers", "minOfferPrice", "autoAcceptPrice", "originalPrice", "auctionStep", "auctionHours", "auctionReserve", "auctionBuyNow", "madeToMeasure", "madeToMeasureDays", "labels", "saleType", "scheduledAt"]);

export function listingErrors(fields: Record<string, string>) {
  const result: Record<string, string> = {};
  for (const [path, message] of Object.entries(fields)) {
    const [key, part] = path.split(".");
    const name = aliases[key] ?? key;
    const [label, hint] = hints[name] ?? ["Объявление", "Обновите страницу и откройте черновик заново"];
    const group = name === "video" ? "photos" : name;
    let text = /[а-яё]/i.test(message) && !/^(Проверьте поля формы|Целое число|Укажите цену)$/.test(message) ? message : hint;
    let title = label;
    if (name === "measurements" && part && Object.hasOwn(measurementNames, part)) title = measurementNames[part as keyof typeof measurementNames];
    if (name === "photos" && /^\d+$/.test(part)) {
      title = "Фото №" + (Number(part) + 1);
      if (text === hint) text = "Удалите этот снимок и загрузите его заново";
    }
    const line = title + " — " + text;
    result[group] = result[group] ? result[group] + ". " + line : line;
  }
  return result;
}

export function remainingErrors(errors: Record<string, string>, patch: Partial<ListingValues>) {
  const next = { ...errors };
  for (const key of Object.keys(patch)) delete next[key === "video" ? "photos" : aliases[key] ?? key];
  if (patch.multipleItems === false) delete next.stockQuantity;
  if (patch.priceNegotiable) delete next.price;
  if (patch.saleType === "FIXED") {
    delete next.auctionReserve;
    delete next.auctionBuyNow;
    delete next.auctionHours;
    delete next.auctionStep;
  }
  if (patch.acceptsOffers === false || patch.priceNegotiable) {
    delete next.minOfferPrice;
    delete next.autoAcceptPrice;
  }
  if (patch.madeToMeasure === false) delete next.madeToMeasureDays;
  if (patch.defectsPresent === false) delete next.defectsDescription;
  if (patch.condition) delete next.hasTags;
  return next;
}

