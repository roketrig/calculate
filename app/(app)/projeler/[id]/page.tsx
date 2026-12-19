"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { calcPart, fmtNum, fmtTL, METHOD_OPTIONS, type Material, type Part } from "@/lib/calc";
import { buildWorkbook } from "@/lib/excel-export";
import { useFx } from "@/lib/useFx";
import { useSaver } from "@/lib/useSaver";
import NumInput from "@/components/NumInput";
import PartDetail from "@/components/PartDetail";
import SaveBadge from "@/components/SaveBadge";

type Project = { id: string; name: string; vat_rate: number; notes: string | null };

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [parts, setParts] = useState<Part[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const { fx, error: fxErr, setManual } = useFx();
  const [manualFx, setManualFx] = useState({ USD: 0, EUR: 0 });
  const setFxManual = (r: { USD: number; EUR: number }) => {
    setManualFx(r);
    setManual({ ...r, date: "elle" });
  };
  const partSaver = useSaver("parts");
  const projSaver = useSaver("projects");

  useEffect(() => {
    (async () => {
      const sb = supabase();
      const [p, ps, ms] = await Promise.all([
        sb.from("projects").select("*").eq("id", id).single(),
        sb.from("parts").select("*").eq("project_id", id).order("position").order("created_at"),
        sb.from("materials").select("*").order("name"),
      ]);
      const e = p.error ?? ps.error ?? ms.error;
      if (e) setErr(e.message);
      else {
        setProject(p.data as Project);
        setParts(ps.data as Part[]);
        setMaterials(ms.data as Material[]);
      }
      setLoading(false);
    })();
  }, [id]);

  const vat = project?.vat_rate ?? 20;
  const matById = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const calcs = useMemo(
    () => new Map(parts.map((p) => [p.id, calcPart(p, p.material_id ? matById.get(p.material_id) : undefined, fx, vat)])),
    [parts, matById, fx, vat],
  );

  const summary = useMemo(() => {
    let total = 0, totalVat = 0, seriesVat = 0, kg = 0, seriesKg = 0, missing = 0, missingFx = false;
    const byMethod = new Map<string, number>();
    const byMaterial = new Map<string, number>();
    for (const p of parts) {
      const c = calcs.get(p.id)!;
      total += c.total;
      totalVat += c.totalVat;
      seriesVat += c.seriesTotalVat;
      kg += c.totalWeightKg ?? 0;
      seriesKg += c.seriesWeightKg ?? 0;
      if (c.unitCost === 0) missing++;
      if (c.missingFx) missingFx = true;
      const qty = p.qty ?? 0;
      if (c.materialUnit) byMethod.set("Malzeme", (byMethod.get("Malzeme") ?? 0) + c.materialUnit * qty);
      for (const m of c.methodUnits) {
        const k = m.method || "(boş)";
        byMethod.set(k, (byMethod.get(k) ?? 0) + (m.unitTRY ?? 0) * qty);
      }
      if (c.totalWeightKg) {
        const name = (p.material_id && matById.get(p.material_id)?.name) || p.material_text || "?";
        byMaterial.set(name, (byMaterial.get(name) ?? 0) + c.totalWeightKg);
      }
    }
    return { total, totalVat, seriesVat, kg, seriesKg, missing, missingFx, byMethod, byMaterial };
  }, [parts, calcs, matById]);

  const shown = useMemo(() => {
    const t = q.toLocaleLowerCase("tr-TR");
    return parts.filter(
      (p) =>
        (!t || p.name.toLocaleLowerCase("tr-TR").includes(t)) &&
        (!methodFilter || p.methods?.some((m) => m.method === methodFilter)) &&
        (!onlyMissing || calcs.get(p.id)!.unitCost === 0),
    );
  }, [parts, q, methodFilter, onlyMissing, calcs]);

  function updatePart(pid: string, patch: Partial<Part>) {
    setParts((ps) => ps.map((p) => (p.id === pid ? { ...p, ...patch } : p)));
    partSaver.schedule(pid, patch);
  }

  function updateProject(patch: Partial<Project>) {
    setProject((p) => (p ? { ...p, ...patch } : p));
    projSaver.schedule(id, patch);
  }

  const toggle = (pid: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(pid)) n.delete(pid);
      else n.add(pid);
      return n;
    });

  async function addPart(base?: Part) {
    const position = Math.max(-1, ...parts.map((p) => p.position)) + 1;
    const row: Record<string, unknown> = base
      ? (({ id: _i, ...rest }) => ({ ...rest, name: `${base.name} (kopya)`, position }))(base)
      : { project_id: id, position, name: "Yeni parça", qty: 1, methods: [] };
    const { data, error } = await supabase().from("parts").insert(row).select("*").single();
    if (error) return setErr(error.message);
    setParts((ps) => [...ps, data as Part]);
    setOpen((s) => new Set(s).add((data as Part).id));
  }

  async function deletePart(p: Part) {
    if (!confirm(`"${p.name}" silinsin mi?`)) return;
    const { error } = await supabase().from("parts").delete().eq("id", p.id);
    if (error) return setErr(error.message);
    setParts((ps) => ps.filter((x) => x.id !== p.id));
  }

  async function exportExcel() {
    if (!project) return;
    const ExcelJS = (await import("exceljs")).default;
    const { data: stock } = await supabase().from("stock_items").select("*").order("type");
    const wb = buildWorkbook(ExcelJS, { projectName: project.name, vatRate: vat, parts, materials, fx, stock: stock ?? [] });
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.name.replace(/[\\/:*?"<>|]/g, "_")}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <p className="text-[var(--muted)]">Yükleniyor…</p>;
  if (!project) return <p className="card p-3 text-red-700">{err || "Proje bulunamadı."}</p>;

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" className="text-[var(--muted)] hover:text-[var(--ink)]">← Projeler</Link>
        <input
          className="inp text-xl font-semibold !w-auto min-w-[280px] flex-1 max-w-xl"
          value={project.name}
          onChange={(e) => updateProject({ name: e.target.value })}
        />
        <SaveBadge
          state={partSaver.state === "error" || projSaver.state === "error" ? "error" : partSaver.state === "saving" || projSaver.state === "saving" ? "saving" : partSaver.state === "saved" || projSaver.state === "saved" ? "saved" : "idle"}
          error={partSaver.error ?? projSaver.error}
        />
        <div className="ml-auto flex gap-2">
          <button className="btn" onClick={exportExcel}>Excel&apos;e aktar</button>
          <button className="btn" onClick={() => addPart()}>Boş parça ekle</button>
          <Link className="btn btn-primary" href={`/projeler/${id}/katalog`}>Katalogdan ürün seç</Link>
        </div>
      </div>
      {err && <p className="card p-3 text-red-700">{err}</p>}

      {/* Özet */}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Toplam (KDV hariç)" value={fmtTL(summary.total)} />
        <Stat label={`Toplam (KDV %${fmtNum(vat)} dahil)`} value={fmtTL(summary.totalVat)} strong />
        <Stat label="Seri toplam (KDV dahil)" value={fmtTL(summary.seriesVat)} />
        <Stat label="Toplam ağırlık" value={`${fmtNum(summary.kg, 1)} kg`} sub={`Seri: ${fmtNum(summary.seriesKg, 1)} kg`} />
        <Stat
          label="Fiyatı eksik parça"
          value={`${summary.missing} / ${parts.length}`}
          warn={summary.missing > 0}
          onClick={() => setOnlyMissing((v) => !v)}
          sub={onlyMissing ? "Filtre açık: tıkla, kapat" : "Tıkla: sadece bunları göster"}
        />
        <div className="card p-3 text-sm">
          <span className="lbl">KDV oranı %</span>
          <NumInput className="inp-box !w-20" value={vat} onChange={(v) => updateProject({ vat_rate: v ?? 0 })} />
          {fxErr && (
            <div className="mt-2 text-xs text-amber-800">
              Kur alınamadı, elle girin:
              <div className="flex gap-1 mt-1">
                <NumInput className="inp-box" placeholder="USD" value={manualFx.USD || null} onChange={(v) => setFxManual({ ...manualFx, USD: v ?? 0 })} />
                <NumInput className="inp-box" placeholder="EUR" value={manualFx.EUR || null} onChange={(v) => setFxManual({ ...manualFx, EUR: v ?? 0 })} />
              </div>
            </div>
          )}
        </div>
      </div>

      {(summary.byMethod.size > 0 || summary.byMaterial.size > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          <Breakdown title="Yönteme göre (KDV hariç)" rows={[...summary.byMethod].map(([k, v]) => [k, fmtTL(v), v])} total={summary.total} />
          <Breakdown title="Malzemeye göre ağırlık" rows={[...summary.byMaterial].map(([k, v]) => [k, `${fmtNum(v, 2)} kg`, v])} total={summary.kg} />
        </div>
      )}
      {summary.missingFx && <p className="text-sm text-amber-800">Döviz kuru olmadığı için USD/EUR fiyatlı kalemler toplamlara girmedi.</p>}

      {/* Filtreler */}
      <div className="flex flex-wrap items-center gap-2">
        <input className="inp inp-box !w-64" placeholder="Parça ara…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="inp inp-box !w-44" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
          <option value="">Tüm yöntemler</option>
          {METHOD_OPTIONS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
          Sadece fiyatı eksik
        </label>
        <span className="text-sm text-[var(--muted)]">{shown.length} parça gösteriliyor</span>
        <button className="btn text-xs !py-1 ml-auto" onClick={() => setOpen(open.size ? new Set() : new Set(shown.map((p) => p.id)))}>
          {open.size ? "Tümünü kapat" : "Tümünü aç"}
        </button>
      </div>

      {/* Tablo */}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1340px] text-[13px]">
          <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)] bg-white sticky top-0">
            <tr>
              <th className="w-8" />
              <th className="px-2 py-2">Parça</th>
              <th className="px-2 py-2 w-20 text-right">Miktar</th>
              <th className="px-2 py-2 w-20 text-right">Seri</th>
              <th className="px-2 py-2 w-36">Malzeme</th>
              <th className="px-2 py-2 w-20 text-right">kg/adet</th>
              <th className="px-2 py-2 w-24 text-right">Toplam kg</th>
              <th className="px-2 py-2 w-28 text-right">Malzeme ₺</th>
              <th className="px-2 py-2">Yöntemler</th>
              <th className="px-2 py-2 w-28 text-right">Birim maliyet</th>
              <th className="px-2 py-2 w-32 text-right">Toplam KDV&apos;li</th>
              <th className="px-2 py-2 w-32 text-right">Seri KDV&apos;li</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p, idx) => {
              const c = calcs.get(p.id)!;
              const isOpen = open.has(p.id);
              const mat = p.material_id ? matById.get(p.material_id) : undefined;
              return (
                <Fragment key={p.id}>
                  <tr className={`border-b border-[var(--line)] ${isOpen ? "bg-[#f2f6fc]" : "hover:bg-gray-50"}`}>
                    <td className="text-center">
                      <button className="w-6 h-6 rounded hover:bg-gray-200 text-[var(--muted)]" onClick={() => toggle(p.id)} title="Detay">
                        {isOpen ? "▾" : "▸"}
                      </button>
                    </td>
                    <td className="px-1 py-0.5">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-[var(--muted)] w-6 text-right">{idx + 1}</span>
                        <input className="inp font-medium" value={p.name} onChange={(e) => updatePart(p.id, { name: e.target.value })} />
                      </div>
                    </td>
                    <td className="px-1"><NumInput value={p.qty} onChange={(v) => updatePart(p.id, { qty: v })} /></td>
                    <td className="px-1"><NumInput value={p.series_qty} onChange={(v) => updatePart(p.id, { series_qty: v })} /></td>
                    <td className="px-1">
                      <select
                        className={`inp ${!mat && p.material_text ? "text-amber-800" : ""}`}
                        value={p.material_id ?? ""}
                        onChange={(e) => {
                          const m = matById.get(e.target.value);
                          updatePart(p.id, { material_id: m?.id ?? null, material_text: m?.name ?? null });
                        }}
                        title={p.material_text ?? ""}
                      >
                        <option value="">{!mat && p.material_text ? `? ${p.material_text}` : "–"}</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 num text-[var(--muted)]">{c.weightKg === null ? "" : fmtNum(c.weightKg, 3)}</td>
                    <td className="px-2 num">
                      {c.totalWeightKg === null ? (
                        <Link
                          className="text-[var(--accent)] hover:underline text-xs"
                          href={`/projeler/${id}/katalog?parca=${p.id}`}
                          title="Katalogdan malzeme ve ölçü seç"
                        >
                          Ölçü seç
                        </Link>
                      ) : (
                        fmtNum(c.totalWeightKg, 2)
                      )}
                    </td>
                    <td className="px-2 num">{c.materialUnit ? fmtTL(c.materialUnit) : ""}</td>
                    <td className="px-2 cursor-pointer" onClick={() => toggle(p.id)}>
                      <div className="flex flex-wrap gap-1">
                        {(p.methods ?? []).map((m, i) => (
                          <span
                            key={i}
                            className={`rounded px-1.5 py-0.5 text-xs border ${m.unit_price ? "bg-white border-[var(--line)]" : "bg-amber-50 border-amber-200 text-amber-900"}`}
                          >
                            {m.method || "?"}
                            {m.unit_price ? ` ${fmtNum(m.unit_price)}${m.currency && m.currency !== "TRY" ? " " + m.currency : " ₺"}` : ""}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className={`px-2 num ${c.unitCost === 0 ? "text-amber-700" : ""}`}>{fmtTL(c.unitCost)}</td>
                    <td className="px-2 num font-medium">{fmtTL(c.totalVat)}</td>
                    <td className="px-2 num">{fmtTL(c.seriesTotalVat)}</td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-[var(--line)]">
                      <td colSpan={12} className="p-0">
                        {/* Tablo yatay kaysa da panel görünür alanda kalsın */}
                        <div className="sticky left-0" style={{ width: "calc(min(100vw, 1600px) - 2rem - 2px)" }}>
                        <PartDetail
                          part={p}
                          material={mat}
                          calc={c}
                          fx={fx}
                          catalogHref={`/projeler/${id}/katalog?parca=${p.id}`}
                          onChange={(patch) => updatePart(p.id, patch)}
                          onDelete={() => deletePart(p)}
                          onDuplicate={() => addPart(p)}
                        />
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold bg-white border-t-2 border-[var(--line)]">
              <td colSpan={6} className="px-2 py-2 text-right">Toplam</td>
              <td className="px-2 num whitespace-nowrap">{fmtNum(summary.kg, 2)} kg</td>
              <td colSpan={3} />
              <td className="px-2 num">{fmtTL(summary.totalVat)}</td>
              <td className="px-2 num">{fmtTL(summary.seriesVat)}</td>
            </tr>
          </tfoot>
        </table>
        {parts.length === 0 && <p className="p-4 text-[var(--muted)]">Bu projede parça yok. &quot;Katalogdan ürün seç&quot; ile başlayın.</p>}
      </div>
    </div>
  );
}

function Stat({ label, value, sub, strong, warn, onClick }: { label: string; value: string; sub?: string; strong?: boolean; warn?: boolean; onClick?: () => void }) {
  return (
    <div className={`card p-3 ${onClick ? "cursor-pointer hover:bg-gray-50" : ""} ${warn ? "border-amber-300" : ""}`} onClick={onClick}>
      <span className="lbl">{label}</span>
      <div className={`num text-left ${strong ? "text-lg font-semibold text-[var(--accent)]" : "text-base font-medium"} ${warn ? "text-amber-800" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-[var(--muted)] mt-0.5">{sub}</div>}
    </div>
  );
}

function Breakdown({ title, rows, total }: { title: string; rows: [string, string, number][]; total: number }) {
  const sorted = [...rows].sort((a, b) => b[2] - a[2]);
  return (
    <div className="card p-3">
      <span className="lbl mb-2">{title}</span>
      <div className="space-y-1">
        {sorted.map(([k, label, v]) => (
          <div key={k} className="grid grid-cols-[110px_1fr_120px] items-center gap-2 text-sm">
            <span className="truncate">{k}</span>
            <div className="h-2 rounded bg-gray-100 overflow-hidden">
              <div className="h-full bg-[var(--accent)]/70" style={{ width: `${total > 0 ? Math.max(1, (v / total) * 100) : 0}%` }} />
            </div>
            <span className="num">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
