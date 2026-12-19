// Saf hesap fonksiyonları (React/Supabase bağımsız; testlerde doğrudan kullanılır)

export type Currency = "TRY" | "USD" | "EUR";
export type FxRates = { USD: number; EUR: number; date?: string; source?: string };

export type Material = {
  id: string;
  name: string;
  aliases: string[];
  density: number; // g/cm³
  price_per_kg: number;
  currency: Currency;
  price_updated_at?: string | null;
  notes?: string | null;
  laser_group?: string | null;
};

export type Method = {
  method: string;
  unit_price: number | null;
  currency: Currency;
  lead_time: string;
  supplier: string;
};

export type ShapeKey = "none" | "block" | "plate" | "sheet" | "round" | "tube" | "box" | "profile" | "hex" | "angle" | "tee" | "channel" | "piece";

export type Part = {
  id: string;
  project_id: string;
  position: number;
  name: string;
  qty: number | null;
  series_qty: number | null;
  material_id: string | null;
  material_text: string | null;
  unit: string;
  in_stock: string | null;
  production_data: string | null;
  raw_size: string | null;
  shape: ShapeKey;
  dims: Record<string, number | null>;
  material_cost: number;
  material_cost_auto: boolean;
  methods: Method[];
  notes: string | null;
};

export const METHOD_OPTIONS = [
  "Satın Alma",
  "Lazer",
  "Büküm",
  "Torna",
  "Freze",
  "Kaynak",
  "Boya",
  "Kaplama",
  "Döküm Kalıp",
  "Montaj",
];

