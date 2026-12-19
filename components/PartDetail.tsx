"use client";

import Link from "next/link";
import {
  fmtNum,
  fmtTL,
  METHOD_OPTIONS,
  PRICE_UNITS,
  shapeFromRawSize,
  SHAPES,
  toTRY,
  type Currency,
  type FxRates,
  type Material,
  type Method,
  type Part,
  type PartCalc,
  type ShapeKey,
} from "@/lib/calc";
import NumInput from "./NumInput";

const MAX_METHODS = 5;

export default function PartDetail({
  part,
  material,
  calc,
  fx,
  catalogHref,
  onChange,
  onDelete,
  onDuplicate,
}: {
  part: Part;
  material: Material | undefined;
  calc: PartCalc;
  fx: FxRates | null;
  catalogHref: string;
  onChange: (patch: Partial<Part>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const shape = SHAPES[part.shape] ?? SHAPES.none;
  const guess = shapeFromRawSize(part.raw_size);
  const methods = part.methods ?? [];

  const setMethod = (i: number, patch: Partial<Method>) =>
    onChange({ methods: methods.map((m, j) => (j === i ? { ...m, ...patch } : m)) });

  const unitPrice = part.dims?.unit_price || null;
  const priceUnit = part.dims?.price_unit ?? 3;
  const kgPriceTRY = material ? toTRY(material.price_per_kg, material.currency, fx) : null;

  return (
    <div className="grid gap-4 p-4 bg-[#fafbfc] lg:grid-cols-[minmax(260px,1fr)_minmax(420px,1.6fr)_minmax(220px,0.9fr)]">
      {/* Ölçü ve ağırlık */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm">Ölçü ve ağırlık</h3>
          <Link className="btn text-xs !py-1" href={catalogHref}>Katalogdan seç</Link>
        </div>
        <div>
          <label className="lbl">Şekil</label>
          <select
            className="inp inp-box"
            value={part.shape}
            onChange={(e) => onChange({ shape: e.target.value as ShapeKey })}
          >
            {Object.entries(SHAPES).map(([k, s]) => (
              <option key={k} value={k}>{s.label}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {shape.fields.map((f) => (
            <div key={f.key}>
              <label className="lbl">{f.label}</label>
              <NumInput
                className="inp-box"
                value={part.dims?.[f.key] ?? null}
                onChange={(v) => onChange({ dims: { ...(part.dims ?? {}), [f.key]: v } })}
              />
            </div>
          ))}
        </div>
        {guess && part.shape !== "sheet" && (guess.shape !== part.shape || Object.entries(guess.dims).some(([k, v]) => part.dims?.[k] !== v)) && (
          <button className="btn text-xs !py-1" onClick={() => onChange({ shape: guess.shape, dims: guess.dims })}>
            Ham ölçüden doldur ({part.raw_size})
          </button>
        )}
        <div className="rounded-md border border-[var(--line)] bg-white p-2 text-sm grid grid-cols-3 gap-1">
          <div>
            <span className="lbl">1 adet</span>
            <b>{calc.weightKg === null ? "–" : `${fmtNum(calc.weightKg, 3)} kg`}</b>
          </div>
          <div>
            <span className="lbl">× miktar</span>
            {calc.totalWeightKg === null ? "–" : `${fmtNum(calc.totalWeightKg, 3)} kg`}
          </div>
          <div>
            <span className="lbl">× seri</span>
            {calc.seriesWeightKg === null ? "–" : `${fmtNum(calc.seriesWeightKg, 3)} kg`}
          </div>
        </div>
        {part.shape !== "none" && part.shape !== "profile" && part.shape !== "piece" && !material?.density && (
          <p className="text-xs text-amber-800">
            {material ? `${material.name} için yoğunluk girilmemiş (Malzemeler).` : "Kg için önce malzeme seçin."}
          </p>
        )}
      </section>

      {/* Maliyet */}
      <section className="space-y-2">
        <h3 className="font-semibold text-sm">Maliyet (1 adet, KDV hariç)</h3>
        <div className="rounded-md border border-[var(--line)] bg-white p-2 space-y-2">
          <div className="flex items-center gap-3 text-sm">
            <span className="font-medium w-28">Malzeme</span>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={part.material_cost_auto}
                onChange={(e) => onChange({ material_cost_auto: e.target.checked })}
              />
              Otomatik hesapla
            </label>
            {part.material_cost_auto ? (
              <span className="ml-auto num">
                {unitPrice ? (
                  <b>{fmtTL(calc.materialUnit)}</b>
                ) : calc.weightKg !== null && kgPriceTRY ? (
                  <>
                    <span className="text-[var(--muted)] text-xs mr-2">
                      {fmtNum(calc.weightKg, 3)} kg × {fmtTL(kgPriceTRY)}
                    </span>
                    <b>{fmtTL(calc.materialUnit)}</b>
                  </>
                ) : (
                  <span className="text-xs text-[var(--muted)]">
                    {!material ? "malzeme yok" : !kgPriceTRY ? "kg fiyatı yok" : "ölçü yok"}
                  </span>
                )}
              </span>
            ) : (
              <div className="ml-auto w-32">
                <NumInput
                  className="inp-box"
                  value={part.material_cost}
                  onChange={(v) => onChange({ material_cost: v ?? 0 })}
                  aria-label="Malzeme fiyatı (TL)"
                />
              </div>
            )}
          </div>
          {part.material_cost_auto && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-28">Birim fiyat (₺)</span>
              <div className="w-28">
                <NumInput
                  className="inp-box"
                  value={unitPrice}
                  placeholder="kg fiyatı"
                  onChange={(v) => onChange({ dims: { ...(part.dims ?? {}), unit_price: v, price_unit: priceUnit } })}
                  aria-label="Malzeme birim fiyatı (TL)"
                />
              </div>
              <select
                className="inp inp-box !w-24"
                value={priceUnit}
                disabled={!unitPrice}
                onChange={(e) => onChange({ dims: { ...(part.dims ?? {}), price_unit: Number(e.target.value) } })}
                aria-label="Fiyat birimi"
              >
                {PRICE_UNITS.map((u) => (
                  <option key={u.code} value={u.code}>{u.label}</option>
                ))}
              </select>
              {!unitPrice ? (
                <span className="text-xs text-[var(--muted)]">Boşsa Malzemeler&apos;deki kg fiyatı kullanılır.</span>
              ) : (
                !calc.materialUnit && (
                  <span className="text-xs text-amber-800">
                    {priceUnit === 2 ? "Metre fiyatı için boy girin." : "Kg fiyatı için ölçü ve malzeme girin."}
                  </span>
                )
              )}
            </div>
          )}
        </div>

        <div className="rounded-md border border-[var(--line)] bg-white">
          <div className="grid grid-cols-[1.2fr_0.9fr_0.6fr_0.8fr_1fr_24px] gap-1 px-2 pt-2 text-xs text-[var(--muted)]">
            <span>Tedarik yöntemi</span>
            <span className="text-right">Birim fiyat</span>
            <span />
            <span>Termin</span>
            <span>Tedarikçi</span>
            <span />
          </div>
          {methods.map((m, i) => (
            <div key={i} className="grid grid-cols-[1.2fr_0.9fr_0.6fr_0.8fr_1fr_24px] gap-1 px-2 py-1 items-center">
              <input
                className="inp inp-box"
                list="method-options"
                value={m.method}
                onChange={(e) => setMethod(i, { method: e.target.value })}
              />
              <NumInput className="inp-box" value={m.unit_price} onChange={(v) => setMethod(i, { unit_price: v })} />
              <select
                className="inp inp-box !px-1"
                value={m.currency ?? "TRY"}
                onChange={(e) => setMethod(i, { currency: e.target.value as Currency })}
              >
                <option>TRY</option>
                <option>USD</option>
                <option>EUR</option>
              </select>
              <input className="inp inp-box" value={m.lead_time ?? ""} onChange={(e) => setMethod(i, { lead_time: e.target.value })} />
              <input className="inp inp-box" value={m.supplier ?? ""} onChange={(e) => setMethod(i, { supplier: e.target.value })} />
              <button
                className="text-[var(--muted)] hover:text-red-700"
                title="Yöntemi kaldır"
                onClick={() => onChange({ methods: methods.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          ))}
          <div className="flex items-center gap-2 p-2">
            <button
              className="btn text-xs !py-1"
              disabled={methods.length >= MAX_METHODS}
              onClick={() =>
                onChange({
                  methods: [...methods, { method: "", unit_price: null, currency: "TRY", lead_time: "", supplier: "" }],
                })
              }
            >
              + Yöntem ekle
            </button>
            <span className="ml-auto text-sm">
              Birim maliyet: <b>{fmtTL(calc.unitCost)}</b>
            </span>
          </div>
        </div>
        <datalist id="method-options">
          {METHOD_OPTIONS.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
        {calc.missingFx && <p className="text-xs text-amber-800">Döviz kuru alınamadığı için USD/EUR tutarlar toplama girmedi.</p>}
      </section>

      {/* Diğer */}
      <section className="space-y-2">
        <h3 className="font-semibold text-sm">Diğer</h3>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="lbl">Birim</label>
            <select className="inp inp-box" value={part.unit} onChange={(e) => onChange({ unit: e.target.value })}>
              {["Adet", "Metre", "Kg", "Takım"].map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="lbl">Stok</label>
            <select className="inp inp-box" value={part.in_stock ?? ""} onChange={(e) => onChange({ in_stock: e.target.value || null })}>
              <option value="">–</option>
              <option>Evet</option>
              <option>Hayır</option>
            </select>
          </div>
          <div>
            <label className="lbl">Üretim data</label>
            <select
              className="inp inp-box"
              value={part.production_data ?? ""}
              onChange={(e) => onChange({ production_data: e.target.value || null })}
            >
              <option value="">–</option>
              {["Hazır", "Hazır Değil", "Evet", "Hayır"].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="lbl">Ham ölçü</label>
            <input className="inp inp-box" value={part.raw_size ?? ""} placeholder="50X180X355" onChange={(e) => onChange({ raw_size: e.target.value || null })} />
          </div>
        </div>
        <div>
          <label className="lbl">Not</label>
          <textarea className="inp inp-box min-h-16" value={part.notes ?? ""} onChange={(e) => onChange({ notes: e.target.value || null })} />
        </div>
        <div className="flex gap-2">
          <button className="btn text-xs !py-1" onClick={onDuplicate}>Kopyala</button>
          <button className="btn btn-danger text-xs !py-1" onClick={onDelete}>Parçayı sil</button>
        </div>
      </section>
    </div>
  );
}
