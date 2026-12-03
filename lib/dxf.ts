// ASCII DXF okuyucu: kesilecek geometriyi nokta dizilerine (path) çevirir.
// Desteklenen: LINE, ARC, CIRCLE, LWPOLYLINE, POLYLINE/VERTEX, ELLIPSE, SPLINE, INSERT (blok).
// Yazı, ölçü, tarama (TEXT, MTEXT, DIMENSION, HATCH…) kesilmez, atlanır.

export type Pt = [number, number];
export type Path = { pts: Pt[]; closed: boolean; layer: string };
export type DxfResult = {
  paths: Path[];
  insunits: number | null;
  unitScale: number; // çizim birimi → mm
  skipped: Record<string, number>;
  warnings: string[];
};

type Pair = [number, string];
type Ent = { type: string; g: Pair[]; vertices?: Ent[] };
type Block = { name: string; base: Pt; ents: Ent[] };

const UNIT_MM: Record<number, number> = { 0: 1, 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
const TOL = 0.01; // kiriş toleransı (çizim birimi)
const MAX_DEPTH = 8;

function toPairs(text: string): Pair[] {
  const lines = text.split(/\r\n|\r|\n/);
  const out: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (Number.isNaN(code)) continue;
    out.push([code, lines[i + 1].trim()]);
  }
  return out;
}

const num = (e: Ent, code: number, def = 0) => {
  const p = e.g.find((x) => x[0] === code);
  const v = p ? parseFloat(p[1]) : NaN;
  return Number.isFinite(v) ? v : def;
};
const str = (e: Ent, code: number) => e.g.find((x) => x[0] === code)?.[1] ?? "";
const nums = (e: Ent, code: number) => e.g.filter((x) => x[0] === code).map((x) => parseFloat(x[1]));

/** Yay için parça sayısı: kiriş toleransı ve en fazla 5° adım */
function segCount(r: number, sweep: number) {
  const a = Math.abs(sweep);
  if (r <= 0 || a === 0) return 1;
  const byTol = r > TOL ? a / (2 * Math.acos(1 - TOL / r)) : 1;
  return Math.min(2000, Math.max(2, Math.ceil(a / (Math.PI / 36)), Math.ceil(byTol)));
}

function arcPts(cx: number, cy: number, r: number, a0: number, sweep: number, includeStart = true): Pt[] {
  const n = segCount(r, sweep);
  const out: Pt[] = [];
  for (let i = includeStart ? 0 : 1; i <= n; i++) {
    const a = a0 + (sweep * i) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** Polyline köşe listesini (bulge'lı) noktalara açar */
function bulgePts(verts: { x: number; y: number; b: number }[], closed: boolean): Pt[] {
  const out: Pt[] = [];
  const n = verts.length;
  if (!n) return out;
  out.push([verts[0].x, verts[0].y]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p1 = verts[i];
    const p2 = verts[(i + 1) % n];
    if (p1.b && Math.abs(p1.b) > 1e-9) {
      const theta = 4 * Math.atan(p1.b);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-12) {
        const r = d / (2 * Math.sin(Math.abs(theta) / 2));
        const h = d / 2 / Math.tan(theta / 2);
        const cx = (p1.x + p2.x) / 2 - (dy / d) * h;
        const cy = (p1.y + p2.y) / 2 + (dx / d) * h;
        const a0 = Math.atan2(p1.y - cy, p1.x - cx);
        out.push(...arcPts(cx, cy, r, a0, theta, false));
        continue;
      }
    }
    out.push([p2.x, p2.y]);
  }
  if (closed && out.length > 1) out.pop(); // kapanış noktası ilk noktayla aynı
  return out;
}

/** NURBS / B-spline değerlendirme (de Boor) */
function splinePts(e: Ent): { pts: Pt[]; closed: boolean } | null {
  const deg = num(e, 71, 3);
  const knots = nums(e, 40);
  const weights = nums(e, 41);
  const cx = nums(e, 10);
  const cy = nums(e, 20);
  const fx = nums(e, 11);
  const fy = nums(e, 21);
  const closed = (num(e, 70) & 1) === 1;
  const ctrl: Pt[] = cx.map((x, i) => [x, cy[i] ?? 0]);
  if (ctrl.length > deg && knots.length === ctrl.length + deg + 1) {
    const w = ctrl.map((_, i) => (weights.length === ctrl.length ? weights[i] : 1));
    const t0 = knots[deg];
    const t1 = knots[ctrl.length];
    const samples = Math.min(4000, Math.max(32, ctrl.length * 16));
    const pts: Pt[] = [];
    for (let s = 0; s <= samples; s++) {
      const t = s === samples ? t1 - 1e-12 * Math.max(1, Math.abs(t1)) : t0 + ((t1 - t0) * s) / samples;
      let k = deg;
      while (k < ctrl.length - 1 && t >= knots[k + 1]) k++;
      const d: [number, number, number][] = [];
      for (let j = 0; j <= deg; j++) {
        const idx = j + k - deg;
        d.push([ctrl[idx][0] * w[idx], ctrl[idx][1] * w[idx], w[idx]]);
      }
      for (let r = 1; r <= deg; r++) {
        for (let j = deg; j >= r; j--) {
          const i = j + k - deg;
          const den = knots[i + deg - r + 1] - knots[i];
          const a = den === 0 ? 0 : (t - knots[i]) / den;
          d[j] = [
            (1 - a) * d[j - 1][0] + a * d[j][0],
            (1 - a) * d[j - 1][1] + a * d[j][1],
            (1 - a) * d[j - 1][2] + a * d[j][2],
          ];
        }
      }
      const [X, Y, W] = d[deg];
      pts.push([X / W, Y / W]);
    }
    const isClosed = closed || Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < TOL;
    if (isClosed) pts.pop();
    return { pts, closed: isClosed };
  }
  if (fx.length >= 2) {
    let fit: Pt[] = fx.map((x, i) => [x, fy[i] ?? 0]);
    const isClosed = closed || (fit.length > 3 && Math.hypot(fit[0][0] - fit[fit.length - 1][0], fit[0][1] - fit[fit.length - 1][1]) < TOL);
    if (isClosed && Math.hypot(fit[0][0] - fit[fit.length - 1][0], fit[0][1] - fit[fit.length - 1][1]) < TOL) fit = fit.slice(0, -1);
    return { pts: catmullRom(fit, isClosed), closed: isClosed };
  }
  return null;
}

/** Uyum noktalarından geçen yumuşak eğri (centripetal Catmull-Rom); CAD'in ara değer spline'ına çok yakındır */
function catmullRom(p: Pt[], closed: boolean): Pt[] {
  if (p.length < 3) return p;
  const n = p.length;
  const at = (i: number): Pt => {
    if (closed) return p[((i % n) + n) % n];
    if (i < 0) return [2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]];
    if (i >= n) return [2 * p[n - 1][0] - p[n - 2][0], 2 * p[n - 1][1] - p[n - 2][1]];
    return p[i];
  };
  const out: Pt[] = [p[0]];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const tj = (a: Pt, b: Pt, t: number) => t + Math.max(1e-9, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0, t1 = tj(p0, p1, t0), t2 = tj(p1, p2, t1), t3 = tj(p2, p3, t2);
    const steps = 24;
    for (let s = 1; s <= steps; s++) {
      const t = t1 + ((t2 - t1) * s) / steps;
      const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
        const k = (t - ta) / (tb - ta);
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      };
      const A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
      const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
      out.push(lerp(B1, B2, t1, t2));
    }
  }
  if (closed) out.pop();
  return out;
}

