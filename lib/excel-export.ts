import type ExcelJS from "exceljs";
import { calcPart, toTRY, type FxRates, type Material, type Part } from "./calc.ts";

type Stock = { type: string; size: string; qty: number; grade: string | null; coating: string | null };

const HEADERS: Record<string, string> = {
  C: "Part Name", D: "Miktar", E: "SERİ", F: "Malzeme", G: "Birim", H: "Stok", I: "Üretim Data",
  J: "Tedarik Yöntemi-1", K: "Malzeme Ölçüleri", L: "Malzeme Fiyat (birim)", M: "Birim Fiyat TY-1",
  N: "Fiyat TY-1", O: "KDV Dahil TY-1", P: "Tedarik Yöntemi-2", Q: "Birim Fiyat TY-2", R: "Fiyat TY-2",
  S: "KDV Dahil TY-2", T: "Tedarik Yöntemi-3", U: "Birim Fiyat TY-3", V: "Fiyat TY-3", W: "KDV Dahil TY-3",
  X: "Tedarik Yöntemi-4", Y: "Birim Fiyat TY-4", Z: "Fiyat TY-4", AA: "KDV Dahil TY-4",
  AB: "Tedarik Yöntemi-5", AC: "Termin Süresi TY-1", AD: "Termin Süresi TY-2", AE: "Termin Süresi TY-3",
  AF: "Fiyatı (KDV dahil)", AG: "SERİ FİYAT (KDV dahil)", AH: "Tedarikçi-1", AI: "Tedarikçi-2",
  AJ: "Tedarikçi-3", AK: "Tedarikçi-4", AL: "Birim Kg", AM: "Toplam Kg", AN: "Seri Kg", AO: "Birim Fiyat TY-5",
};

const METHOD_COLS = [
  { name: "J", price: "M", total: "N", vat: "O", lead: "AC", supplier: "AH" },
  { name: "P", price: "Q", total: "R", vat: "S", lead: "AD", supplier: "AI" },
  { name: "T", price: "U", total: "V", vat: "W", lead: "AE", supplier: "AJ" },
  { name: "X", price: "Y", total: "Z", vat: "AA", lead: null, supplier: "AK" },
  { name: "AB", price: "AO", total: null, vat: null, lead: null, supplier: null },
];

const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildWorkbook(
  ExcelJSmod: typeof ExcelJS,
  opts: { projectName: string; vatRate: number; parts: Part[]; materials: Material[]; fx: FxRates | null; stock: Stock[] },
): ExcelJS.Workbook {
  const { parts, materials, fx, vatRate, stock } = opts;
  const k = 1 + vatRate / 100;
  const wb = new ExcelJSmod.Workbook();
  const ws = wb.addWorksheet("Sayfa1");

  for (const [col, h] of Object.entries(HEADERS)) {
    const c = ws.getCell(`${col}1`);
    c.value = h;
    c.font = { bold: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };
  }

  parts.forEach((p, i) => {
    const r = i + 2;
    const mat = materials.find((m) => m.id === p.material_id);
    const c = calcPart(p, mat, fx, vatRate);
    const set = (col: string, v: ExcelJS.CellValue) => (ws.getCell(`${col}${r}`).value = v);
    const qty = p.qty ?? 0;
    const sq = p.series_qty ?? 0;

    set("C", p.name);
    set("D", p.qty);
    set("E", p.series_qty);
    set("F", mat?.name ?? p.material_text);
    set("G", p.unit);
    set("H", p.in_stock);
    set("I", p.production_data);
    set("K", p.raw_size);
    set("L", r2(c.materialUnit));

    let priceSum = c.materialUnit;
    const vatCells = [`L${r}*D${r}*${k}`];
    METHOD_COLS.forEach((cols, mi) => {
      const m = p.methods?.[mi];
      const unit = m ? toTRY(m.unit_price, m.currency ?? "TRY", fx) ?? 0 : 0;
      priceSum += unit;
      set(cols.name, m?.method || null);
      set(cols.price, m && m.unit_price !== null ? r2(unit) : null);
      if (cols.total && cols.vat) {
        set(cols.total, { formula: `${cols.price}${r}*D${r}`, result: r2(unit * qty) });
        set(cols.vat, { formula: `${cols.total}${r}*${k}`, result: r2(unit * qty * k) });
        vatCells.push(`${cols.vat}${r}`);
      } else {
        vatCells.push(`${cols.price}${r}*D${r}*${k}`);
      }
      if (cols.lead) set(cols.lead, m?.lead_time || null);
      if (cols.supplier) set(cols.supplier, m?.supplier || null);
    });

    set("AF", { formula: vatCells.join("+"), result: r2(priceSum * qty * k) });
    set("AG", { formula: `(L${r}+M${r}+Q${r}+U${r}+Y${r}+AO${r})*E${r}*${k}`, result: r2(priceSum * sq * k) });
    if (c.weightKg !== null) {
      set("AL", Math.round(c.weightKg * 1000) / 1000);
      set("AM", { formula: `AL${r}*D${r}`, result: c.weightKg * qty });
      set("AN", { formula: `AL${r}*E${r}`, result: c.weightKg * sq });
    }
  });

  const last = parts.length + 1;
  const tr = last + 2;
  ws.getCell(`C${tr}`).value = "TOPLAM";
  ws.getCell(`C${tr}`).font = { bold: true };
  for (const col of ["AF", "AG", "AM", "AN"]) {
    const cell = ws.getCell(`${col}${tr}`);
    cell.value = { formula: `SUM(${col}2:${col}${last})` };
    cell.font = { bold: true };
  }
  for (const col of ["L", "M", "N", "O", "Q", "R", "S", "U", "V", "W", "Y", "Z", "AA", "AF", "AG", "AO"]) {
    ws.getColumn(col).numFmt = '#,##0.00 "₺"';
  }
  ws.getColumn("AL").numFmt = "0.000";
  ws.getColumn("AM").numFmt = "0.000";
  ws.getColumn("AN").numFmt = "0.000";
  ws.getColumn("C").width = 36;
  ws.views = [{ state: "frozen", xSplit: 3, ySplit: 1 }];

  if (stock.length) {
    const s2 = wb.addWorksheet("Sayfa2");
    s2.addRow(["Tipi", "Ölçü / Türü", "Adet", "Malzeme", "Kaplama"]).font = { bold: true };
    for (const s of stock) s2.addRow([s.type, s.size, s.qty, s.grade, s.coating]);
    s2.getColumn(2).width = 16;
  }

  const info = wb.addWorksheet("Bilgi");
  info.addRow(["Proje", opts.projectName]);
  info.addRow(["KDV %", vatRate]);
  info.addRow(["USD/TRY", fx?.USD ?? "–"]);
  info.addRow(["EUR/TRY", fx?.EUR ?? "–"]);
  info.addRow(["Kur tarihi", fx?.date ?? "–"]);
  info.addRow(["Oluşturma", new Date().toLocaleString("tr-TR")]);
  info.getColumn(1).width = 14;
  info.getColumn(2).width = 30;
  return wb;
}
