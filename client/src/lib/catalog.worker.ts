import Papa from "papaparse";
import readXlsxFile from "read-excel-file/web-worker";

// Bound the expanded ZIP before handing XML to the spreadsheet reader.
function checkWorkbook(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  let i = bytes.byteLength - 22;
  while (i >= 0 && view.getUint32(i, true) !== 0x06054b50) i--;
  if (i < 0) throw Error();
  const count = view.getUint16(i + 10, true);
  if (count > 500) throw Error();
  let offset = view.getUint32(i + 16, true);
  let size = 0;
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw Error();
    size += view.getUint32(offset + 24, true);
    if (size > 16_000_000) throw Error();
    offset += 46 + view.getUint16(offset + 28, true) + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
}

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    const bytes = await file.arrayBuffer();
    let rows: unknown[][];
    if (/\.xlsx$/i.test(file.name)) {
      checkWorkbook(bytes);
      rows = await readXlsxFile(bytes);
    } else {
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        text = new TextDecoder("windows-1251").decode(bytes);
      }
      const result = Papa.parse<string[]>(text, { delimitersToGuess: [";", ",", "\t"], preview: 303 });
      if (result.errors.some((e) => e.type === "Quotes")) throw Error();
      rows = result.data;
    }
    if (rows.length > 302 || (rows.length === 302 && rows[301].some(Boolean)) || rows.some((r) => r.length > 80)) {
      self.postMessage({ error: "В одном файле допустимо до 300 товаров и 80 столбцов." });
      return;
    }
    self.postMessage({ rows: rows.map((r) => Array.from(r, (v) => String(v ?? "").trim())) });
  } catch {
    self.postMessage({ error: "Не удалось прочитать файл. Проверьте формат или сохраните таблицу в CSV." });
  }
};
