// Dikdörtgen (sınır kutusu) yerleşimi: MaxRects, en kısa kenar uyumu, 90° döndürme.
// Parçalar gerçek şekle göre iç içe geçirilmez; sonuç güvenli taraftadır (biraz fazla plaka çıkabilir).

export type NestItem = { w: number; h: number; qty: number; rotate?: boolean };
export type Placement = { item: number; x: number; y: number; w: number; h: number; rot: boolean };
export type NestResult = { plates: Placement[][]; unplaced: { item: number; count: number }[] };

type Rect = { x: number; y: number; w: number; h: number };

class Bin {
  free: Rect[];
  constructor(W: number, H: number) {
    this.free = [{ x: 0, y: 0, w: W, h: H }];
  }

  find(w: number, h: number, rotate: boolean) {
    let best: { r: Rect; rot: boolean; s1: number; s2: number } | null = null;
    for (const f of this.free) {
      for (const rot of rotate && w !== h ? [false, true] : [false]) {
        const [rw, rh] = rot ? [h, w] : [w, h];
        if (rw > f.w + 1e-9 || rh > f.h + 1e-9) continue;
        const s1 = Math.min(f.w - rw, f.h - rh);
        const s2 = Math.max(f.w - rw, f.h - rh);
        // önce alttan-soldan doldurmayı tercih et, sonra en sıkı uyum
        if (!best || f.y < best.r.y - 1e-9 || (Math.abs(f.y - best.r.y) < 1e-9 && (s1 < best.s1 || (s1 === best.s1 && s2 < best.s2)))) {
          best = { r: { x: f.x, y: f.y, w: rw, h: rh }, rot, s1, s2 };
        }
      }
    }
    return best;
  }

  place(r: Rect) {
    const next: Rect[] = [];
    for (const f of this.free) {
      if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) {
        next.push(f);
        continue;
      }
      if (r.x > f.x) next.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h });
      if (r.x + r.w < f.x + f.w) next.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h });
      if (r.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y });
      if (r.y + r.h < f.y + f.h) next.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h });
    }
    // başka bir boş alanın içinde kalanları at
    this.free = next.filter(
      (a, i) =>
        a.w > 1e-9 &&
        a.h > 1e-9 &&
        !next.some(
          (b, j) =>
            j !== i &&
            a.x >= b.x - 1e-9 &&
            a.y >= b.y - 1e-9 &&
            a.x + a.w <= b.x + b.w + 1e-9 &&
            a.y + a.h <= b.y + b.h + 1e-9 &&
            (j < i || a.w !== b.w || a.h !== b.h || a.x !== b.x || a.y !== b.y),
        ),
    );
  }
}

/**
 * @param W,H   plaka ölçüsü (mm)
 * @param gap   parçalar arası boşluk (mm)
 * @param margin plaka kenar payı (mm)
 */
export function nest(items: NestItem[], W: number, H: number, gap: number, margin: number): NestResult {
  const BW = W - 2 * margin + gap;
  const BH = H - 2 * margin + gap;
  const instances: number[] = [];
  items.forEach((it, i) => {
    for (let k = 0; k < Math.max(0, Math.floor(it.qty)); k++) instances.push(i);
  });
  instances.sort((a, b) => items[b].w * items[b].h - items[a].w * items[a].h || Math.max(items[b].w, items[b].h) - Math.max(items[a].w, items[a].h));

  const bins: Bin[] = [];
  const plates: Placement[][] = [];
  const unplaced = new Map<number, number>();

  for (const i of instances) {
    const it = items[i];
    const w = it.w + gap;
    const h = it.h + gap;
    const rotate = it.rotate !== false;
    let done = false;
    for (let b = 0; b < bins.length && !done; b++) {
      const f = bins[b].find(w, h, rotate);
      if (f) {
        bins[b].place(f.r);
        plates[b].push({ item: i, x: margin + f.r.x, y: margin + f.r.y, w: it.w, h: it.h, rot: f.rot });
        done = true;
      }
    }
    if (done) continue;
    const bin = new Bin(BW, BH);
    const f = bin.find(w, h, rotate);
    if (!f) {
      unplaced.set(i, (unplaced.get(i) ?? 0) + 1);
      continue;
    }
    bin.place(f.r);
    bins.push(bin);
    plates.push([{ item: i, x: margin + f.r.x, y: margin + f.r.y, w: it.w, h: it.h, rot: f.rot }]);
  }
  return { plates, unplaced: [...unplaced].map(([item, count]) => ({ item, count })) };
}