function entityPaths(e: Ent, blocks: Map<string, Block>, depth: number, skipped: Record<string, number>): Path[] {
  const layer = str(e, 8) || "0";
  const mirror = num(e, 230, 1) < 0; // OCS ekstrüzyon (0,0,-1): x aynalanır
  let res: Path[] = [];
  switch (e.type) {
    case "LINE":
      res = [{ pts: [[num(e, 10), num(e, 20)], [num(e, 11), num(e, 21)]], closed: false, layer }];
      break;
    case "CIRCLE": {
      const r = num(e, 40);
      const pts = arcPts(num(e, 10), num(e, 20), r, 0, 2 * Math.PI);
      pts.pop();
      res = [{ pts, closed: true, layer }];
      break;
    }
    case "ARC": {
      const a0 = (num(e, 50) * Math.PI) / 180;
      let a1 = (num(e, 51) * Math.PI) / 180;
      while (a1 <= a0) a1 += 2 * Math.PI;
      res = [{ pts: arcPts(num(e, 10), num(e, 20), num(e, 40), a0, a1 - a0), closed: false, layer }];
      break;
    }
    case "LWPOLYLINE": {
      const verts: { x: number; y: number; b: number }[] = [];
      for (const [c, v] of e.g) {
        if (c === 10) verts.push({ x: parseFloat(v), y: 0, b: 0 });
        else if (c === 20 && verts.length) verts[verts.length - 1].y = parseFloat(v);
        else if (c === 42 && verts.length) verts[verts.length - 1].b = parseFloat(v);
      }
      const closed = (num(e, 70) & 1) === 1;
      res = [{ pts: bulgePts(verts, closed), closed, layer }];
      break;
    }
    case "POLYLINE": {
      const flags = num(e, 70);
      if (flags & (16 | 64)) {
        skipped["POLYLINE (3B/yüzey)"] = (skipped["POLYLINE (3B/yüzey)"] ?? 0) + 1;
        return [];
      }
      const verts = (e.vertices ?? [])
        .filter((v) => !(num(v, 70) & 16))
        .map((v) => ({ x: num(v, 10), y: num(v, 20), b: num(v, 42) }));
      const closed = (flags & 1) === 1;
      res = [{ pts: bulgePts(verts, closed), closed, layer }];
      break;
    }
    case "ELLIPSE": {
      const [cx, cy, mx, my, ratio] = [num(e, 10), num(e, 20), num(e, 11), num(e, 21), num(e, 40, 1)];
      const t0 = num(e, 41, 0);
      let t1 = num(e, 42, 2 * Math.PI);
      while (t1 <= t0) t1 += 2 * Math.PI;
      const full = Math.abs(t1 - t0 - 2 * Math.PI) < 1e-6;
      const n = segCount(Math.hypot(mx, my), t1 - t0) * 2;
      const pts: Pt[] = [];
      for (let i = 0; i <= n; i++) {
        const t = t0 + ((t1 - t0) * i) / n;
        pts.push([cx + mx * Math.cos(t) - ratio * my * Math.sin(t), cy + my * Math.cos(t) + ratio * mx * Math.sin(t)]);
      }
      if (full) pts.pop();
      res = [{ pts, closed: full, layer }];
      break;
    }
    case "SPLINE": {
      const s = splinePts(e);
      if (s) res = [{ ...s, layer }];
      break;
    }
    case "INSERT": {
      const blk = blocks.get(str(e, 2));
      if (!blk || depth >= MAX_DEPTH) return [];
      const [ix, iy] = [num(e, 10), num(e, 20)];
      const [sx, sy] = [num(e, 41, 1), num(e, 42, 1)];
      const rot = (num(e, 50) * Math.PI) / 180;
      const [c, s] = [Math.cos(rot), Math.sin(rot)];
      for (const be of blk.ents) {
        for (const p of entityPaths(be, blocks, depth + 1, skipped)) {
          res.push({
            closed: p.closed,
            layer: p.layer === "0" ? layer : p.layer,
            pts: p.pts.map(([x, y]) => {
              const X = (x - blk.base[0]) * sx;
              const Y = (y - blk.base[1]) * sy;
              return [ix + X * c - Y * s, iy + X * s + Y * c];
            }),
          });
        }
      }
      break;
    }
    default:
      skipped[e.type] = (skipped[e.type] ?? 0) + 1;
      return [];
  }
  if (mirror) for (const p of res) p.pts = p.pts.map(([x, y]) => [-x, y]);
  return res;
}

