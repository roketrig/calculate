"use client";

import { fmtNum, materialPrice, PRICE_UNITS, setMaterialPrice, type Part } from "@/lib/calc";
import NumInput from "./NumInput";

/** Malzeme birim fiyatı: rakam + adet/metre/kg. Boşsa Malzemeler'deki kg fiyatı gri görünür. */
export default function MaterialPrice({ part, kgPrice, onChange }: { part: Part; kgPrice: number | null; onChange: (patch: Partial<Part>) => void }) {
  const { price, unit } = materialPrice(part);
  return (
    <div className="flex gap-1">
      <NumInput
        className="inp-box"
        aria-label={`${part.name} malzeme birim fiyatı (TL)`}
        value={price}
        placeholder={part.material_cost_auto && kgPrice ? fmtNum(kgPrice) : "fiyat"}
        onChange={(v) => onChange(setMaterialPrice(part, v, unit))}
      />
      <select
        className="inp inp-box !w-[74px] shrink-0"
        aria-label={`${part.name} fiyat birimi`}
        value={unit}
        onChange={(e) => onChange(setMaterialPrice(part, price, Number(e.target.value)))}
      >
        {PRICE_UNITS.map((u) => (
          <option key={u.code} value={u.code}>{u.label}</option>
        ))}
      </select>
    </div>
  );
}
