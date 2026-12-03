import type { Contour } from "./geometry.ts";
import type { LaserSettings } from "./laser.ts";

export type LaserItem = {
  id: string;
  name: string;
  qty: number;
  excluded_layers: string[];
  part_id: string | null;
  notes?: string[]; // içe aktarma uyarıları
};

export type LaserJob = {
  id: string;
  name: string;
  material_id: string | null;
  thickness: number | null;
  plate_w: number;
  plate_h: number;
  settings: Partial<LaserSettings>;
  items: LaserItem[];
  geometry: Record<string, Contour[]>;
  project_id: string | null;
  totals: { total: number; plates: number; minutes: number; pieces: number } | null;
  created_at: string;
  updated_at: string;
};

/** "PARCA-1.dxf" ↔ "PARCA 1" gibi adları karşılaştırmak için sadeleştirir */
export const normName = (s: string) =>
  s
    .replace(/\.dxf$/i, "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[\s_\-.]+/g, " ")
    .trim()
    // sondaki adet bilgisini at: "parca 10adet", "parca x4", "parca 4 pcs"
    .replace(/\s+(?:\d+\s*(?:ad|adet|pcs)|x\s*\d+|\d+\s*x)$/, "")
    .trim();