export function parseDxf(text: string): DxfResult {
  if (text.startsWith("AutoCAD Binary DXF")) throw new Error("İkili (binary) DXF desteklenmiyor; DXF'i ASCII olarak kaydedin.");
  const pairs = toPairs(text);
  if (!pairs.some(([c, v]) => c === 0 && v === "SECTION")) throw new Error("Geçerli bir DXF dosyası değil.");

  let insunits: number | null = null;
  const blocks = new Map<string, Block>();
  const top: Ent[] = [];
  let section = "";
  let curBlock: Block | null = null;
  let cur: Ent | null = null;
  let curPoly: Ent | null = null;

  const finish = () => {
    if (!cur) return;
    const e = cur;
    cur = null;
    if (e.type === "VERTEX" && curPoly) {
      curPoly.vertices!.push(e);
      return;
    }
    if (e.type === "SEQEND") {
      curPoly = null;
      return;
    }
    if (section === "BLOCKS") {
      if (e.type === "BLOCK") {
        curBlock = { name: str(e, 2), base: [num(e, 10), num(e, 20)], ents: [] };
        return;
      }
      if (e.type === "ENDBLK") {
        if (curBlock) blocks.set(curBlock.name, curBlock);
        curBlock = null;
        return;
      }
      if (curBlock) curBlock.ents.push(e);
    } else if (section === "ENTITIES") {
      top.push(e);
    }
    if (e.type === "POLYLINE") {
      e.vertices = [];
      curPoly = e;
    }
  };

  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0) {
      finish();
      if (v === "SECTION") {
        section = pairs[i + 1]?.[0] === 2 ? pairs[i + 1][1] : "";
        i++;
        continue;
      }
      if (v === "ENDSEC") {
        section = "";
        continue;
      }
      if (v === "EOF") break;
      if (section === "ENTITIES" || section === "BLOCKS") cur = { type: v, g: [] };
      continue;
    }
    if (section === "HEADER" && c === 9 && v === "$INSUNITS") {
      const nx = pairs[i + 1];
      if (nx && nx[0] === 70) insunits = parseInt(nx[1], 10);
    }
    if (cur) cur.g.push([c, v]);
  }
  finish();

  const skipped: Record<string, number> = {};
  const paths: Path[] = [];
  for (const e of top) paths.push(...entityPaths(e, blocks, 0, skipped));

  const warnings: string[] = [];
  const unitScale = insunits !== null && UNIT_MM[insunits] ? UNIT_MM[insunits] : 1;
  if (insunits !== null && !UNIT_MM[insunits]) warnings.push(`Bilinmeyen birim kodu ($INSUNITS=${insunits}); mm kabul edildi.`);
  if (unitScale !== 1) {
    for (const p of paths) p.pts = p.pts.map(([x, y]) => [x * unitScale, y * unitScale]);
    warnings.push(`Çizim birimi ${unitScale === 25.4 ? "inç" : unitScale + " mm"}; mm'ye çevrildi.`);
  }
  const valid = paths.filter((p) => p.pts.length >= 2);
  if (!valid.length) warnings.push("Kesilecek geometri bulunamadı.");
  return { paths: valid, insunits, unitScale, skipped, warnings };
}
