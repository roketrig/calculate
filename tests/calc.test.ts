import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { calcPart, matchMaterial, parseNum, pieceWeightKg, shapeFromRawSize, type Material, type Part } from "../lib/calc.ts";
import { buildWorkbook } from "../lib/excel-export.ts";
import { parseWorkbook } from "../lib/excel-import.ts";

const close = (a: number | null, b: number, eps = 1e-6) => assert.ok(a !== null && Math.abs(a - b) < eps, `${a} ≠ ${b}`);

const st37: Material = { id: "m1", name: "ST37", aliases: ["S235"], density: 7.85, price_per_kg: 1, currency: "USD" };
const pas: Material = { id: "m2", name: "Paslanmaz", aliases: ["Stainless Steel"], density: 7.93, price_per_kg: 200, currency: "TRY" };

test("sayı ayrıştırma (Türkçe biçim)", () => {
  assert.equal(parseNum("1.234,5"), 1234.5);
  assert.equal(parseNum("12,75"), 12.75);
  assert.equal(parseNum("3.5"), 3.5);
  assert.equal(parseNum(""), null);
  assert.equal(parseNum("abc"), null);
});

test("ham ölçüden şekil", () => {
  assert.deepEqual(shapeFromRawSize("35x50X152"), { shape: "block", dims: { a: 35, b: 50, c: 152 } });
  assert.deepEqual(shapeFromRawSize("Ø20x100"), { shape: "round", dims: { d: 20, l: 100 } });
  assert.equal(shapeFromRawSize("hazır"), null);
});

test("ağırlık hesapları", () => {
  // 1000x1000x10 mm çelik sac = 78,5 kg
  close(pieceWeightKg("plate", { t: 10, w: 1000, l: 1000 }, 7.85), 78.5);
  // Ø20 x 1000 mm çelik mil ≈ 2,466 kg
  close(pieceWeightKg("round", { d: 20, l: 1000 }, 7.85), 2.4661, 1e-3);
  // Ø60x5 boru 1 m ≈ 6,782 kg
  close(pieceWeightKg("tube", { od: 60, wall: 5, l: 1000 }, 7.85), 6.7824, 1e-3);
  // 40x40x2 kutu 1 m ≈ 2,386 kg
  close(pieceWeightKg("box", { w: 40, h: 40, wall: 2, l: 1000 }, 7.85), 2.3864, 1e-3);
  close(pieceWeightKg("profile", { kgm: 2.5, l: 1600 }, 0), 4);
  // DXF net alan: 3 mm × 10000 mm² çelik = 0,2355 kg
  close(pieceWeightKg("sheet", { t: 3, area: 10000 }, 7.85), 0.2355);
  assert.equal(pieceWeightKg("block", { a: 10, b: 10 }, 7.85), null);
  assert.equal(pieceWeightKg("tube", { od: 10, wall: 6, l: 100 }, 7.85), null);
});

test("malzeme eşleştirme takma adla", () => {
  assert.equal(matchMaterial("Stainless Steel", [st37, pas])?.name, "Paslanmaz");
  assert.equal(matchMaterial("st37", [st37, pas])?.name, "ST37");
  assert.equal(matchMaterial("Bronz", [st37, pas]), undefined);
});

const basePart: Part = {
  id: "p1", project_id: "x", position: 0, name: "BLOK", qty: 2, series_qty: 6, material_id: "m1",
  material_text: "ST37", unit: "Adet", in_stock: null, production_data: null, raw_size: null,
  shape: "plate", dims: { t: 10, w: 100, l: 100 }, material_cost: 0, material_cost_auto: true,
  methods: [
    { method: "Lazer", unit_price: 50, currency: "TRY", lead_time: "", supplier: "" },
    { method: "Büküm", unit_price: 1, currency: "EUR", lead_time: "", supplier: "" },
  ],
  notes: null,
};

test("parça maliyeti: kg × kur + yöntemler, KDV ve seri", () => {
  const fx = { USD: 40, EUR: 45 };
  const c = calcPart(basePart, st37, fx, 20);
  close(c.weightKg, 0.785);
  close(c.materialUnit, 0.785 * 40);
  close(c.methodsUnit, 95);
  close(c.unitCost, 31.4 + 95);
  close(c.total, 126.4 * 2);
  close(c.totalVat, 126.4 * 2 * 1.2);
  close(c.seriesTotalVat, 126.4 * 6 * 1.2);
  assert.equal(c.missingFx, false);
});

test("kur yoksa uyarı verir, elle malzeme fiyatı kullanılır", () => {
  const c = calcPart(basePart, st37, null, 20);
  assert.equal(c.missingFx, true);
  const manual = calcPart({ ...basePart, material_cost_auto: false, material_cost: 10, methods: [] }, st37, null, 20);
  close(manual.unitCost, 10);
});

test("dışa aktarılan Excel tekrar içe aktarılabilir", async () => {
  const fx = { USD: 40, EUR: 45, date: "03.12.2026" };
  const wb = buildWorkbook(ExcelJS, {
    projectName: "Test", vatRate: 20, parts: [basePart], materials: [st37], fx,
    stock: [{ type: "DIN912", size: "M5X12", qty: 50, grade: "8.8", coating: "Galvaniz" }],
  });
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf as ArrayBuffer);
  const af = wb2.worksheets[0].getCell("AF2").value as { result: number };
  close(af.result, 126.4 * 2 * 1.2, 0.02);
  const { parts, stock, warnings } = parseWorkbook(wb2);
  assert.deepEqual(warnings, []);
  assert.equal(parts.length, 1);
  assert.deepEqual(parts[0].methods.map((m) => m.method), ["Lazer", "Büküm"]);
  assert.equal(parts[0].methods[1].unit_price, 45);
  assert.equal(stock.length, 1);
});
