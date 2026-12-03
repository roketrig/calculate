"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { fmtTL } from "@/lib/calc";
import { DEFAULT_LASER_SETTINGS, fmtMin } from "@/lib/laser";
import type { LaserJob } from "@/lib/laserJob";

type Row = Pick<LaserJob, "id" | "name" | "thickness" | "plate_w" | "plate_h" | "totals" | "updated_at"> & {
  materials: { name: string } | null;
};

export default function LaserJobsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");

  async function load() {
    const { data, error } = await supabase()
      .from("laser_jobs")
      .select("id,name,thickness,plate_w,plate_h,totals,updated_at,materials(name)")
      .order("updated_at", { ascending: false });
    if (error) setErr(error.message);
    else setRows(data as unknown as Row[]);
  }
  useEffect(() => {
    load();
  }, []);

  async function create() {
    const sb = supabase();
    const { data: s } = await sb.from("app_settings").select("value").eq("key", "laser").maybeSingle();
    const { data, error } = await sb
      .from("laser_jobs")
      .insert({ name: "Yeni lazer hesabı", settings: { ...DEFAULT_LASER_SETTINGS, ...(s?.value ?? {}) } })
      .select("id")
      .single();
    if (error) return setErr(error.message);
    router.push(`/lazer/${data.id}`);
  }

  async function remove(r: Row) {
    if (!confirm(`"${r.name}" silinsin mi? Bu işlem geri alınamaz.`)) return;
    const { error } = await supabase().from("laser_jobs").delete().eq("id", r.id);
    if (error) setErr(error.message);
    else load();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold mr-auto">Lazer kesim hesapları</h1>
        <Link href="/lazer/ayarlar" className="btn">Kesim hızları ve ayarlar</Link>
        <button className="btn btn-primary" onClick={create}>Yeni hesap</button>
      </div>
      <p className="text-sm text-[var(--muted)]">
        DXF dosyalarını yükleyin; kesim boyu, delme sayısı, plakaya yerleşim, kesim süresi ve fiyat hesaplanır. Bir hesap
        tek malzeme ve kalınlık içindir.
      </p>
      {err && <p className="card p-3 text-red-700">{err}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px]">
          <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)]">
            <tr>
              <th className="px-4 py-2">Ad</th>
              <th className="px-3 py-2">Malzeme</th>
              <th className="px-3 py-2 text-right">Plaka</th>
              <th className="px-3 py-2 text-right">Süre</th>
              <th className="px-3 py-2 text-right">Toplam (KDV hariç)</th>
              <th className="px-3 py-2 text-right">Güncelleme</th>
              <th className="w-14" />
            </tr>
          </thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id} className="border-b border-[var(--line)] last:border-0 hover:bg-gray-50">
                <td className="px-4 py-2">
                  <Link href={`/lazer/${r.id}`} className="font-medium text-[var(--accent)]">{r.name}</Link>
                </td>
                <td className="px-3 text-sm">
                  {r.materials?.name ?? "–"} {r.thickness ? `${String(r.thickness).replace(".", ",")} mm` : ""}
                </td>
                <td className="px-3 text-sm num">
                  {r.totals ? `${r.totals.plates} × ` : ""}
                  {r.plate_w}×{r.plate_h}
                </td>
                <td className="px-3 text-sm num">{r.totals ? fmtMin(r.totals.minutes) : "–"}</td>
                <td className="px-3 num font-medium">{r.totals ? fmtTL(r.totals.total) : "–"}</td>
                <td className="px-3 text-sm text-[var(--muted)] text-right">
                  {new Date(r.updated_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}
                </td>
                <td className="px-2">
                  <button className="btn btn-danger !py-0.5 !px-2 text-xs" onClick={() => remove(r)}>Sil</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows === null && !err && <p className="p-4 text-[var(--muted)]">Yükleniyor…</p>}
        {rows?.length === 0 && <p className="p-4 text-[var(--muted)]">Henüz hesap yok. &quot;Yeni hesap&quot; ile başlayın.</p>}
      </div>
    </div>
  );
}
