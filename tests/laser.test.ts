import { test } from "node:test";
import assert from "node:assert/strict";
import { nest } from "../lib/nesting.ts";
import { DEFAULT_LASER_SETTINGS, guessGroup, lookupParam, pieceTime, quote, type LaserParam } from "../lib/laser.ts";
import type { Metrics } from "../lib/geometry.ts";

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

function overlaps(p: { x: number; y: number; w: number; h: number; rot: boolean }[], gap: number) {
  const r = p.map((a) => ({ x: a.x, y: a.y, w: a.rot ? a.h : a.w, h: a.rot ? a.w : a.h }));
  for (let i = 0; i < r.length; i++)
    for (let j = i + 1; j < r.length; j++) {
      const a = r[i], b = r[j];
      if (a.x < b.x + b.w + gap - 1e-6 && b.x < a.x + a.w + gap - 1e-6 && a.y < b.y + b.h + gap - 1e-6 && b.y < a.y + a.h + gap - 1e-6) return true;
    }
  return false;
}

test("yerleşim: sığan adet, çakışma yok, plaka sınırı içinde", () => {
  // 2000x1000, kenar 10, boşluk 5 → kullanılabilir 1985x985 (+gap): 200x100 parçalar (205x105 kutu) → 9 x 9 = 81
  const r = nest([{ w: 200, h: 100, qty: 81 }], 2000, 1000, 5, 10);
  assert.equal(r.plates.length, 1);
  assert.equal(r.plates[0].length, 81);
  assert.ok(!overlaps(r.plates[0], 5));
  for (const p of r.plates[0]) {
    const w = p.rot ? p.h : p.w, h = p.rot ? p.w : p.h;
    assert.ok(p.x >= 10 && p.y >= 10 && p.x + w <= 1990 + 1e-6 && p.y + h <= 990 + 1e-6, JSON.stringify(p));
  }
  const r2 = nest([{ w: 200, h: 100, qty: 82 }], 2000, 1000, 5, 10);
  assert.equal(r2.plates.length, 2);
});

test("yerleşim: döndürme gerekir, sığmayan parça raporlanır, karışık ölçüler", () => {
  const r = nest([{ w: 900, h: 1500, qty: 2 }], 2000, 1000, 5, 10);
  assert.equal(r.plates.length, 2);
  assert.ok(r.plates[0][0].rot);
  const big = nest([{ w: 2500, h: 100, qty: 1 }], 2000, 1000, 5, 10);
  assert.deepEqual(big.unplaced, [{ item: 0, count: 1 }]);
  const mix = nest([{ w: 600, h: 400, qty: 5 }, { w: 120, h: 80, qty: 40 }, { w: 300, h: 300, qty: 6 }], 3000, 1500, 5, 10);
  for (const p of mix.plates) assert.ok(!overlaps(p, 5));
  assert.equal(mix.plates.flat().length, 51);
  assert.equal(mix.plates.length, 1);
});

const params: LaserParam[] = [
  { grp: "Çelik", thickness: 2, speed: 10000, pierce_s: 0.2, gas: "Azot" },
  { grp: "Çelik", thickness: 4, speed: 4000, pierce_s: 0.6, gas: "Oksijen" },
];

test("parametre: birebir, ara değer, dış değer uyarısı; grup tahmini", () => {
  assert.equal(lookupParam(params, "Çelik", 2)!.speed, 10000);
  const mid = lookupParam(params, "Çelik", 3)!;
  close(mid.speed, 7000);
  close(mid.pierce_s, 0.4);
  assert.match(lookupParam(params, "Çelik", 6)!.note!, /en fazla 4/);
  assert.equal(lookupParam(params, "Paslanmaz", 2), null);
  assert.equal(guessGroup("ST37"), "Çelik");
  assert.equal(guessGroup("Stainless Steel"), "Paslanmaz");
  assert.equal(guessGroup("AL6061"), "Alüminyum");
  assert.equal(guessGroup("Kestamit"), null);
});

const metrics = (cut: number, pierces: number, area: number, w = 100, h = 50): Metrics => ({
  cutLength: cut, pierces, netArea: area, bbox: { minX: 0, minY: 0, maxX: w, maxY: h, w, h },
  outerCount: 1, holeCount: pierces - 1, openCount: 0, layers: {},
});

test("süre ve fiyat", () => {
  const s = { ...DEFAULT_LASER_SETTINGS, corner_factor: 1, rapid_speed: 0, hourly_rate: 600, fire_pct: 0, plate_load_min: 0 };
  // 1000 mm / 10000 mm/dk = 0,1 dk + 2 × 0,2 sn = 0,00667 dk
  const t = pieceTime(metrics(1000, 2, 5000), { speed: 10000, pierce_s: 0.2 }, s);
  close(t.totalMin, 0.1 + 0.4 / 60);
  const q = quote({
    items: [{ metrics: metrics(1000, 2, 5000), qty: 10 }],
    plateCount: 1, plate: { w: 2000, h: 1000 }, thickness: 2, density: 7.85, kgPriceTRY: 50,
    param: { speed: 10000, pierce_s: 0.2 }, settings: s,
  });
  // makine: 10 × 0,10667 dk × 10 ₺/dk = 10,667 ₺; malzeme: 5000 mm² × 2 mm × 7,85 = 0,0785 kg × 50 = 3,925 ₺/adet
  close(q.machineCost, 10.6667, 1e-4);
  close(q.items[0].materialPiece, 3.925);
  close(q.items[0].piecePrice, 1.06667 + 3.925, 1e-4);
  close(q.total, q.items[0].piecePrice * 10);
  close(q.plateKg, 31.4);
  close(q.utilization, 50000 / 2_000_000);

  const withSetup = quote({
    items: [{ metrics: metrics(1000, 2, 5000), qty: 10 }],
    plateCount: 1, plate: { w: 2000, h: 1000 }, thickness: 2, density: 7.85, kgPriceTRY: 50,
    param: { speed: 10000, pierce_s: 0.2 }, settings: { ...s, setup_fee: 100, plate_load_min: 3, material_mode: "plate" },
  });
  // tam plaka: 31,4 kg × 50 = 1570 ₺; ek: 100 ₺ hazırlık + 3 dk × 10 ₺ yükleme
  close(withSetup.materialCost, 1570);
  close(withSetup.total, 1570 + 10.6667 + 100 + 30, 1e-4);
});
