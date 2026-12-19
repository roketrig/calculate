import { test } from "node:test";
import assert from "node:assert/strict";
import type { Material } from "../lib/calc.ts";
import { CATALOG_BY_ID } from "../lib/catalog.ts";
import { CALC_SHAPES, calcWeightLine, lineName, lineProblem, lineWeight, weightToPart, type CalcKey, type WeightLine } from "../lib/weight.ts";

const near = (a: number | null, b: number, pct = 0.1) => assert.ok(a !== null && Math.abs(a - b) / b <= pct / 100, `${a} ≠ ${b} (±%${pct})`);
const line = (calc: CalcKey, dims: Record<string, number>, x: Partial<WeightLine> = {}): WeightLine => ({
  key: "k", calc, dims, standard: null, material: "ST37", density: 7.85, qty: 1, price: null, unit: 3, ...x,
});
const st37: Material = { id: "m1", name: "ST37", aliases: [], density: 7.85, price_per_kg: 40, currency: "TRY" };

test("her şeklin ağırlığı (elle hesaplanan kesitlerle)", () => {
  near(lineWeight(line("sac", { w: 1000, l: 2000, t: 2 })), 31.4);
  near(lineWeight(line("sac", { w: 1000, l: 2000, t: 2 }, { density: 7.86 })), 31.44); // esnmetal.com sonucu
  near(lineWeight(line("kutu", { w: 40, h: 40, wall: 2, l: 1000 })), 2.386);
  near(lineWeight(line("kutu", { w: 100, h: 100, wall: 5, r: 10, l: 1000 })), 14.41, 0.2); // EN 10219: 18,4 cm²
  near(lineWeight(line("kare", { a: 20, b: 1000 })), 3.14);
  near(lineWeight(line("lama", { a: 40, c: 10, b: 1000 })), 3.14);
  near(lineWeight(line("boru", { od: 60, wall: 5, l: 1000 })), 6.782);
  near(lineWeight(line("mil", { d: 20, l: 1000 })), 2.466);
  near(lineWeight(line("altikose", { s: 17, l: 1000 })), 1.965);
  near(lineWeight(line("kosebent", { a: 40, b: 40, t: 4, l: 1000 })), 2.386);
  near(lineWeight(line("t", { a: 50, b: 50, t: 6, l: 1000 })), 4.427);
  near(lineWeight(line("u", { a: 100, b: 50, t: 4, l: 1000 })), 0.00785 * (4 * 192 - 2 * (1 - Math.PI / 4) * 16));
  near(lineWeight(line("u", { a: 100, b: 50, t: 4, r: 4, l: 1000 })), 0.00785 * (4 * 192 - 2 * (1 - Math.PI / 4) * 48));
});

test("standart profiller EN tablo değerleriyle", () => {
  const kgm = (id: string) => CATALOG_BY_ID.get(id)!.dims.kgm;
  for (const [id, v] of [["hea:100", 16.7], ["hea:200", 42.3], ["hea:300", 88.3], ["hea:600", 178], ["heb:100", 20.4], ["heb:200", 61.3], ["heb:300", 117], ["heb:1000", 314], ["upe:100", 9.82], ["upe:200", 22.8], ["upe:300", 44.4]] as const)
    near(kgm(id), v, 0.6);
  // IPE tablosu kesit ölçüsünden de çıkmalı: IPE 200 = 200x100x5,6x8,5 r12; IPE 600 = 600x220x12x19 r24
  const I = (h: number, b: number, w: number, f: number, r: number) => (2 * b * f + (h - 2 * f) * w + (4 - Math.PI) * r * r) * 0.00785;
  near(kgm("ipe:200"), I(200, 100, 5.6, 8.5, 12), 0.5);
  near(kgm("ipe:600"), I(600, 220, 12, 19, 24), 0.6);
  near(lineWeight(line("standart", { l: 6000 }, { standard: "npu:100" })), 63.6);
});

test("eksik ve uyumsuz ölçü açıklanır", () => {
  assert.equal(lineProblem(line("sac", { w: 1000 })), "Eksik: Boy (B), Kalınlık (t)");
  assert.match(lineProblem(line("boru", { od: 10, wall: 6, l: 100 }))!, /kesit oluşmuyor/);
  assert.match(lineProblem(line("kutu", { w: 20, h: 20, wall: 2, r: 11, l: 100 }))!, /kesit oluşmuyor/);
  assert.match(lineProblem(line("standart", { l: 100 }))!, /Profil/);
  assert.equal(lineProblem(line("kutu", { w: 20, h: 20, wall: 2, l: 100 })), null); // radyus isteğe bağlı
});

test("projeye yazılan parça listedeki kg ve tutarı korur", () => {
  const dims: Record<CalcKey, Record<string, number>> = {
    sac: { w: 500, l: 400, t: 3 }, kutu: { w: 40, h: 20, wall: 2, r: 3, l: 700 }, kare: { a: 20, b: 700 }, lama: { a: 40, c: 5, b: 700 },
    boru: { od: 42, wall: 2, l: 700 }, mil: { d: 25, l: 700 }, altikose: { s: 19, l: 700 }, kosebent: { a: 50, b: 30, t: 4, l: 700 },
    t: { a: 40, b: 40, t: 5, l: 700 }, u: { a: 80, b: 40, t: 3, r: 3, l: 700 }, standart: { l: 700 },
  };
  for (const s of CALC_SHAPES)
    for (const x of [{}, { material: "Bakır", density: 8.96 }, { density: 7.9 }]) {
      const l = line(s.key, dims[s.key], { standard: "npu:80", qty: 3, price: 10, ...x });
      const c = calcWeightLine(l, [st37], null);
      near(c.weightKg, lineWeight(l)!, 1e-6);
      near(c.total, lineWeight(l)! * 30, 1e-6);
      if (s.key !== "sac") near(calcWeightLine({ ...l, unit: 2 }, [st37], null).total, 21, 1e-6); // 0,7 m × 10 ₺ × 3
    }
  // Fiyat yoksa malzemenin kg fiyatı
  near(calcWeightLine(line("sac", dims.sac), [st37], null).total, 4.71 * 40);
  // Önceki şekilden kalan ölçüler taşınmaz
  const p = weightToPart(line("kare", { a: 20, b: 700, c: 5, t: 3, w: 9 }), [st37]);
  assert.deepEqual(p.dims, { a: 20, b: 700, c: 20 });
  assert.equal(lineName(line("kutu", { w: 40, h: 20, wall: 1.5, l: 700 })), "Kutu profil 40x20x1,5 L=700");
});
