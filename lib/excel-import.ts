import type ExcelJS from "exceljs";
import { parseNum, shapeFromRawSize, type Currency, type Method, type ShapeKey } from "./calc.ts";

export type ImportedPart = {
  position: number;
  name: string;
  qty: number | null;
  series_qty: number | null;
  material_text: string | null;
  unit: string;
  in_stock: string | null;
  production_data: string | null;
  raw_size: string | null;
  shape: ShapeKey;
  dims: Record<string, number>;
  material_cost: number;
  material_cost_auto: boolean;
  methods: Method[];
};

export type ImportedStock = { type: string; size: string; qty: number; grade: string | null; coating: string | null };

export type ImportResult = { parts: ImportedPart[]; stock: ImportedStock[]; warnings: string[] };

/** ExcelJS hücre değerini düz değere çevirir (formül sonucu, zengin metin vb.) */
export function cellValue(v: ExcelJS.CellValue): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "string") return typeof v === "string" ? v.trim() || null : v;
  if (typeof v === "boolean") return v ? "Evet" : "Hayır";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return cellValue((v as { result?: ExcelJS.CellValue }).result ?? null);
    if ("formula" in v || "sharedFormula" in v) return null;
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("").trim() || null;
    if ("text" in v) return String((v as { text: unknown }).text).trim() || null;
    if ("error" in v) return null;
  }
  return null;
}

const str = (v: string | number | null) => (v === null ? null : String(v));

// Sayfa1 sütunları (1 tabanlı): C=3 ... AK=37
const COL = {
  name: 3, qty: 4, series: 5, material: 6, unit: 7, stock: 8, prod: 9,
  rawSize: 11, materialPrice: 12,
};
// Tedarik yöntemleri: [yöntem, birim fiyat, termin, tedarikçi]
const METHOD_COLS: [number, number | null, number | null, number | null][] = [
  [10, 13, 29, 34], // J, M, AC, AH
  [16, 17, 30, 35], // P, Q, AD, AI
  [20, 21, 31, 36], // T, U, AE, AJ
  [24, 25, null, 37], // X, Y, -, AK
  [28, null, null, null], // AB
];

export function parseWorkbook(wb: ExcelJS.Workbook): ImportResult {
  const warnings: string[] = [];
  const parts: ImportedPart[] = [];
  const stock: ImportedStock[] = [];

  const ws = wb.worksheets[0];
  if (!ws) return { parts, stock, warnings: ["Excel dosyasında sayfa bulunamadı."] };

  const header = (c: number) => str(cellValue(ws.getRow(1).getCell(c).value)) ?? "";
  if (!/part|parça/i.test(header(COL.name))) {
    warnings.push(`C1 hücresinde "Part Name" bekleniyordu, "${header(COL.name)}" bulundu. Sütun düzeni farklı olabilir.`);
  }

  const lastRow = Math.min(ws.actualRowCount + 50, ws.rowCount, 5000);
  for (let r = 2; r <= lastRow; r++) {
    const row = ws.getRow(r);
    const get = (c: number) => cellValue(row.getCell(c).value);
    const name = str(get(COL.name));
    if (!name || name.toLocaleUpperCase("tr-TR") === "TOPLAM") continue;

    const methods: Method[] = [];
    for (const [mc, pc, lc, sc] of METHOD_COLS) {
      const method = str(get(mc));
      const price = pc ? parseNum(get(pc)) : null;
      if (!method && !price) continue;
      methods.push({
        method: method ?? "",
        unit_price: price ? price : null,
        currency: "TRY" as Currency,
        lead_time: (lc && str(get(lc))) || "",
        supplier: (sc && str(get(sc))) || "",
      });
    }

    const rawSize = str(get(COL.rawSize));
    const guess = shapeFromRawSize(rawSize);
    const materialPrice = parseNum(get(COL.materialPrice)) ?? 0;

    parts.push({
      position: parts.length,
      name,
      qty: parseNum(get(COL.qty)),
      series_qty: parseNum(get(COL.series)),
      material_text: str(get(COL.material)),
      unit: str(get(COL.unit)) ?? "Adet",
      in_stock: str(get(COL.stock)),
      production_data: str(get(COL.prod)),
      raw_size: rawSize,
      shape: guess?.shape ?? "none",
      dims: guess?.dims ?? {},
      // Excel'de malzeme fiyatı girilmişse elle kabul et, yoksa kg'den otomatik hesapla
      material_cost: materialPrice,
      material_cost_auto: materialPrice === 0,
      methods,
    });
  }

  // Sayfa2: "Tipi" başlıklı bloklar (Tipi | Parça Adı/Türü | Adet | [Malzeme] | [Kaplama])
  const ws2 = wb.worksheets[1];
  if (ws2) {
    let headerRow = 0;
    const blocks: { start: number; cols: Record<string, number> }[] = [];
    ws2.eachRow((row, r) => {
      if (headerRow) return;
      row.eachCell((cell, c) => {
        if (str(cellValue(cell.value))?.toLocaleLowerCase("tr-TR") === "tipi") {
          headerRow = r;
          blocks.push({ start: c, cols: {} });
        }
      });
    });
    if (headerRow) {
      const hdr = ws2.getRow(headerRow);
      for (const b of blocks) {
        for (let c = b.start; c < b.start + 6; c++) {
          const h = str(cellValue(hdr.getCell(c).value))?.toLocaleLowerCase("tr-TR");
          if (!h) break;
          if (h === "tipi" && c !== b.start) break;
          if (h === "tipi") b.cols.type = c;
          else if (h.includes("adı") || h.includes("türü") || h.includes("ölçü")) b.cols.size = c;
          else if (h === "adet" || h === "miktar") b.cols.qty = c;
          else if (h.includes("malzeme") || h.includes("kalite")) b.cols.grade = c;
          else if (h.includes("kaplama")) b.cols.coating = c;
        }
      }
      for (let r = headerRow + 1; r <= ws2.rowCount; r++) {
        const row = ws2.getRow(r);
        for (const b of blocks) {
          const g = (k: string) => (b.cols[k] ? cellValue(row.getCell(b.cols[k]).value) : null);
          const type = str(g("type"));
          const size = str(g("size"));
          if (!type && !size) continue;
          stock.push({
            type: type ?? "",
            size: size ?? "",
            qty: parseNum(g("qty")) ?? 0,
            grade: str(g("grade")),
            coating: str(g("coating")),
          });
        }
      }
    }
  }

  return { parts, stock, warnings };
}