export const SHAPES: Record<ShapeKey, { label: string; fields: { key: string; label: string }[] }> = {
  none: { label: "Yok", fields: [] },
  block: {
    label: "Blok / Lama",
    fields: [
      { key: "a", label: "En (mm)" },
      { key: "b", label: "Boy (mm)" },
      { key: "c", label: "Yükseklik (mm)" },
    ],
  },
  plate: {
    label: "Sac / Plaka",
    fields: [
      { key: "t", label: "Kalınlık (mm)" },
      { key: "w", label: "En (mm)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  sheet: {
    label: "Sac (DXF net alan)",
    fields: [
      { key: "t", label: "Kalınlık (mm)" },
      { key: "area", label: "Net alan (mm²)" },
    ],
  },
  round: {
    label: "Dolu mil",
    fields: [
      { key: "d", label: "Çap (mm)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  tube: {
    label: "Boru",
    fields: [
      { key: "od", label: "Dış çap (mm)" },
      { key: "wall", label: "Et kalınlığı (mm)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  box: {
    label: "Kutu profil",
    fields: [
      { key: "w", label: "En (mm)" },
      { key: "h", label: "Yükseklik (mm)" },
      { key: "wall", label: "Et kalınlığı (mm)" },
      { key: "r", label: "Dış köşe radyusu (mm)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  profile: {
    label: "Hazır profil (kg/m)",
    fields: [
      { key: "kgm", label: "Metre ağırlığı (kg/m)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  hex: {
    label: "Altıköşe çubuk",
    fields: [
      { key: "s", label: "Anahtar ağzı (mm)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  angle: {
    label: "Köşebent",
    fields: [
      { key: "a", label: "A kenarı (mm)" },
      { key: "b", label: "B kenarı (mm)" },
      { key: "t", label: "Et kalınlığı (mm)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  tee: {
    label: "T profil",
    fields: [
      { key: "a", label: "Genişlik A (mm)" },
      { key: "b", label: "Yükseklik B (mm)" },
      { key: "t", label: "Et kalınlığı (mm)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  channel: {
    label: "U profil (büküm)",
    fields: [
      { key: "a", label: "Taban A (mm)" },
      { key: "b", label: "Kenar B (mm)" },
      { key: "t", label: "Et kalınlığı (mm)" },
      { key: "r", label: "İç büküm radyusu (mm)" },
      { key: "l", label: "Boy (mm)" },
    ],
  },
  piece: { label: "Hazır parça (kg/adet)", fields: [{ key: "kg", label: "Adet ağırlığı (kg)" }] },
};

/** Boyu olan şekillerde boy ölçüsünün anahtarı (metre fiyatı bununla çarpılır) */
export const LENGTH_KEY: Partial<Record<ShapeKey, string>> = {
  block: "b", plate: "l", round: "l", tube: "l", box: "l", profile: "l", hex: "l",
  angle: "l", tee: "l", channel: "l",
};

/**
 * Malzemenin birim fiyatı parçanın dims alanında durur (ayrı sütun/şema değişikliği gerekmez):
 *   dims.unit_price = fiyat (₺), dims.price_unit = 1 adet | 2 metre | 3 kg
 * Yoksa malzemenin kg fiyatı kullanılır.
 */
export const PRICE_UNITS = [
  { code: 1, label: "Adet" },
  { code: 2, label: "Metre" },
  { code: 3, label: "Kg" },
] as const;

/** Birim fiyattan 1 parçanın malzeme tutarı. Gerekli boy ya da kg yoksa null. */
export function priceByUnit(
  price: number,
  unit: number,
  shape: ShapeKey,
  dims: Record<string, number | null | undefined>,
  weightKg: number | null,
): number | null {
  if (unit === 1) return price;
  if (unit === 2) {
    const key = LENGTH_KEY[shape];
    const l = key ? dims[key] : null;
    return l && l > 0 ? (price * l) / 1000 : null;
  }
  return weightKg === null ? null : price * weightKg;
}

/** "1.234,5" / "1234.5" / "12" → sayı; boş veya geçersiz → null */
export function parseNum(input: unknown): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  let s = String(input).trim().replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) {
    // Türkçe biçim: nokta binlik ayırıcı, virgül ondalık
    s = s.replace(/\./g, "").replace(",", ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "50X180X355" / "52x60x175" / "20 x 50 x 55" → [50, 180, 355] */
export function parseRawSize(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  const parts = String(raw)
    .split(/\s*[xX×*]\s*/)
    .map((p) => parseNum(p));
  if (parts.length < 2 || parts.some((p) => p === null || p <= 0)) return null;
  return parts as number[];
}

/** Ham ölçü yazısından şekil + ölçü önerir (3 ölçü → blok, Ø ile başlayan → mil) */
export function shapeFromRawSize(raw: string | null | undefined): { shape: ShapeKey; dims: Record<string, number> } | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const round = s.match(/^(?:Ø|ø|Q|çap)\s*([\d.,]+)\s*[xX×*]\s*([\d.,]+)$/i);
  if (round) {
    const d = parseNum(round[1]);
    const l = parseNum(round[2]);
    if (d && l) return { shape: "round", dims: { d, l } };
  }
  const nums = parseRawSize(s);
  if (nums && nums.length === 3) return { shape: "block", dims: { a: nums[0], b: nums[1], c: nums[2] } };
  return null;
}

/** Hacim (mm³). Ölçü eksikse null. */
export function volumeMm3(shape: ShapeKey, dims: Record<string, number | null | undefined>): number | null {
  const g = (k: string) => {
    const v = dims[k];
    return typeof v === "number" && v > 0 ? v : null;
  };
  switch (shape) {
    case "block": {
      const [a, b, c] = [g("a"), g("b"), g("c")];
      return a && b && c ? a * b * c : null;
    }
    case "plate": {
      const [t, w, l] = [g("t"), g("w"), g("l")];
      return t && w && l ? t * w * l : null;
    }
    case "sheet": {
      const [t, area] = [g("t"), g("area")];
      return t && area ? t * area : null;
    }
    case "round": {
      const [d, l] = [g("d"), g("l")];
      return d && l ? (Math.PI * d * d * l) / 4 : null;
    }
    case "tube": {
      const [od, wall, l] = [g("od"), g("wall"), g("l")];
      if (!od || !wall || !l || wall * 2 > od) return null;
      const id = od - 2 * wall;
      return (Math.PI * (od * od - id * id) * l) / 4;
    }
    case "box": {
      const [w, h, wall, l] = [g("w"), g("h"), g("wall"), g("l")];
      if (!w || !h || !wall || !l || wall * 2 > Math.min(w, h)) return null;
      // Köşe radyusu girilmişse köşelerde eksilen alan düşülür (dış r, iç r − et)
      const r = g("r") ?? 0;
      if (r * 2 > Math.min(w, h)) return null;
      const ri = Math.max(0, r - wall);
      return (w * h - (w - 2 * wall) * (h - 2 * wall) - (4 - Math.PI) * (r * r - ri * ri)) * l;
    }
    case "hex": {
      const [s, l] = [g("s"), g("l")];
      return s && l ? (Math.sqrt(3) / 2) * s * s * l : null;
    }
    case "angle":
    case "tee": {
      const [a, b, t, l] = [g("a"), g("b"), g("t"), g("l")];
      return a && b && t && l && t < Math.min(a, b) ? (a + b - t) * t * l : null;
    }
    case "channel": {
      const [a, b, t, l] = [g("a"), g("b"), g("t"), g("l")];
      const r = g("r") ?? 0;
      if (!a || !b || !t || !l || 2 * (r + t) > a || r + t > b) return null;
      // İki büküm köşesinde dış (r + t) ve iç (r) yay farkı düşülür
      return (t * (a + 2 * b - 2 * t) - 2 * (1 - Math.PI / 4) * ((r + t) ** 2 - r * r)) * l;
    }
    default:
      return null;
  }
}

/** Tek parçanın ağırlığı (kg). */
export function pieceWeightKg(shape: ShapeKey, dims: Record<string, number | null | undefined>, density: number | null | undefined): number | null {
  if (shape === "profile") {
    const kgm = dims.kgm;
    const l = dims.l;
    return typeof kgm === "number" && kgm > 0 && typeof l === "number" && l > 0 ? (kgm * l) / 1000 : null;
  }
  if (shape === "piece") return typeof dims.kg === "number" && dims.kg > 0 ? dims.kg : null;
  const v = volumeMm3(shape, dims);
  if (v === null || !density || density <= 0) return null;
  // mm³ → cm³ (/1000), g → kg (/1000)
  return (v * density) / 1_000_000;
}

export function toTRY(amount: number | null | undefined, currency: Currency, fx: FxRates | null): number | null {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return null;
  if (currency === "TRY") return amount;
  if (!fx) return null;
  const rate = fx[currency];
  return rate ? amount * rate : null;
}

/** Parçanın malzeme birim fiyatı ve birimi; elle girilen tutar "adet" fiyatı sayılır */
export function materialPrice(p: Part): { price: number | null; unit: number } {
  if (!p.material_cost_auto) return { price: p.material_cost || null, unit: 1 };
  return { price: p.dims?.unit_price || null, unit: p.dims?.price_unit ?? 3 };
}

/** Malzeme birim fiyatını değiştiren alanlar; ölçülere dokunmaz. Boş fiyat = Malzemeler'deki kg fiyatı. */
export const setMaterialPrice = (p: Part, price: number | null, unit: number): Partial<Part> => ({
  material_cost_auto: true,
  material_cost: 0,
  dims: { ...(p.dims ?? {}), unit_price: price, price_unit: unit },
});

export type PartCalc = {
  weightKg: number | null; // 1 adet
  totalWeightKg: number | null; // × miktar
  seriesWeightKg: number | null; // × seri adedi
  materialUnit: number; // TL, 1 adet
  methodsUnit: number; // TL, 1 adet (tüm yöntemler)
  methodUnits: { method: string; unitTRY: number | null }[];
  unitCost: number; // TL, KDV hariç
  total: number; // × miktar, KDV hariç
  totalVat: number;
  seriesTotal: number;
  seriesTotalVat: number;
  missingFx: boolean;
};

export function calcPart(part: Part, material: Material | undefined, fx: FxRates | null, vatRate: number): PartCalc {
  let missingFx = false;
  const weightKg = pieceWeightKg(part.shape, part.dims ?? {}, material?.density);

  let materialUnit = 0;
  const unitPrice = part.dims?.unit_price;
  if (part.material_cost_auto && unitPrice && unitPrice > 0) {
    materialUnit = priceByUnit(unitPrice, part.dims.price_unit ?? 3, part.shape, part.dims, weightKg) ?? 0;
  } else if (part.material_cost_auto) {
    if (weightKg !== null && material && material.price_per_kg > 0) {
      const kgTRY = toTRY(material.price_per_kg, material.currency, fx);
      if (kgTRY === null) missingFx = true;
      else materialUnit = weightKg * kgTRY;
    }
  } else {
    materialUnit = part.material_cost || 0;
  }

  const methodUnits = (part.methods ?? []).map((m) => {
    const unitTRY = toTRY(m.unit_price, m.currency ?? "TRY", fx);
    if (m.unit_price && unitTRY === null) missingFx = true;
    return { method: m.method, unitTRY };
  });
  const methodsUnit = methodUnits.reduce((s, m) => s + (m.unitTRY ?? 0), 0);

  const unitCost = materialUnit + methodsUnit;
  const qty = part.qty ?? 0;
  const sqty = part.series_qty ?? 0;
  const k = 1 + vatRate / 100;
  return {
    weightKg,
    totalWeightKg: weightKg === null ? null : weightKg * qty,
    seriesWeightKg: weightKg === null ? null : weightKg * sqty,
    materialUnit,
    methodsUnit,
    methodUnits,
    unitCost,
    total: unitCost * qty,
    totalVat: unitCost * qty * k,
    seriesTotal: unitCost * sqty,
    seriesTotalVat: unitCost * sqty * k,
    missingFx,
  };
}

const trLower = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();

/** Excel'deki serbest malzeme yazısını tanımlı malzemeyle eşleştirir (ad veya takma ad). */
export function matchMaterial(text: string | number | null | undefined, materials: Material[]): Material | undefined {
  if (text === null || text === undefined || text === "") return undefined;
  const t = trLower(String(text));
  return materials.find((m) => trLower(m.name) === t || (m.aliases ?? []).some((a) => trLower(a) === t));
}

export const fmtTL = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "–"
    : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺";

export const fmtNum = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "–"
    : n.toLocaleString("tr-TR", { maximumFractionDigits: digits });
