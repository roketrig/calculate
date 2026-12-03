"use client";

import type { LaserSettings } from "@/lib/laser";
import NumInput from "./NumInput";

const FIELDS: { key: keyof LaserSettings; label: string; hint?: string }[] = [
  { key: "hourly_rate", label: "Makine saat ücreti (₺/saat)", hint: "Gaz, elektrik, işçilik ve kâr dahil" },
  { key: "setup_fee", label: "Hazırlık ücreti (₺/iş)" },
  { key: "min_piece_price", label: "En düşük adet fiyatı (₺)" },
  { key: "corner_factor", label: "Köşe/ivme payı (×)", hint: "Kısa kenarlı, çok köşeli parçalarda 1,2–1,4" },
  { key: "rapid_speed", label: "Boşta hareket hızı (mm/dk)" },
  { key: "plate_load_min", label: "Plaka yükleme/boşaltma (dk)" },
  { key: "gap", label: "Parça arası boşluk (mm)" },
  { key: "margin", label: "Plaka kenar payı (mm)" },
  { key: "fire_pct", label: "Malzeme fire payı (%)", hint: "“Parça ağırlığı + fire” modunda" },
];

export default function LaserSettingsForm({
  value,
  onChange,
}: {
  value: LaserSettings;
  onChange: (patch: Partial<LaserSettings>) => void;
}) {
  return (
    <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
      {FIELDS.map((f) => (
        <div key={f.key} title={f.hint}>
          <label className="lbl">{f.label}</label>
          <NumInput className="inp-box" value={value[f.key] as number} onChange={(v) => onChange({ [f.key]: v ?? 0 })} />
        </div>
      ))}
      <div>
        <label className="lbl">Malzeme ücreti</label>
        <select
          className="inp inp-box"
          value={value.material_mode}
          onChange={(e) => onChange({ material_mode: e.target.value as LaserSettings["material_mode"] })}
        >
          <option value="net">Parça ağırlığı + fire</option>
          <option value="plate">Kullanılan tam plakalar</option>
        </select>
      </div>
    </div>
  );
}
