// Lazer kesim süresi ve fiyat hesabı
import type { Metrics } from "./geometry.ts";

export type LaserParam = { id?: string; grp: string; thickness: number; speed: number; pierce_s: number; gas: string | null };

export type LaserSettings = {
  hourly_rate: number; // ₺/saat makine ücreti
  corner_factor: number; // köşe/ivme payı (kesim süresi çarpanı)
  rapid_speed: number; // mm/dk boşta hareket
  plate_load_min: number; // plaka başına yükleme/boşaltma (dk)
  gap: number; // parça arası (mm)
  margin: number; // plaka kenar payı (mm)
  fire_pct: number; // malzeme fire payı %
  setup_fee: number; // iş başı hazırlık ücreti ₺
  material_mode: "net" | "plate"; // malzemeyi parça ağırlığı + fire mi, kullanılan tam plaka mı
  min_piece_price: number; // adet başı en düşük fiyat ₺
};

export const DEFAULT_LASER_SETTINGS: LaserSettings = {
  hourly_rate: 3000,
  corner_factor: 1.15,
  rapid_speed: 30000,
  plate_load_min: 3,
  gap: 5,
  margin: 10,
  fire_pct: 20,
  setup_fee: 0,
  material_mode: "net",
  min_piece_price: 0,
};

export const PLATE_SIZES: [number, number][] = [
  [2000, 1000],
  [2500, 1250],
  [3000, 1500],
];

export const LASER_GROUPS = ["Çelik", "Paslanmaz", "Alüminyum"];

/** Malzeme adından lazer grubunu tahmin eder (malzemede grup tanımlı değilse) */
export function guessGroup(name: string | null | undefined): string | null {
  const n = (name ?? "").toLocaleLowerCase("tr-TR");
  if (!n) return null;
  if (/paslanmaz|stainless|inox|304|316/.test(n)) return "Paslanmaz";
  if (/al[uü]m|^al\s?\d|aluminum|aluminium|60\d\d|70\d\d|50\d\d/.test(n)) return "Alüminyum";
  if (/st\s?3[57]|st\s?52|s235|s355|dkp|hrp|siyah|çelik|celik|steel|4140|galvaniz/.test(n)) return "Çelik";
  return null;
}

/** Kalınlığa göre parametre; tabloda yoksa komşu iki değer arasında doğrusal ara değer */
export function lookupParam(params: LaserParam[], grp: string, t: number) {
  const rows = params.filter((p) => p.grp === grp && p.thickness > 0).sort((a, b) => a.thickness - b.thickness);
  if (!rows.length || !(t > 0)) return null;
  const exact = rows.find((r) => Math.abs(r.thickness - t) < 1e-9);
  if (exact) return { ...exact, note: null as string | null };
  if (t < rows[0].thickness) return { ...rows[0], thickness: t, note: `${grp} tablosunda ${t} mm yok, ${rows[0].thickness} mm değerleri kullanıldı.` };
  const last = rows[rows.length - 1];
  if (t > last.thickness)
    return { ...last, thickness: t, note: `${grp} tablosu en fazla ${last.thickness} mm; ${t} mm için değerler tahmini değil, tabloya ekleyin.` };
  const hi = rows.findIndex((r) => r.thickness > t);
  const a = rows[hi - 1];
  const b = rows[hi];
  const k = (t - a.thickness) / (b.thickness - a.thickness);
  return {
    grp,
    thickness: t,
    speed: a.speed + (b.speed - a.speed) * k,
    pierce_s: a.pierce_s + (b.pierce_s - a.pierce_s) * k,
    gas: a.gas,
    note: `${t} mm, ${a.thickness} ve ${b.thickness} mm arasından hesaplandı.`,
  };
}

export type PieceTime = { cutMin: number; pierceMin: number; rapidMin: number; totalMin: number };

/** Tek parça kesim süresi (dk) */
export function pieceTime(m: Metrics, p: { speed: number; pierce_s: number }, s: LaserSettings): PieceTime {
  const cutMin = p.speed > 0 ? (m.cutLength / p.speed) * s.corner_factor : 0;
  const pierceMin = (m.pierces * p.pierce_s) / 60;
  // Boşta hareket tahmini: konturlar arası ortalama mesafe ≈ parça köşegeninin yarısı
  const hop = 0.5 * Math.hypot(m.bbox.w, m.bbox.h);
  const rapidMin = s.rapid_speed > 0 ? (m.pierces * hop) / s.rapid_speed : 0;
  return { cutMin, pierceMin, rapidMin, totalMin: cutMin + pierceMin + rapidMin };
}

