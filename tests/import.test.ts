import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ExcelJS from "exceljs";
import { parseWorkbook } from "../lib/excel-import.ts";

const FILE = process.env.SAMPLE_XLSX ?? "../Tozko_Catapult_Man_Price_List_PT5_WS.xlsx";

test("örnek Excel'i ayrıştırır", { skip: !fs.existsSync(FILE) && `örnek Excel bulunamadı: ${FILE}` }, async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);
  const { parts, stock, warnings } = parseWorkbook(wb);
  assert.deepEqual(warnings, []);
  assert.equal(parts.length, 108);
  const kizak = parts.find((p) => p.name === "TASIYICI KIZAK")!;
  assert.equal(kizak.shape, "block");
  assert.deepEqual(kizak.dims, { a: 50, b: 180, c: 355 });
  assert.equal(kizak.methods[0].method, "Freze");
  const tetik = parts.find((p) => p.name === "TETIK KOL")!;
  assert.deepEqual(tetik.methods.map((m) => m.method), ["Lazer", "Büküm"]);
  const damper = parts.find((p) => p.name === "DAMPER - TC74-76-S")!;
  assert.equal(damper.methods[0].supplier, "Çiftel Kauçuk");
  assert.equal(parts.find((p) => p.name === "WS_20_80_1600")!.qty, 1.6);
  assert.ok(stock.length >= 40, `stok ${stock.length}`);
  assert.ok(stock.some((s) => s.type === "DIN912" && s.size === "M5X12" && s.qty === 50 && s.coating === "Galvaniz"));
  assert.ok(stock.some((s) => s.type === "Pul" && s.size === "M14" && s.qty === 50));
  console.log("parça", parts.length, "stok", stock.length);
});
