"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { DEFAULT_LASER_SETTINGS, LASER_GROUPS, type LaserParam, type LaserSettings } from "@/lib/laser";
import { useSaver } from "@/lib/useSaver";
import { fmtNum } from "@/lib/calc";
import NumInput from "@/components/NumInput";
import SaveBadge from "@/components/SaveBadge";
import LaserSettingsForm from "@/components/LaserSettingsForm";

export default function LaserSettingsPage() {
  const [settings, setSettings] = useState<LaserSettings | null>(null);
  const [params, setParams] = useState<LaserParam[]>([]);
  const [grp, setGrp] = useState(LASER_GROUPS[0]);
  const [err, setErr] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const paramSaver = useSaver("laser_params");

  useEffect(() => {
    (async () => {
      const sb = supabase();
      const [s, p] = await Promise.all([
        sb.from("app_settings").select("value").eq("key", "laser").maybeSingle(),
        sb.from("laser_params").select("*").order("thickness"),
      ]);
      if (s.error || p.error) return setErr((s.error ?? p.error)!.message);
      setSettings({ ...DEFAULT_LASER_SETTINGS, ...(s.data?.value ?? {}) });
      setParams(p.data as LaserParam[]);
    })();
  }, []);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function saveSettings(patch: Partial<LaserSettings>) {
    const next = { ...settings!, ...patch };
    setSettings(next);
    setState("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const { error } = await supabase().from("app_settings").upsert({ key: "laser", value: next });
      if (error) {
        setErr(error.message);
        setState("error");
      } else setState("saved");
    }, 600);
  }

  const groups = useMemo(() => [...new Set([...LASER_GROUPS, ...params.map((p) => p.grp)])], [params]);
  const rows = params.filter((p) => p.grp === grp).sort((a, b) => a.thickness - b.thickness);

  function updateParam(id: string, patch: Partial<LaserParam>) {
    setParams((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    paramSaver.schedule(id, patch);
  }

  async function addRow() {
    const t = parseFloat((prompt(`${grp} için kalınlık (mm):`) ?? "").replace(",", "."));
    if (!(t > 0)) return;
    if (rows.some((r) => r.thickness === t)) return setErr(`${grp} ${t} mm zaten var.`);
    const near = rows.reduce<LaserParam | null>((b, r) => (!b || Math.abs(r.thickness - t) < Math.abs(b.thickness - t) ? r : b), null);
    const { data, error } = await supabase()
      .from("laser_params")
      .insert({ grp, thickness: t, speed: near?.speed ?? 1000, pierce_s: near?.pierce_s ?? 1, gas: near?.gas ?? null })
      .select("*")
      .single();
    if (error) return setErr(error.message);
    setParams((ps) => [...ps, data as LaserParam]);
  }

  async function removeRow(p: LaserParam) {
    if (!confirm(`${p.grp} ${p.thickness} mm satırı silinsin mi?`)) return;
    const { error } = await supabase().from("laser_params").delete().eq("id", p.id!);
    if (error) return setErr(error.message);
    setParams((ps) => ps.filter((x) => x.id !== p.id));
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/lazer" className="text-[var(--muted)] hover:text-[var(--ink)]">← Lazer hesapları</Link>
        <h1 className="text-xl font-semibold">Kesim hızları ve ayarlar</h1>
      </div>
      {err && <p className="card p-3 text-red-700">{err}</p>}

      <section className="card p-4 space-y-3">
        <div className="flex items-center gap-3">
          <h2 className="font-semibold">Varsayılan ayarlar</h2>
          <SaveBadge state={state} error={err} />
        </div>
        <p className="text-sm text-[var(--muted)]">
          Yeni açılan her lazer hesabı bu değerlerle başlar; hesap içinde ayrıca değiştirilebilir.
        </p>
        {settings && <LaserSettingsForm value={settings} onChange={saveSettings} />}
      </section>

      <section className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold mr-2">Kesim hızı tablosu</h2>
          {groups.map((g) => (
            <button key={g} className={`btn !py-1 text-sm ${g === grp ? "!bg-[#e8eef8] !text-[var(--accent)] !border-[#c9d7ef]" : ""}`} onClick={() => setGrp(g)}>
              {g}
            </button>
          ))}
          <SaveBadge state={paramSaver.state} error={paramSaver.error} />
          <button className="btn btn-primary ml-auto text-sm" onClick={addRow}>Kalınlık ekle</button>
        </div>
        <p className="text-sm text-[var(--muted)]">
          Başlangıç değerleri yaklaşık 3 kW fiber lazer içindir. Kendi makinenizin kesim tablosuyla düzeltin. Tabloda
          olmayan kalınlıklar komşu iki satırdan hesaplanır.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px]">
            <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)]">
              <tr>
                <th className="px-3 py-2 w-28 text-right">Kalınlık (mm)</th>
                <th className="px-3 py-2 w-36 text-right">Kesim hızı (mm/dk)</th>
                <th className="px-3 py-2 w-24 text-right">m/dk</th>
                <th className="px-3 py-2 w-32 text-right">Delme süresi (sn)</th>
                <th className="px-3 py-2">Gaz</th>
                <th className="w-14" />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-b border-[var(--line)] last:border-0">
                  <td className="px-3 py-1 num font-medium">{fmtNum(p.thickness)}</td>
                  <td className="px-2 py-1"><NumInput value={p.speed} onChange={(v) => updateParam(p.id!, { speed: v ?? 0 })} /></td>
                  <td className="px-3 py-1 num text-[var(--muted)]">{fmtNum(p.speed / 1000, 1)}</td>
                  <td className="px-2 py-1"><NumInput value={p.pierce_s} onChange={(v) => updateParam(p.id!, { pierce_s: v ?? 0 })} /></td>
                  <td className="px-2 py-1"><input className="inp" value={p.gas ?? ""} onChange={(e) => updateParam(p.id!, { gas: e.target.value || null })} /></td>
                  <td className="px-2"><button className="btn btn-danger !py-0.5 !px-2 text-xs" onClick={() => removeRow(p)}>Sil</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="p-3 text-sm text-[var(--muted)]">Bu grup için satır yok.</p>}
        </div>
      </section>
    </div>
  );
}
