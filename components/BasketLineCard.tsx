"use client";

import { unitsFor, type BasketLine, type calcLine } from "@/lib/basket";
import { fmtNum, fmtTL, LENGTH_KEY, PRICE_UNITS } from "@/lib/calc";
import { BAR_LENGTH, CATALOG_BY_ID } from "@/lib/catalog";
import NumInput from "./NumInput";

export default function BasketLineCard({
  line,
  calc,
  listPrice,
  onPatch,
  onRemove,
  onCopy,
  onRemember,
}: {
  line: BasketLine;
  calc: ReturnType<typeof calcLine>;
  listPrice: [number, number] | undefined;
  onPatch: (p: Partial<BasketLine>) => void;
  onRemove: () => void;
  onCopy?: () => void;
  onRemember: () => void;
}) {
  const item = CATALOG_BY_ID.get(line.itemId)!;
  const hasLength = Boolean(LENGTH_KEY[item.shape]);
  const units = unitsFor(item);
  const changed = line.price !== null && line.price > 0 && (listPrice?.[0] !== line.price || listPrice?.[1] !== line.unit);
  const field = (label: string, el: React.ReactNode) => (
    <label className="block min-w-0">
      <span className="lbl">{label}</span>
      {el}
    </label>
  );
  return (
    <div className="p-3 space-y-2">
      <div className="flex items-start gap-2">
        <span className="font-medium flex-1">{item.name}</span>
        {onCopy && hasLength && (
          <button className="text-xs text-[var(--accent)] hover:underline whitespace-nowrap" onClick={onCopy}>Farklı boy ekle</button>
        )}
        <button className="text-[var(--muted)] hover:text-red-700 px-1" onClick={onRemove} aria-label={`${item.name} çıkar`}>×</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {item.shape === "plate" && field("En (mm)", <NumInput className="inp-box" value={line.width} onChange={(v) => onPatch({ width: v })} />)}
        {hasLength && field("Boy (mm)", <NumInput className="inp-box" value={line.length} onChange={(v) => onPatch({ length: v })} />)}
        {field("Miktar", <NumInput className="inp-box" value={line.qty} onChange={(v) => onPatch({ qty: v })} />)}
        {field("Seri", <NumInput className="inp-box" value={line.series} onChange={(v) => onPatch({ series: v })} />)}
        {field("Birim fiyat (₺)", <NumInput className="inp-box" value={line.price} placeholder="kg fiyatı" onChange={(v) => onPatch({ price: v })} />)}
        {field(
          "Fiyat birimi",
          <select className="inp inp-box" value={line.unit} onChange={(e) => onPatch({ unit: Number(e.target.value) })}>
            {PRICE_UNITS.filter((u) => units.includes(u.code)).map((u) => (
              <option key={u.code} value={u.code}>{u.label}</option>
            ))}
          </select>,
        )}
      </div>
      {changed && (
        <button className="text-xs text-[var(--accent)] hover:underline" onClick={onRemember}>Bu fiyatı kataloğa kaydet</button>
      )}
      <div className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
        <span className="text-[var(--muted)]">1 adet</span>
        <span className="num">{fmtNum(calc.weightKg, 3)} kg · {fmtTL(calc.unitCost)}</span>
        <span className="text-[var(--muted)]">Toplam</span>
        <b className="num">{fmtNum(calc.totalWeightKg, 2)} kg · {fmtTL(calc.total)}</b>
      </div>
      {calc.noMaterial && (
        <p className="text-xs text-amber-800">{item.material} Malzemeler sayfasında yok; kg hesaplamak için ekleyin.</p>
      )}
      {calc.bars !== null && <p className="text-xs text-[var(--muted)]">Satın alma: {calc.bars} adet 6 m boy (testere payı hariç)</p>}
      {item.shape !== "plate" && (line.length ?? 0) > BAR_LENGTH && (
        <p className="text-xs text-amber-800">Boy 6 m&apos;den uzun; standart boydan çıkmaz.</p>
      )}
    </div>
  );
}
