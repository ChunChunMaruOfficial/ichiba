import Papa from "papaparse";

export const labels = {
  article: "Артикул Ichiba",
  version: "Версия Ichiba",
  sku: "Код продавца",
  title: "Название",
  price: "Цена BYN",
  category: "Категория",
  size: "Размер",
  brand: "Бренд",
  color: "Цвет",
  condition: "Состояние",
  material: "Материал",
  season: "Сезон",
  quantity: "Остаток",
  city: "Город",
  description: "Описание",
};
export type Field = keyof typeof labels;
export const fields = Object.keys(labels) as Field[];
const aliases: Record<string, Field> = {
  артикул: "sku",
  sku: "sku",
  "external id": "sku",
  "внешний код": "sku",
  код: "sku",
  товар: "title",
  наименование: "title",
  name: "title",
  "название товара": "title",
  цена: "price",
  "цена, byn": "price",
  "цена (byn)": "price",
  размеры: "size",
  sizes: "size",
  количество: "quantity",
  stock: "quantity",
  "кол-во": "quantity",
  text: "description",
  раздел: "category",
  производитель: "brand",
  vendor: "brand",
};
for (const field of fields) {
  aliases[labels[field].toLowerCase()] = field;
  if (field !== "article" && field !== "version") aliases[field] = field;
}
export function guess(headers: string[]) {
  return headers.map((h) => {
    const k = h.trim().toLowerCase();
    return Object.hasOwn(aliases, k) ? aliases[k] : "";
  });
}
export function csv(rows: Record<string, unknown>[], template = false) {
  const columns = template ? fields.filter((f) => f !== "article" && f !== "version") : [...fields, "status", "cover"];
  const names: Record<string, string> = { ...labels, status: "Статус", cover: "Ссылка на обложку" };
  return (
    "\uFEFF" +
    Papa.unparse([columns.map((f) => names[f]), ...rows.map((row) => columns.map((f) => row[f] ?? ""))], {
      delimiter: ";",
      quotes: true,
      escapeFormulae: /^[\s]*[=+@-]|^[\t\r]/,
    })
  );
}

export function readTable(file: File): Promise<string[][]> {
  if (!/\.(csv|tsv|xlsx)$/i.test(file.name) || file.size > 3_000_000)
    return Promise.reject(new Error("Выберите CSV, TSV или XLSX до 3 МБ."));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./catalog.worker.ts", import.meta.url));
    const timer = setTimeout(fail, 25000);
    function finish() {
      clearTimeout(timer);
      worker.terminate();
    }
    function fail() {
      finish();
      reject(new Error("Таблица слишком сложная. Сохраните её в CSV."));
    }
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      finish();
      if (data.error) return reject(new Error(data.error));
      const rows: string[][] = data.rows;
      if (!rows[0]?.some(Boolean) || !rows.slice(1).some((r) => r.some(Boolean)))
        return reject(new Error("Нужна строка заголовков и хотя бы один товар."));
      resolve(rows);
    };
    worker.postMessage(file);
  });
}
