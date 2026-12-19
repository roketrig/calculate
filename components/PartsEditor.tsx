"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { calcPart, fmtNum, fmtTL, type Material, type Part } from "@/lib/calc";
import { useFx } from "@/lib/useFx";
import { savesSettled, useSaver } from "@/lib/useSaver";
import NumInput from "./NumInput";
import PartDetail from "./PartDetail";
import SaveBadge from "./SaveBadge";

/** Projedeki parçaların ad, miktar, malzeme, ölçü ve yöntemlerinin düzenlendiği tablo */
export default function PartsEditor() {
  const { id } = useParams<{ id: string }>();
  const focusId = useSearchParams().get("parca"); // proje ekranından gelinen parça
  const [parts, setParts] = useState<Part[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<Set<string>>(new Set(focusId ? [focusId] : []));
  const [q, setQ] = useState("");
  const [onlyUnsized, setOnlyUnsized] = useState(false);
  const focusRow = useRef<HTMLTableRowElement>(null);
  const { fx } = useFx();
  const saver = useSaver("parts");

  useEffect(() => {
    (async () => {
      await savesSettled();
      const sb = supabase();
      const [ps, ms] = await Promise.all([
        sb.from("parts").select("*").eq("project_id", id).order("position").order("created_at"),
        sb.from("materials").select("*").order("name"),
      ]);
      const e = ps.error ?? ms.error;
      if (e) setErr(e.message);
      else {
        setParts(ps.data as Part[]);
        setMaterials(ms.data as Material[]);
      }
      setLoading(false);
    })();
  }, [id]);

  useEffect(() => {
    if (!loading) focusRow.current?.scrollIntoView({ block: "start" });
  }, [loading]);

  const matById = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const rows = useMemo(
    () => parts.map((p) => ({ p, mat: p.material_id ? matById.get(p.material_id) : undefined })).map((r) => ({ ...r, c: calcPart(r.p, r.mat, fx, 0) })),
    [parts, matById, fx],
  );
  const shown = useMemo(() => {
    const t = q.toLocaleLowerCase("tr-TR");
    return rows.filter(({ p, c }) => (!t || p.name.toLocaleLowerCase("tr-TR").includes(t)) && (!onlyUnsized || c.weightKg === null));
  }, [rows, q, onlyUnsized]);

  function update(pid: string, patch: Partial<Part>) {
    setParts((ps) => ps.map((p) => (p.id === pid ? { ...p, ...patch } : p)));
    saver.schedule(pid, patch);
  }

  const toggle = (pid: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (!n.delete(pid)) n.add(pid);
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

  if (loading) return <p className="text-[var(--muted)]">Yükleniyor…</p>;

  return (
    <div className="space-y-3">
      {err && <p role="alert" className="card p-3 text-red-700">{err}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <input className="inp inp-box !w-64" placeholder="Parça ara…" aria-label="Parça ara" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={onlyUnsized} onChange={(e) => setOnlyUnsized(e.target.checked)} />
          Sadece ölçüsü eksik
        </label>
        <span className="text-sm text-[var(--muted)]">{shown.length} parça</span>
        <SaveBadge state={saver.state} error={saver.error} />
        <div className="ml-auto flex gap-2">
          <button className="btn" onClick={() => setOpen(open.size ? new Set() : new Set(shown.map((r) => r.p.id)))}>
            {open.size ? "Tümünü kapat" : "Tümünü aç"}
          </button>
          <button className="btn" onClick={() => addPart()}>Boş parça ekle</button>
          <Link className="btn btn-primary" href={`/projeler/${id}/katalog/urun`}>Ürün ekle</Link>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1000px] text-[13px]">
          <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)]">
            <tr>
              <th className="w-8" />
              <th className="px-2 py-2">Parça</th>
              <th className="px-2 py-2 w-24 text-right">Miktar</th>
              <th className="px-2 py-2 w-24 text-right">Seri</th>
              <th className="px-2 py-2 w-44">Malzeme</th>
              <th className="px-2 py-2 w-24 text-right">kg/adet</th>
              <th className="px-2 py-2 w-28 text-right">Toplam kg</th>
              <th className="px-2 py-2 w-32 text-right">Birim maliyet</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ p, mat, c }, idx) => {
              const isOpen = open.has(p.id);
              const pick = `/projeler/${id}/katalog/urun?parca=${p.id}`;
              return (
                <Fragment key={p.id}>
                  <tr ref={p.id === focusId ? focusRow : undefined} className={`border-b border-[var(--line)] ${isOpen ? "bg-[#f2f6fc]" : "hover:bg-gray-50"}`}>
                    <td className="text-center">
                      <button
                        className="w-6 h-6 rounded hover:bg-gray-200 text-[var(--muted)]"
                        onClick={() => toggle(p.id)}
                        aria-expanded={isOpen}
                        aria-label={`${p.name} detayı`}
                      >
                        {isOpen ? "▾" : "▸"}
                      </button>
                    </td>
                    <td className="px-1 py-0.5">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-[var(--muted)] w-6 text-right">{idx + 1}</span>
                        <input className="inp font-medium" aria-label="Parça adı" value={p.name} onChange={(e) => update(p.id, { name: e.target.value })} />
                      </div>
                    </td>
                    <td className="px-1"><NumInput aria-label="Miktar" value={p.qty} onChange={(v) => update(p.id, { qty: v })} /></td>
                    <td className="px-1"><NumInput aria-label="Seri" value={p.series_qty} onChange={(v) => update(p.id, { series_qty: v })} /></td>
                    <td className="px-1">
                      <select
                        className={`inp ${!mat && p.material_text ? "text-amber-800" : ""}`}
                        aria-label="Malzeme"
                        value={p.material_id ?? ""}
                        onChange={(e) => {
                          const m = matById.get(e.target.value);
                          update(p.id, { material_id: m?.id ?? null, material_text: m?.name ?? null });
                        }}
                        title={p.material_text ?? ""}
                      >
                        <option value="">{!mat && p.material_text ? `? ${p.material_text}` : "–"}</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 num text-[var(--muted)]">{fmtNum(c.weightKg, 3)}</td>
                    <td className="px-2 num">
                      {c.totalWeightKg === null ? (
                        <Link className="text-[var(--accent)] hover:underline text-xs" href={pick} title="Katalogdan malzeme ve ölçü seç">Ölçü seç</Link>
                      ) : (
                        fmtNum(c.totalWeightKg, 2)
                      )}
                    </td>
                    <td className={`px-2 num ${c.unitCost === 0 ? "text-amber-700" : ""}`}>{fmtTL(c.unitCost)}</td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-[var(--line)]">
                      <td colSpan={8} className="p-0">
                        {/* Tablo yatay kaysa da panel görünür alanda kalsın */}
                        <div className="sticky left-0" style={{ width: "calc(min(100vw, 1600px) - 2rem - 2px)" }}>
                          <PartDetail
                            part={p}
                            material={mat}
                            calc={c}
                            fx={fx}
                            catalogHref={pick}
                            onChange={(patch) => update(p.id, patch)}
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
        </table>
        {shown.length === 0 && (
          <p className="p-4 text-[var(--muted)]">
            {parts.length ? "Aramaya uyan parça yok." : "Bu projede parça yok. “Ürün ekle” ile başlayın."}
          </p>
        )}
      </div>
    </div>
  );
}
