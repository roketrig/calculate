// Sepet satırı → proje parçası dönüşümü (React/Supabase bağımsız)
import { calcPart, fmtNum, LENGTH_KEY, type FxRates, type Material, type Part } from "./calc.ts";
import { barsNeeded, CATALOG_BY_ID, defaultUnit, itemMaterial, type CatalogItem, type PriceMap } from "./catalog.ts";

export type BasketLine = {
  key: string;
  itemId: string;
  length: number | null; // mm; boyu olmayan üründe null
  width: number | null; // yalnız sac
  qty: number | null;
  series: number | null;
  price: number | null; // boşsa malzemenin kg fiyatı
  unit: number; // 1 adet, 2 metre, 3 kg
};

export function newLine(item: CatalogItem, prices: PriceMap, key: string): BasketLine {
  const p = prices[item.id];
  return {
    key,
    itemId: item.id,
    length: item.shape === "plate" ? item.dims.l : LENGTH_KEY[item.shape] ? 1000 : null,
    width: item.shape === "plate" ? item.dims.w : null,
    qty: 1,
    series: null,
    price: p?.[0] ?? null,
    unit: p?.[1] ?? defaultUnit(item),
  };
}

/** Sacda ve hazır parçada (cıvata) metre fiyatı olmaz */
export const unitsFor = (item: CatalogItem) => (item.shape === "plate" || item.shape === "piece" ? [1, 3] : [1, 2, 3]);

/** Satırın proje parçasına yazılacak alanları */
export function lineToPart(line: BasketLine, materials: Material[], source = "") {
  const item = CATALOG_BY_ID.get(line.itemId)!;
  const mat = itemMaterial(item, materials);
  const dims: Record<string, number | null> = { ...item.dims };
  const lk = LENGTH_KEY[item.shape];
  if (lk) dims[lk] = line.length;
  if (item.shape === "plate") dims.w = line.width;
  if (line.price && line.price > 0) {
    dims.unit_price = line.price;
    dims.price_unit = line.unit;
  }
  const size =
    item.shape === "plate"
      ? `${fmtNum(item.thickness)} mm ${line.width ?? "?"}x${line.length ?? "?"}`
      : `${item.name}${lk ? ` L=${line.length ?? "?"}` : ""}`;
  return {
    shape: item.shape,
    dims,
    raw_size: size,
    material_id: mat?.id ?? null,
    material_text: mat?.name ?? item.material,
    material_cost: 0,
    material_cost_auto: true,
    notes: [item.name, source].filter(Boolean).join(" · "),
  };
}

export function calcLine(line: BasketLine, materials: Material[], fx: FxRates | null) {
  const item = CATALOG_BY_ID.get(line.itemId)!;
  const mat = itemMaterial(item, materials);
  const part: Part = {
    id: line.key, project_id: "", position: 0, name: item.name, qty: line.qty, series_qty: line.series,
    unit: "Adet", in_stock: null, production_data: null, methods: [], ...lineToPart(line, materials),
  };
  // Projedekiyle aynı hesap: malzeme Malzemeler'de yoksa orada da kg çıkmaz
  const c = calcPart(part, mat, fx, 0);
  return { ...c, noMaterial: !mat && c.weightKg === null, bars: item.shape === "plate" ? null : barsNeeded(line.length, line.qty ?? 0) };
}