export type QuoteInput = {
  items: { metrics: Metrics; qty: number }[];
  plateCount: number;
  plate: { w: number; h: number };
  thickness: number;
  density: number; // g/cm³
  kgPriceTRY: number | null;
  param: { speed: number; pierce_s: number } | null;
  settings: LaserSettings;
};

export type QuoteItem = {
  time: PieceTime;
  netKg: number;
  machinePiece: number; // ₺ / adet (kesim + hazırlık payı)
  materialPiece: number; // ₺ / adet
  piecePrice: number; // ₺ / adet toplam
  total: number; // × adet
};

export type Quote = {
  items: QuoteItem[];
  cutMin: number; // tüm kesim süresi (adetlerle)
  loadMin: number;
  totalMin: number;
  machineCost: number;
  materialCost: number;
  setupFee: number;
  total: number;
  plateKg: number;
  netKg: number;
  utilization: number; // net alan / plaka alanı
};

export function quote(q: QuoteInput): Quote {
  const s = q.settings;
  const kgOf = (areaMm2: number) => (areaMm2 * q.thickness * q.density) / 1_000_000;
  const plateKg = kgOf(q.plate.w * q.plate.h);
  const kgPrice = q.kgPriceTRY ?? 0;

  const times = q.items.map((it) => (q.param ? pieceTime(it.metrics, q.param, s) : { cutMin: 0, pierceMin: 0, rapidMin: 0, totalMin: 0 }));
  const cutMin = times.reduce((a, t, i) => a + t.totalMin * q.items[i].qty, 0);
  const loadMin = q.plateCount * s.plate_load_min;
  const totalMin = cutMin + loadMin;
  const rateMin = s.hourly_rate / 60;
  const netKgEach = q.items.map((it) => kgOf(Math.max(0, it.metrics.netArea)));
  const netKg = netKgEach.reduce((a, k, i) => a + k * q.items[i].qty, 0);
  const netAreaTotal = q.items.reduce((a, it) => a + Math.max(0, it.metrics.netArea) * it.qty, 0);

  const materialCost =
    s.material_mode === "plate" ? q.plateCount * plateKg * kgPrice : netKg * (1 + s.fire_pct / 100) * kgPrice;

  // Yükleme süresi ve hazırlık ücreti parçalara kesim süresi oranında dağıtılır
  const overhead = loadMin * rateMin + s.setup_fee;
  const items: QuoteItem[] = q.items.map((it, i) => {
    const t = times[i];
    const share = cutMin > 0 ? t.totalMin / cutMin : 0;
    const machinePiece = t.totalMin * rateMin + overhead * share;
    const materialPiece =
      s.material_mode === "plate"
        ? netAreaTotal > 0
          ? (materialCost * Math.max(0, it.metrics.netArea)) / netAreaTotal
          : 0
        : netKgEach[i] * (1 + s.fire_pct / 100) * kgPrice;
    const raw = machinePiece + materialPiece;
    const piecePrice = it.qty > 0 ? Math.max(raw, s.min_piece_price) : 0;
    return { time: t, netKg: netKgEach[i], machinePiece, materialPiece, piecePrice, total: piecePrice * it.qty };
  });

  const machineCost = cutMin * rateMin + loadMin * rateMin;
  const total = items.reduce((a, it) => a + it.total, 0);
  return {
    items,
    cutMin,
    loadMin,
    totalMin,
    machineCost,
    materialCost,
    setupFee: s.setup_fee,
    total,
    plateKg,
    netKg,
    utilization: q.plateCount > 0 ? netAreaTotal / (q.plateCount * q.plate.w * q.plate.h) : 0,
  };
}

export const fmtMin = (min: number) => {
  if (!Number.isFinite(min)) return "–";
  const totalSec = Math.round(min * 60);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h ? `${h} sa ${m} dk` : m ? `${m} dk ${s} sn` : `${s} sn`;
};
