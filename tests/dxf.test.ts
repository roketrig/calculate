import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDxf } from "../lib/dxf.ts";
import { buildContours, measure } from "../lib/geometry.ts";

const close = (a: number, b: number, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

/** Basit DXF üretici: [kod, değer] çiftleri */
function dxf(entities: (string | number)[][], opts: { insunits?: number; blocks?: (string | number)[][] } = {}) {
  const lines: (string | number)[] = [];
  const push = (...pairs: (string | number)[]) => lines.push(...pairs);
  if (opts.insunits !== undefined) push(0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, opts.insunits, 0, "ENDSEC");
  if (opts.blocks) {
    push(0, "SECTION", 2, "BLOCKS");
    for (const b of opts.blocks) push(...b);
    push(0, "ENDSEC");
  }
  push(0, "SECTION", 2, "ENTITIES");
  for (const e of entities) push(...e);
  push(0, "ENDSEC", 0, "EOF");
  return lines.join("\n");
}
const line = (x1: number, y1: number, x2: number, y2: number, layer = "0") => [0, "LINE", 8, layer, 10, x1, 20, y1, 11, x2, 21, y2];
const circle = (x: number, y: number, r: number) => [0, "CIRCLE", 8, "0", 10, x, 20, y, 40, r];

test("dikdörtgen (LINE'lar) + delik: kesim boyu, delme, net alan", () => {
  const text = dxf([line(0, 0, 100, 0), line(100, 50, 100, 0), line(100, 50, 0, 50), line(0, 50, 0, 0), circle(50, 25, 10)]);
  const r = parseDxf(text);
  const m = measure(buildContours(r.paths));
  close(m.cutLength, 300 + 2 * Math.PI * 10);
  assert.equal(m.pierces, 2);
  assert.equal(m.outerCount, 1);
  assert.equal(m.holeCount, 1);
  assert.equal(m.openCount, 0);
  close(m.netArea, 5000 - Math.PI * 100, 2e-3);
  close(m.bbox.w, 100);
  close(m.bbox.h, 50);
});

test("LWPOLYLINE bulge (yarım daire uçlu kanal) ve ARC", () => {
  // 0,0 → 100,0 yay(bulge 1) → 100,20 → 0,20 yay(bulge 1) kapalı: iki yarım daire r=10
  const text = dxf([
    [0, "LWPOLYLINE", 8, "0", 90, 4, 70, 1, 10, 0, 20, 0, 10, 100, 20, 0, 42, 1, 10, 100, 20, 20, 10, 0, 20, 20, 42, 1],
    [0, "ARC", 8, "0", 10, 0, 20, 100, 40, 5, 50, 0, 51, 90],
  ]);
  const m = measure(buildContours(parseDxf(text).paths));
  close(m.cutLength, 200 + 2 * Math.PI * 10 + (Math.PI * 5) / 2);
  close(m.netArea, 100 * 20 + Math.PI * 100, 2e-3);
  assert.equal(m.pierces, 2);
  assert.equal(m.openCount, 1);
});

test("inç birimi ve büküm katmanı hariç tutma", () => {
  const text = dxf([line(0, 0, 1, 0), line(1, 0, 1, 1), line(1, 1, 0, 1), line(0, 1, 0, 0), line(0, 0.5, 1, 0.5, "BEND")], { insunits: 1 });
  const r = parseDxf(text);
  assert.equal(r.unitScale, 25.4);
  const cs = buildContours(r.paths);
  const all = measure(cs);
  const cut = measure(cs, ["BEND"]);
  close(all.cutLength, 25.4 * 5);
  close(cut.cutLength, 25.4 * 4);
  assert.equal(cut.pierces, 1);
  close(cut.netArea, 25.4 * 25.4);
});

test("INSERT: blok, ölçek ve döndürme", () => {
  const blocks = [[0, "BLOCK", 8, "0", 2, "P", 10, 0, 20, 0, ...circle(0, 0, 10)], [0, "ENDBLK"]];
  const text = dxf(
    [
      [0, "INSERT", 8, "KES", 2, "P", 10, 100, 20, 0, 41, 2, 42, 2, 50, 90],
      [0, "TEXT", 8, "0", 1, "yazı"],
    ],
    { blocks: blocks.map((b) => b.flat()) },
  );
  const r = parseDxf(text);
  const m = measure(buildContours(r.paths));
  close(m.cutLength, 2 * Math.PI * 20);
  close(m.bbox.minX, 80, 1e-3);
  assert.equal(r.skipped.TEXT, 1);
  assert.equal(r.paths[0].layer, "KES");
});

test("ELLIPSE ve SPLINE (kapalı B-spline yaklaşık)", () => {
  const ell = [0, "ELLIPSE", 8, "0", 10, 0, 20, 0, 11, 20, 21, 0, 40, 0.5, 41, 0, 42, 6.283185307];
  // Derece 1 spline = kapalı kare (0,0)-(10,0)-(10,10)-(0,10)-(0,0)
  const spl = [0, "SPLINE", 8, "0", 70, 0, 71, 1, 72, 7, 73, 5, 40, 0, 40, 0, 40, 1, 40, 2, 40, 3, 40, 4, 40, 4,
    10, 100, 20, 0, 10, 110, 20, 0, 10, 110, 20, 10, 10, 100, 20, 10, 10, 100, 20, 0];
  const m = measure(buildContours(parseDxf(dxf([ell, spl])).paths));
  // Elips çevresi (a=20, b=10) ≈ 96,88 (Ramanujan)
  const a = 20, b = 10;
  const per = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  close(m.cutLength, per + 40, 2e-3);
  assert.equal(m.pierces, 2);
  close(m.netArea, Math.PI * a * b + 100, 3e-3);
});

test("geçersiz ve ikili dosya hata verir", () => {
  assert.throws(() => parseDxf("merhaba"), /DXF/);
  assert.throws(() => parseDxf("AutoCAD Binary DXF\r\n..."), /binary/);
});

test("ezdxf ile üretilmiş gerçekçi DXF (R2018): bulge, oval, elips, fit-noktalı spline, blok, ölçü, tarama", async () => {
  const fs = await import("node:fs");
  const r = parseDxf(fs.readFileSync(new URL("./fixtures/ornek-parca.dxf", import.meta.url), "utf8"));
  const cs = buildContours(r.paths);
  const m = measure(cs, ["BUKUM"]);
  // ezdxf düzleştirmesiyle beklenen kesim boyu 1393,715 mm
  close(m.cutLength, 1393.715, 2e-4);
  assert.equal(m.pierces, 8);
  assert.equal(m.outerCount, 1);
  assert.equal(m.holeCount, 7);
  assert.equal(m.openCount, 0);
  assert.deepEqual(r.skipped, { TEXT: 1, DIMENSION: 1, HATCH: 1 });
  close(m.bbox.w, 300);
  close(m.bbox.h, 150);
});
