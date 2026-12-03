// Kontur oluşturma ve parça ölçümleri (kesim boyu, delme sayısı, net alan, sınır kutusu)
import type { Path, Pt } from "./dxf.ts";

export type Contour = { pts: Pt[]; closed: boolean; layer: string };
export type BBox = { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number };
export type Metrics = {
  cutLength: number; // mm
  pierces: number;
  netArea: number; // mm²
  bbox: BBox;
  outerCount: number; // ayrı parça (dış kontur) sayısı
  holeCount: number;
  openCount: number; // kapanmayan kontur sayısı (çizim hatası olabilir)
  layers: Record<string, number>; // katman → kesim boyu
};

const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pathLength(pts: Pt[], closed: boolean) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d(pts[i - 1], pts[i]);
  if (closed && pts.length > 2) L += d(pts[pts.length - 1], pts[0]);
  return L;
}

export function polyArea(pts: Pt[]) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(a / 2);
}

function pointInPoly(p: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function bboxOf(contours: { pts: Pt[] }[]): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of contours)
    for (const [x, y] of c.pts) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, w: 0, h: 0 };
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/** Uç uca değen açık parçaları (aynı katmanda) kapalı konturlara birleştirir. */
export function buildContours(paths: Path[], tol = 0.05): Contour[] {
  const out: Contour[] = [];
  const byLayer = new Map<string, Path[]>();
  for (const p of paths) {
    if (p.closed) {
      out.push({ pts: p.pts, closed: true, layer: p.layer });
      continue;
    }
    if (!byLayer.has(p.layer)) byLayer.set(p.layer, []);
    byLayer.get(p.layer)!.push(p);
  }

  for (const [layer, open] of byLayer) {
    const used = new Array(open.length).fill(false);
    const grid = new Map<string, { i: number; end: 0 | 1 }[]>();
    const key = (x: number, y: number) => `${Math.round(x / tol)},${Math.round(y / tol)}`;
    open.forEach((p, i) => {
      for (const end of [0, 1] as const) {
        const pt = end === 0 ? p.pts[0] : p.pts[p.pts.length - 1];
        const k = key(pt[0], pt[1]);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k)!.push({ i, end });
      }
    });
    const find = (pt: Pt) => {
      const gx = Math.round(pt[0] / tol);
      const gy = Math.round(pt[1] / tol);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          for (const c of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
            if (used[c.i]) continue;
            const p = open[c.i].pts;
            if (d(c.end === 0 ? p[0] : p[p.length - 1], pt) <= tol) return c;
          }
        }
      return null;
    };

    for (let i = 0; i < open.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      const chain: Pt[] = [...open[i].pts];
      for (;;) {
        const m = find(chain[chain.length - 1]);
        if (!m) break;
        used[m.i] = true;
        const p = open[m.i].pts;
        chain.push(...(m.end === 0 ? p : [...p].reverse()).slice(1));
      }
      for (;;) {
        const m = find(chain[0]);
        if (!m) break;
        used[m.i] = true;
        const p = open[m.i].pts;
        chain.unshift(...(m.end === 1 ? p : [...p].reverse()).slice(0, -1));
      }
      const closed = chain.length > 2 && d(chain[0], chain[chain.length - 1]) <= tol;
      if (closed) chain.pop();
      out.push({ pts: chain, closed, layer });
    }
  }
  return out;
}

/** Varsayılan olarak kesilmeyen katmanlar (büküm çizgisi, yazı, ölçü…) */
export const NON_CUT_LAYER = /b[uü]k[uü]m|bend|text|yaz[iı]|dim|[oö]l[cç][uü]|etch|mark|center|merkez|hidden|gizli|defpoints/i;

export function measure(contours: Contour[], excluded: string[] = []): Metrics {
  const ex = new Set(excluded);
  const cs = contours.filter((c) => !ex.has(c.layer) && c.pts.length >= 2);
  const layers: Record<string, number> = {};
  let cutLength = 0;
  for (const c of contours) {
    const L = pathLength(c.pts, c.closed);
    layers[c.layer] = (layers[c.layer] ?? 0) + L;
    if (!ex.has(c.layer)) cutLength += L;
  }

  const closed = cs.filter((c) => c.closed && c.pts.length >= 3).map((c) => ({ c, area: polyArea(c.pts) }));
  let netArea = 0, outerCount = 0, holeCount = 0;
  for (const a of closed) {
    let depth = 0;
    for (const b of closed) if (b !== a && b.area > a.area && pointInPoly(a.c.pts[0], b.c.pts)) depth++;
    if (depth % 2 === 0) {
      netArea += a.area;
      outerCount++;
    } else {
      netArea -= a.area;
      holeCount++;
    }
  }

  return {
    cutLength,
    pierces: cs.length,
    netArea,
    bbox: bboxOf(cs),
    outerCount,
    holeCount,
    openCount: cs.filter((c) => !c.closed).length,
    layers,
  };
}

/** Saklamak için koordinatları 0,01 mm'ye yuvarlar ve ardışık tekrarları atar */
export function compactContours(contours: Contour[]): Contour[] {
  return contours.map((c) => {
    const pts: Pt[] = [];
    for (const [x, y] of c.pts) {
      const p: Pt = [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
      const last = pts[pts.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
    }
    return { ...c, pts };
  });
}
