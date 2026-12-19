import { test } from "node:test";
import assert from "node:assert/strict";
import { calcPart, materialPrice, pieceWeightKg, setMaterialPrice, type Part } from "../lib/calc.ts";
import { barsNeeded, CATALOG, CATALOG_BY_ID, facetOptions, matches, matchesText, parsePriceCsv } from "../lib/catalog.ts";

const near = (a: number | null, b: number, pct: number) => assert.ok(a !== null && Math.abs(a - b) / b <= pct / 100, `${a} ≠ ${b} (±%${pct})`);
const get = (id: string) => CATALOG_BY_ID.get(id) ?? assert.fail(`katalogda yok: ${id}`);
const kgM = (id: string) => {
  const it = get(id);
  return pieceWeightKg(it.shape, { ...it.dims, [it.shape === "block" ? "b" : "l"]: 1000 }, it.density);
};

test("katalog: kimlikler tekil, her ürünün ağırlığı hesaplanır", () => {
  assert.equal(CATALOG_BY_ID.size, CATALOG.length);
  for (const it of CATALOG) {
    const kg = pieceWeightKg(it.shape, { l: 1000, b: 1000, ...it.dims }, it.density);
    assert.ok(kg && kg > 0, it.id);
  }
});

test("10x10 profil ağırlığı et kalınlığına göre (tedarikçi tablosuyla)", () => {
  near(kgM("kutu:10x10:0.8"), 0.23, 2);
  near(kgM("kutu:10x10:0.9"), 0.25, 3);
  near(kgM("kutu:10x10:1"), 0.28, 2);
  near(kgM("kutu:20x20:1"), 0.59, 2);
  near(kgM("kutu:20x20:1.5CR"), 0.86, 2);
  near(kgM("kutu:20x20:2HR"), 1.12, 2);
});

test("sac, mil, altıköşe ve yaklaşık ağırlıklar", () => {
  const s = get("sac:dkp:2:1000x2000");
  near(pieceWeightKg(s.shape, s.dims, 7.85), 31.4, 0.01);
  near(kgM("mil:ST37:20"), 2.466, 0.1);
  near(kgM("alti:ST37:17"), 1.96, 1);
  near(kgM("lama:ST37:40x10"), 3.14, 0.1);
  // Daire kesitli oval = boru
  near(get("d:32x32:2CR").dims.kgm, 1.68, 3);
  near(get("din934:8:8").dims.kg * 1000, 5.2, 12);
  near(get("din125:8:Çelik").dims.kg * 1000, 1.83, 3);
});

const part = (dims: Part["dims"], shape: Part["shape"] = "box"): Part => ({
  id: "p", project_id: "x", position: 0, name: "P", qty: 4, series_qty: null, material_id: null, material_text: null, unit: "Adet",
  in_stock: null, production_data: null, raw_size: null, shape, dims, material_cost: 0, material_cost_auto: true, methods: [], notes: null,
});
const steel = { id: "m", name: "ST37", aliases: [], density: 7.85, price_per_kg: 50, currency: "TRY" as const };

test("birim fiyat adet / metre / kg bazında işler", () => {
  const d = { w: 10, h: 10, wall: 1, l: 500 };
  const cost = (x: object) => calcPart(part({ ...d, ...x }), steel, null, 20).materialUnit;
  near(cost({ unit_price: 25.98, price_unit: 2 }), 12.99, 0.001);
  near(cost({ unit_price: 25.98, price_unit: 1 }), 25.98, 0.001);
  near(cost({ unit_price: 100, price_unit: 3 }), 14.13, 0.001);
  near(cost({}), 7.065, 0.001); // fiyat yoksa malzemenin kg fiyatı
  assert.equal(calcPart(part({ kg: 0.01, unit_price: 5, price_unit: 2 }, "piece"), undefined, null, 20).materialUnit, 0); // boyu yok
});

test("proje ekranında fiyat değişince ölçüler korunur", () => {
  const p = part({ w: 10, h: 10, wall: 1, l: 500 });
  const a = { ...p, ...setMaterialPrice(p, 25.98, 2) } as Part;
  assert.deepEqual(a.dims, { w: 10, h: 10, wall: 1, l: 500, unit_price: 25.98, price_unit: 2 });
  near(calcPart(a, steel, null, 20).materialUnit, 12.99, 0.001);
  // Fiyat silinince malzemenin kg fiyatına dönülür
  near(calcPart({ ...a, ...setMaterialPrice(a, null, 2) } as Part, steel, null, 20).materialUnit, 7.065, 0.001);
  // Elle girilmiş tutar adet fiyatı olarak görünür ve tutarı değişmeden taşınır
  const manual = { ...p, material_cost_auto: false, material_cost: 80 };
  assert.deepEqual(materialPrice(manual), { price: 80, unit: 1 });
  near(calcPart({ ...manual, ...setMaterialPrice(manual, 80, 1) } as Part, steel, null, 20).materialUnit, 80, 0.001);
});

test("filtre: aynı filtrede VEYA, farklı filtrede VE, sayılar doğru", () => {
  const items = CATALOG.filter((i) => i.group === "kutu");
  const f = { size: ["10x10", "20x20"], thickness: ["1", "1.5"] };
  const hit = items.filter((i) => matches(i, f));
  assert.deepEqual(hit.map((i) => i.id).sort(), ["kutu:10x10:1", "kutu:20x20:1", "kutu:20x20:1.5CR", "kutu:20x20:1.5HR"]);
  const size = facetOptions(items, f).find((x) => x.key === "size")!;
  assert.equal(size.options.find((o) => o.value === "30x30")!.count, 3); // seçili ebatlar kendi sayısını etkilemez
  assert.ok(matchesText(get("kutu:10x10:1"), "10/10 profil"));
  assert.ok(matchesText(get("kutu:20x20:1.5HR"), "20x20x1.5"));
  assert.ok(matchesText(get("din912:8x30:8.8"), "din 912 m8x30 8.8"));
  assert.ok(matchesText(get("kutu:10x10:1"), "KUTU 10 x 10"));
});

test("fiyat listesi CSV", () => {
  const r = parsePriceCsv("\uFEFFtur;ebat;et;kalite;fiyat;birim;kaynak\r\nkutu;10x10;1;;25,98;metre;Liste\r\nboru;25,4;1,5;HR;1.059,26;metre;Liste\r\nkutu;11x11;1;;5;metre;Liste\r\n");
  assert.equal(r.loaded, 2);
  assert.equal(r.skipped.length, 1);
  assert.deepEqual(r.list.prices["boru:25.4:1.5HR"], [1059.26, 2]);
  assert.equal(r.list.source, "Liste");
  assert.throws(() => parsePriceCsv("a;b\n1;2"), /tur/);
});

test("gereken 6 m boy sayısı", () => {
  assert.equal(barsNeeded(500, 12), 1);
  assert.equal(barsNeeded(500, 13), 2);
  assert.equal(barsNeeded(3500, 2), 2);
  assert.equal(barsNeeded(7000, 1), null);
});
