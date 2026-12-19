// Ağırlık hesaplayıcı: şekil tanımları ve satır hesabı (React/Supabase bağımsız)
import { calcPart, LENGTH_KEY, pieceWeightKg, type FxRates, type Material, type Part, type ShapeKey } from "./calc.ts";
import { CATALOG, CATALOG_BY_ID, type CatalogItem } from "./catalog.ts";

export type CalcKey = "sac" | "kutu" | "kare" | "lama" | "boru" | "mil" | "altikose" | "kosebent" | "t" | "u" | "standart";
type Field = { key: string; label: string; optional?: boolean };
type CalcShape = { key: CalcKey; label: string; shape: ShapeKey; fields: Field[] };

const L: Field = { key: "l", label: "Boy" };
const T: Field = { key: "t", label: "Et kalınlığı (t)" };

export const CALC_SHAPES: CalcShape[] = [
  { key: "sac", label: "Sac levha", shape: "plate", fields: [{ key: "w", label: "En (A)" }, { key: "l", label: "Boy (B)" }, { key: "t", label: "Kalınlık (t)" }] },
  { key: "kutu", label: "Kutu profil", shape: "box", fields: [{ key: "w", label: "A ölçüsü" }, { key: "h", label: "B ölçüsü" }, { key: "wall", label: "Et kalınlığı (t)" }, { key: "r", label: "Dış radyus (r)", optional: true }, L] },
  { key: "kare", label: "Kare demir", shape: "block", fields: [{ key: "a", label: "Kenar (A)" }, { key: "b", label: "Boy" }] },
  { key: "lama", label: "Lama", shape: "block", fields: [{ key: "a", label: "Genişlik (A)" }, { key: "c", label: "Kalınlık (t)" }, { key: "b", label: "Boy" }] },
  { key: "boru", label: "Boru", shape: "tube", fields: [{ key: "od", label: "Dış çap (D)" }, { key: "wall", label: "Et kalınlığı (t)" }, L] },
  { key: "mil", label: "Mil", shape: "round", fields: [{ key: "d", label: "Çap (D)" }, L] },
  { key: "altikose", label: "Altıköşe", shape: "hex", fields: [{ key: "s", label: "Anahtar ağzı (S)" }, L] },
  { key: "kosebent", label: "Köşebent", shape: "angle", fields: [{ key: "a", label: "A kenarı" }, { key: "b", label: "B kenarı" }, T, L] },
  { key: "t", label: "T profil", shape: "tee", fields: [{ key: "a", label: "Genişlik (A)" }, { key: "b", label: "Yükseklik (B)" }, T, L] },
  { key: "u", label: "U profil", shape: "channel", fields: [{ key: "a", label: "Taban (A)" }, { key: "b", label: "Kenar (B)" }, T, { key: "r", label: "İç radyus (r)", optional: true }, L] },
  { key: "standart", label: "NPU, NPI, HEA…", shape: "profile", fields: [L] },
];
export const CALC_BY_KEY = new Map(CALC_SHAPES.map((s) => [s.key, s]));

/** Standart hadde profilleri, seriye göre */
export const STANDARD = CATALOG.reduce((m, i) => {
  if (i.group === "hadde" && i.type !== "Köşebent") m.set(i.type, [...(m.get(i.type) ?? []), i]);
  return m;
}, new Map<string, CatalogItem[]>());

/** Malzemeler sayfasında olmayanlar için yaygın yoğunluklar (g/cm³) */
export const EXTRA_DENSITIES: [string, number][] = [
  ["Bakır", 8.96], ["Pirinç", 8.5], ["Bronz", 8.8], ["Dökme demir", 7.2], ["Titanyum", 4.51], ["Çinko", 7.14],
  ["Kurşun", 11.34], ["Delrin (POM)", 1.41], ["Teflon (PTFE)", 2.2], ["Polietilen", 0.95], ["Pleksi (PMMA)", 1.19],
];

export type WeightLine = {
  key: string;
  calc: CalcKey;
  dims: Record<string, number | null>; // mm
  standard: string | null; // standart profil ürün kimliği
  material: string;
  density: number | null;
  qty: number | null;
  price: number | null; // boşsa malzemenin kg fiyatı
  unit: number; // 1 adet, 2 metre, 3 kg
};

