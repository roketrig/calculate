"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useSaver } from "@/lib/useSaver";
import NumInput from "@/components/NumInput";
import SaveBadge from "@/components/SaveBadge";

type Stock = { id: string; type: string; size: string; qty: number; grade: string | null; coating: string | null };

export default function StockPage() {
  const [rows, setRows] = useState<Stock[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const saver = useSaver("stock_items");

  async function load() {
    const { data, error } = await supabase().from("stock_items").select("*").order("type").order("created_at");
    if (error) setErr(error.message);
    else setRows(data as Stock[]);
  }
  useEffect(() => {
    load();
  }, []);

  function update(id: string, patch: Partial<Stock>) {
    setRows((rs) => rs?.map((r) => (r.id === id ? { ...r, ...patch } : r)) ?? null);
    saver.schedule(id, patch);
  }

  async function add() {
    const { data, error } = await supabase().from("stock_items").insert({ type: "", size: "" }).select("*").single();
    if (error) setErr(error.message);
    else setRows((rs) => [data as Stock, ...(rs ?? [])]);
  }

  async function remove(s: Stock) {
    if (!confirm(`${s.type} ${s.size} silinsin mi?`)) return;
    const { error } = await supabase().from("stock_items").delete().eq("id", s.id);
    if (error) setErr(error.message);
    else setRows((rs) => rs?.filter((r) => r.id !== s.id) ?? null);
  }

  const shown = useMemo(() => {
    const t = q.toLocaleLowerCase("tr-TR");
    return rows?.filter((r) => !t || `${r.type} ${r.size} ${r.grade ?? ""}`.toLocaleLowerCase("tr-TR").includes(t));
  }, [rows, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Stok</h1>
        <SaveBadge state={saver.state} error={saver.error} />
        <input className="inp inp-box !w-56 ml-auto" placeholder="Ara (DIN912, M8…)" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary" onClick={add}>Kalem ekle</button>
      </div>
      {err && <p className="card p-3 text-red-700">{err}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)]">
            <tr>
              <th className="px-3 py-2">Tipi</th>
              <th className="px-3 py-2">Ölçü / Türü</th>
              <th className="px-3 py-2 w-28 text-right">Adet</th>
              <th className="px-3 py-2">Malzeme / Kalite</th>
              <th className="px-3 py-2">Kaplama</th>
              <th className="w-14" />
            </tr>
          </thead>
          <tbody>
            {shown?.map((s) => (
              <tr key={s.id} className={`border-b border-[var(--line)] last:border-0 ${s.qty === 0 ? "bg-red-50/60" : ""}`}>
                <td className="px-2 py-0.5"><input className="inp" value={s.type} onChange={(e) => update(s.id, { type: e.target.value })} /></td>
                <td className="px-2 py-0.5"><input className="inp" value={s.size} onChange={(e) => update(s.id, { size: e.target.value })} /></td>
                <td className="px-2 py-0.5"><NumInput value={s.qty} onChange={(v) => update(s.id, { qty: v ?? 0 })} /></td>
                <td className="px-2 py-0.5"><input className="inp" value={s.grade ?? ""} onChange={(e) => update(s.id, { grade: e.target.value })} /></td>
                <td className="px-2 py-0.5"><input className="inp" value={s.coating ?? ""} onChange={(e) => update(s.id, { coating: e.target.value })} /></td>
                <td className="px-2"><button className="btn btn-danger !py-0.5 !px-2 text-xs" onClick={() => remove(s)}>Sil</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows === null && !err && <p className="p-4 text-[var(--muted)]">Yükleniyor…</p>}
        {rows?.length === 0 && <p className="p-4 text-[var(--muted)]">Stok boş. Excel içe aktarırken Sayfa2 buraya gelir.</p>}
      </div>
      <p className="text-xs text-[var(--muted)]">Adedi 0 olan kalemler kırmızı görünür.</p>
    </div>
  );
}
