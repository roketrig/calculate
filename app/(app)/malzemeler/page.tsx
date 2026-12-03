"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { fmtTL, toTRY, type Currency, type Material } from "@/lib/calc";
import { useFx } from "@/lib/useFx";
import { LASER_GROUPS } from "@/lib/laser";
import { useSaver } from "@/lib/useSaver";
import NumInput from "@/components/NumInput";
import SaveBadge from "@/components/SaveBadge";

function AliasInput({ value, onCommit }: { value: string[]; onCommit: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  useEffect(() => setText(value.join(", ")), [value]);
  return (
    <input
      className="inp"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onCommit(text.split(",").map((s) => s.trim()).filter(Boolean))}
      placeholder="Excel'deki farklı yazımlar, virgülle"
    />
  );
}

export default function MaterialsPage() {
  const [rows, setRows] = useState<Material[] | null>(null);
  const [err, setErr] = useState("");
  const { fx } = useFx();
  const saver = useSaver("materials");

  async function load() {
    const { data, error } = await supabase().from("materials").select("*").order("name");
    if (error) setErr(error.message);
    else setRows(data as Material[]);
  }
  useEffect(() => {
    load();
  }, []);

  function update(id: string, patch: Partial<Material>) {
    if ("price_per_kg" in patch || "currency" in patch) patch.price_updated_at = new Date().toISOString();
    setRows((rs) => rs?.map((r) => (r.id === id ? { ...r, ...patch } : r)) ?? null);
    saver.schedule(id, patch);
  }

  async function add() {
    const name = prompt("Malzeme adı (örn. AL5083):");
    if (!name?.trim()) return;
    const { error } = await supabase().from("materials").insert({ name: name.trim(), aliases: [name.trim()] });
    if (error) setErr(error.message);
    else load();
  }

  async function remove(m: Material) {
    if (!confirm(`"${m.name}" silinsin mi? Bu malzemeyi kullanan parçalarda malzeme boş kalır.`)) return;
    const { error } = await supabase().from("materials").delete().eq("id", m.id);
    if (error) setErr(error.message);
    else load();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">Malzemeler</h1>
        <SaveBadge state={saver.state} error={saver.error} />
        <button className="btn btn-primary ml-auto" onClick={add}>Malzeme ekle</button>
      </div>
      <p className="text-sm text-[var(--muted)]">
        Yoğunluk ölçüden kg hesabında, kg fiyatı malzeme maliyetinde kullanılır. USD/EUR fiyatlar TCMB kuruyla
        TL&apos;ye çevrilir. &quot;Takma adlar&quot;, Excel içe aktarırken malzeme yazımlarını bu kayda bağlar.
      </p>
      {err && <p className="card p-3 text-red-700">{err}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1040px]">
          <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)]">
            <tr>
              <th className="px-3 py-2 w-40">Ad</th>
              <th className="px-3 py-2">Takma adlar</th>
              <th className="px-3 py-2 w-28 text-right">Yoğunluk g/cm³</th>
              <th className="px-3 py-2 w-28 text-right">kg fiyatı</th>
              <th className="px-3 py-2 w-24">Birim</th>
              <th className="px-3 py-2 w-28 text-right">TL / kg</th>
              <th className="px-3 py-2 w-28">Fiyat tarihi</th>
              <th className="px-3 py-2 w-32" title="Lazer kesim hızı tablosu">Lazer grubu</th>
              <th className="w-14" />
            </tr>
          </thead>
          <tbody>
            {rows?.map((m) => (
              <tr key={m.id} className="border-b border-[var(--line)] last:border-0">
                <td className="px-2 py-1">
                  <input className="inp font-medium" value={m.name} onChange={(e) => update(m.id, { name: e.target.value })} />
                </td>
                <td className="px-2 py-1">
                  <AliasInput value={m.aliases ?? []} onCommit={(aliases) => update(m.id, { aliases })} />
                </td>
                <td className={`px-2 py-1 ${!m.density ? "bg-amber-50" : ""}`}>
                  <NumInput value={m.density} onChange={(v) => update(m.id, { density: v ?? 0 })} />
                </td>
                <td className="px-2 py-1">
                  <NumInput value={m.price_per_kg} onChange={(v) => update(m.id, { price_per_kg: v ?? 0 })} />
                </td>
                <td className="px-2 py-1">
                  <select className="inp" value={m.currency} onChange={(e) => update(m.id, { currency: e.target.value as Currency })}>
                    <option>TRY</option>
                    <option>USD</option>
                    <option>EUR</option>
                  </select>
                </td>
                <td className="px-3 py-1 num">{fmtTL(toTRY(m.price_per_kg, m.currency, fx))}</td>
                <td className="px-3 py-1 text-xs text-[var(--muted)]">
                  {m.price_updated_at ? new Date(m.price_updated_at).toLocaleDateString("tr-TR") : "–"}
                </td>
                <td className="px-2 py-1">
                  <select className="inp" value={m.laser_group ?? ""} onChange={(e) => update(m.id, { laser_group: e.target.value || null })}>
                    <option value="">–</option>
                    {LASER_GROUPS.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </td>
                <td className="px-2">
                  <button className="btn btn-danger !py-0.5 !px-2 text-xs" onClick={() => remove(m)}>Sil</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows === null && !err && <p className="p-4 text-[var(--muted)]">Yükleniyor…</p>}
      </div>
    </div>
  );
}