/** Yalnız seçili şeklin alanlarını alır (şekil değişince eski ölçüler karışmasın) */
function shapeDims(line: WeightLine): Record<string, number | null> {
  const def = CALC_BY_KEY.get(line.calc)!;
  const d: Record<string, number | null> = {};
  for (const f of def.fields) {
    const v = line.dims[f.key] ?? null;
    if (v !== null || !f.optional) d[f.key] = v;
  }
  if (line.calc === "kare") d.c = d.a;
  if (line.calc === "standart") {
    const kgm = line.standard ? CATALOG_BY_ID.get(line.standard)?.dims.kgm : undefined;
    d.kgm = kgm && line.density ? (kgm * line.density) / 7.85 : null; // tablo değerleri çelik içindir
  }
  return d;
}

export const lineWeight = (line: WeightLine) =>
  pieceWeightKg(CALC_BY_KEY.get(line.calc)!.shape, shapeDims(line), line.density);

/** Eksik ya da uyumsuz ölçü açıklaması; sorun yoksa null */
export function lineProblem(line: WeightLine): string | null {
  const def = CALC_BY_KEY.get(line.calc)!;
  const missing = def.fields.filter((f) => !f.optional && !((line.dims[f.key] ?? 0) > 0)).map((f) => f.label);
  if (line.calc === "standart" && !line.standard) missing.unshift("Profil");
  if (!line.density || line.density <= 0) missing.push("Yoğunluk");
  if (!line.qty || line.qty <= 0) missing.push("Adet");
  if (missing.length) return `Eksik: ${missing.join(", ")}`;
  if (lineWeight(line) === null) return "Bu ölçülerle kesit oluşmuyor: et kalınlığı veya radyus çok büyük.";
  return null;
}

export function lineSize(line: WeightLine): string {
  const d = line.dims;
  const n = (k: string) => (d[k] == null ? "?" : String(Number(d[k]!.toFixed(2))).replace(".", ","));
  const r = d.r ? ` r${n("r")}` : "";
  switch (line.calc) {
    case "sac": return `${n("w")}x${n("l")}x${n("t")}`;
    case "kutu": return `${n("w")}x${n("h")}x${n("wall")}${r} L=${n("l")}`;
    case "kare": return `${n("a")}x${n("a")} L=${n("b")}`;
    case "lama": return `${n("a")}x${n("c")} L=${n("b")}`;
    case "boru": return `Ø${n("od")}x${n("wall")} L=${n("l")}`;
    case "mil": return `Ø${n("d")} L=${n("l")}`;
    case "altikose": return `AA${n("s")} L=${n("l")}`;
    case "standart": return `L=${n("l")}`;
    default: return `${n("a")}x${n("b")}x${n("t")}${line.calc === "u" ? r : ""} L=${n("l")}`;
  }
}

export const lineName = (line: WeightLine) =>
  `${line.calc === "standart" ? (CATALOG_BY_ID.get(line.standard ?? "")?.name ?? "Profil") : CALC_BY_KEY.get(line.calc)!.label} ${lineSize(line)}`;

/** Satırın proje parçası olarak yazılacak alanları */
export function weightToPart(line: WeightLine, materials: Material[]) {
  const def = CALC_BY_KEY.get(line.calc)!;
  const mat = materials.find((m) => m.name === line.material);
  let shape: ShapeKey = def.shape;
  let dims = shapeDims(line);
  if (shape !== "profile" && (!mat || mat.density !== line.density)) {
    // Proje kg'ı malzemenin kayıtlı yoğunluğundan hesaplar; o yoksa ya da farklıysa burada bulunan kg yazılır
    const kg = lineWeight(line);
    const lk = LENGTH_KEY[shape];
    const l = lk ? dims[lk] : null;
    if (kg !== null && l) {
      shape = "profile";
      dims = { kgm: (kg * 1000) / l, l };
    } else {
      shape = "piece";
      dims = { kg };
    }
  }
  if (line.price && line.price > 0) dims = { ...dims, unit_price: line.price, price_unit: line.unit };
  return {
    name: lineName(line), qty: line.qty, shape, dims, raw_size: lineSize(line), material_id: mat?.id ?? null,
    material_text: line.material, material_cost: 0, material_cost_auto: true,
  };
}

export function calcWeightLine(line: WeightLine, materials: Material[], fx: FxRates | null) {
  const part: Part = {
    id: line.key, project_id: "", position: 0, series_qty: null, unit: "Adet", in_stock: null, production_data: null,
    methods: [], notes: null, ...weightToPart(line, materials),
  };
  return calcPart(part, materials.find((m) => m.name === line.material), fx, 0);
}
