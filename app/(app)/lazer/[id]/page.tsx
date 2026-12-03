"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { fmtNum, fmtTL, toTRY, type Material, type Method, type Part } from "@/lib/calc";
import { parseDxf } from "@/lib/dxf";
import { buildContours, compactContours, measure, NON_CUT_LAYER, type Metrics } from "@/lib/geometry";
import { DEFAULT_LASER_SETTINGS, fmtMin, guessGroup, lookupParam, PLATE_SIZES, quote, type LaserParam, type LaserSettings } from "@/lib/laser";
import { normName, type LaserItem, type LaserJob } from "@/lib/laserJob";
import { nest } from "@/lib/nesting";
import { useFx } from "@/lib/useFx";
import { useSaver } from "@/lib/useSaver";
import NumInput from "@/components/NumInput";
import SaveBadge from "@/components/SaveBadge";
import LaserSettingsForm from "@/components/LaserSettingsForm";
import { contoursPath, PlateSvg, Thumb } from "@/components/LaserShapes";

const VAT = 20;
const MAX_POINTS = 300_000;

export default function LaserJobPage() {
  const { id } = useParams<{ id: string }>();
  const [job, setJob] = useState<LaserJob | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [params, setParams] = useState<LaserParam[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [projParts, setProjParts] = useState<Part[]>([]);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [customPlate, setCustomPlate] = useState(false);
  const { fx } = useFx();
  const saver = useSaver("laser_jobs");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const sb = supabase();
      const [j, m, p, pr] = await Promise.all([
        sb.from("laser_jobs").select("*").eq("id", id).single(),
        sb.from("materials").select("*").order("name"),
        sb.from("laser_params").select("*"),
        sb.from("projects").select("id,name").order("updated_at", { ascending: false }),
      ]);
      const e = j.error ?? m.error ?? p.error ?? pr.error;
      if (e) return setErr(e.message);
      setJob(j.data as LaserJob);
      setMaterials(m.data as Material[]);
      setParams(p.data as LaserParam[]);
      setProjects(pr.data as { id: string; name: string }[]);
    })();
  }, [id]);

  const projectId = job?.project_id;
  useEffect(() => {
    if (!projectId) return setProjParts([]);
    supabase()
      .from("parts")
      .select("*")
      .eq("project_id", projectId)
      .order("position")
      .then(({ data, error }) => (error ? setErr(error.message) : setProjParts(data as Part[])));
  }, [projectId]);

  // ---- türetilmiş değerler ----
  const settings: LaserSettings = { ...DEFAULT_LASER_SETTINGS, ...(job?.settings ?? {}) };
  const material = materials.find((m) => m.id === job?.material_id);
  const group = material ? material.laser_group || guessGroup(material.name) : null;
  const param = group && job?.thickness ? lookupParam(params, group, job.thickness) : null;
  const kgPriceTRY = material ? toTRY(material.price_per_kg, material.currency, fx) : null;

  const metricCache = useRef(new Map<string, Metrics>());
  const items = job?.items ?? [];
  const metrics = useMemo(() => {
    const out = new Map<string, Metrics>();
    for (const it of items) {
      const key = `${it.id}|${it.excluded_layers.join("\u0001")}`;
      let m = metricCache.current.get(key);
      if (!m) {
        m = measure(job?.geometry[it.id] ?? [], it.excluded_layers);
        metricCache.current.set(key, m);
      }
      out.set(it.id, m);
    }
    return out;
  }, [items, job?.geometry]);

  const shapes = useMemo(() => {
    const out = new Map<string, { d: string; w: number; h: number }>();
    for (const it of items) {
      const m = metrics.get(it.id)!;
      out.set(it.id, { d: contoursPath(job?.geometry[it.id] ?? [], m.bbox, it.excluded_layers), w: m.bbox.w, h: m.bbox.h });
    }
    return out;
  }, [items, metrics, job?.geometry]);

  const plateW = job?.plate_w ?? 2000;
  const plateH = job?.plate_h ?? 1000;
  const nestRes = useMemo(
    () =>
      nest(
        items.map((it) => {
          const b = metrics.get(it.id)!.bbox;
          return { w: b.w, h: b.h, qty: b.w > 0 && b.h > 0 ? it.qty : 0 };
        }),
        plateW,
        plateH,
        settings.gap,
        settings.margin,
      ),
    [items, metrics, plateW, plateH, settings.gap, settings.margin],
  );

  const q = useMemo(
    () =>
      quote({
        items: items.map((it) => ({ metrics: metrics.get(it.id)!, qty: it.qty })),
        plateCount: nestRes.plates.length,
        plate: { w: plateW, h: plateH },
        thickness: job?.thickness ?? 0,
        density: material?.density ?? 0,
        kgPriceTRY,
        param,
        settings,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, metrics, nestRes, plateW, plateH, job?.thickness, material, kgPriceTRY, param?.speed, param?.pierce_s, JSON.stringify(settings)],
  );

  // Liste ekranı için özet sakla
  const pieces = items.reduce((a, it) => a + it.qty, 0);
  const totals = job ? { total: Math.round(q.total * 100) / 100, plates: nestRes.plates.length, minutes: Math.round(q.totalMin * 10) / 10, pieces } : null;
  const totalsKey = JSON.stringify(totals);
  useEffect(() => {
    if (!job || !totals || !items.length) return;
    if (JSON.stringify(job.totals) === totalsKey) return;
    if (!param) return;
    setJob((j) => (j ? { ...j, totals } : j));
    saver.schedule(id, { totals });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalsKey]);

  // Aynı yerleşimli plakaları grupla
  const plateGroups = useMemo(() => {
    const groups: { placements: (typeof nestRes.plates)[number]; count: number }[] = [];
    let lastSig = "";
    for (const p of nestRes.plates) {
      const sig = p.map((x) => `${x.item},${Math.round(x.x)},${Math.round(x.y)},${x.rot}`).join("|");
      if (sig === lastSig) groups[groups.length - 1].count++;
      else groups.push({ placements: p, count: 1 });
      lastSig = sig;
    }
    return groups;
  }, [nestRes]);
  const plateShapes = useMemo(() => new Map(items.map((it, i) => [i, shapes.get(it.id)!])), [items, shapes]);

  if (err && !job) return <p className="card p-3 text-red-700">{err}</p>;
  if (!job) return <p className="text-[var(--muted)]">Yükleniyor…</p>;

  // ---- değişiklikler ----
  function update(patch: Partial<LaserJob>) {
    setJob((j) => (j ? { ...j, ...patch } : j));
    saver.schedule(id, patch);
  }
  const updateSettings = (p: Partial<LaserSettings>) => update({ settings: { ...settings, ...p } });
  const updateItem = (itemId: string, p: Partial<LaserItem>) => update({ items: job.items.map((it) => (it.id === itemId ? { ...it, ...p } : it)) });

  function removeItem(it: LaserItem) {
    if (!confirm(`"${it.name}" kaldırılsın mı?`)) return;
    const geometry = { ...job!.geometry };
    delete geometry[it.id];
    update({ items: job!.items.filter((x) => x.id !== it.id), geometry });
  }

  async function addFiles(files: FileList | File[]) {
    setErr("");
    setInfo("");
    const list = [...files].filter((f) => /\.dxf$/i.test(f.name));
    if (!list.length) return setErr("Yalnızca .dxf dosyaları eklenebilir (DWG'yi CAD programında DXF olarak kaydedin).");
    const newItems: LaserItem[] = [];
    const geometry = { ...job!.geometry };
    const errors: string[] = [];
    for (const f of list) {
      setBusy(`${f.name} okunuyor…`);
      try {
        const r = parseDxf(await f.text());
        const contours = compactContours(buildContours(r.paths));
        const points = contours.reduce((a, c) => a + c.pts.length, 0);
        if (points > MAX_POINTS) throw new Error(`çok fazla nokta (${points.toLocaleString("tr-TR")}); çizimi sadeleştirin`);
        const layers = [...new Set(contours.map((c) => c.layer))];
        const notes = [...r.warnings];
        const skipped = Object.entries(r.skipped).map(([k, v]) => `${k} ×${v}`);
        if (skipped.length) notes.push(`Kesilmeyen öğeler atlandı: ${skipped.join(", ")}`);
        const itemId = crypto.randomUUID();
        geometry[itemId] = contours;
        const name = f.name.replace(/\.dxf$/i, "");
        const qtyMatch = name.match(/(?:^|[\s_\-])(\d+)\s*(?:ad|adet|pcs|x)$/i) ?? name.match(/(?:^|[\s_\-])x\s*(\d+)$/i);
        newItems.push({
          id: itemId,
          name,
          qty: qtyMatch ? parseInt(qtyMatch[1], 10) : 1,
          excluded_layers: layers.filter((l) => NON_CUT_LAYER.test(l)),
          part_id: null,
          notes,
        });
      } catch (e) {
        errors.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    setBusy("");
    if (errors.length) setErr(errors.join(" · "));
    if (newItems.length) {
      update({ items: [...job!.items, ...newItems], geometry });
      setInfo(`${newItems.length} DXF eklendi.`);
    }
  }

  function autoMatch(parts: Part[], list: LaserItem[]) {
    return list.map((it) => {
      if (it.part_id && parts.some((p) => p.id === it.part_id)) return it;
      const m = parts.find((p) => normName(p.name) === normName(it.name));
      return { ...it, part_id: m?.id ?? null };
    });
  }

  async function chooseProject(pid: string) {
    if (!pid) return update({ project_id: null, items: job!.items.map((it) => ({ ...it, part_id: null })) });
    const { data, error } = await supabase().from("parts").select("*").eq("project_id", pid).order("position");
    if (error) return setErr(error.message);
    setProjParts(data as Part[]);
    update({ project_id: pid, items: autoMatch(data as Part[], job!.items) });
  }

  async function writeToProject() {
    const linked = job!.items.map((it, i) => ({ it, qi: q.items[i] })).filter((x) => x.it.part_id);
    if (!linked.length) return;
    if (!param) return setErr("Kesim parametresi yok; önce malzeme ve kalınlığı seçin.");
    const lines = linked.map(
      ({ it, qi }) =>
        `• ${projParts.find((p) => p.id === it.part_id)?.name}: Lazer ${fmtTL(qi.machinePiece)} + malzeme ${fmtTL(qi.materialPiece)} / adet`,
    );
    if (!confirm(`Şu parçaların lazer fiyatı, malzeme maliyeti ve ağırlık bilgisi güncellenecek:\n\n${lines.join("\n")}\n\nDevam edilsin mi?`)) return;
    setBusy("Projeye yazılıyor…");
    setErr("");
    const r2 = (n: number) => Math.round(n * 100) / 100;
    let ok = 0;
    for (const { it, qi } of linked) {
      const part = projParts.find((p) => p.id === it.part_id);
      if (!part) continue;
      const m = metrics.get(it.id)!;
      const methods: Method[] = [...(part.methods ?? [])];
      const li = methods.findIndex((x) => /lazer|laser/i.test(x.method));
      const laser: Method = {
        method: "Lazer",
        unit_price: r2(qi.machinePiece),
        currency: "TRY",
        lead_time: li >= 0 ? methods[li].lead_time : "",
        supplier: li >= 0 ? methods[li].supplier : "",
      };
      if (li >= 0) methods[li] = { ...methods[li], ...laser, method: methods[li].method };
      else methods.unshift(laser);
      const patch = {
        methods,
        shape: "sheet",
        dims: { t: job!.thickness, area: Math.round(m.netArea) },
        material_id: job!.material_id,
        material_text: material?.name ?? part.material_text,
        material_cost_auto: false,
        material_cost: r2(qi.materialPiece),
        raw_size: `${fmtNum(job!.thickness ?? 0)}x${Math.round(m.bbox.w)}x${Math.round(m.bbox.h)}`,
      };
      const { error } = await supabase().from("parts").update(patch).eq("id", part.id);
      if (error) {
        setErr(`${part.name}: ${error.message}`);
        break;
      }
      ok++;
    }
    setBusy("");
    if (ok) setInfo(`${ok} parça güncellendi.`);
  }

  const linkedCount = items.filter((it) => it.part_id).length;
  const plateSel = !customPlate && PLATE_SIZES.some(([w, h]) => w === plateW && h === plateH) ? `${plateW}x${plateH}` : "custom";

  return (
    <div
      className="space-y-4"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
      }}
    >
      {/* Başlık */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/lazer" className="text-[var(--muted)] hover:text-[var(--ink)]">← Lazer hesapları</Link>
        <input className="inp text-xl font-semibold !w-auto min-w-[260px] flex-1 max-w-xl" value={job.name} onChange={(e) => update({ name: e.target.value })} />
        <SaveBadge state={saver.state} error={saver.error} />
        <input ref={fileRef} type="file" accept=".dxf" multiple className="hidden" onChange={(e) => e.target.files && addFiles(e.target.files).finally(() => (e.target.value = ""))} />
        <button className="btn btn-primary ml-auto" onClick={() => fileRef.current?.click()} disabled={!!busy}>DXF ekle</button>
      </div>
      {err && <p className="card p-3 text-red-700">{err}</p>}
      {info && <p className="text-sm text-green-800">{info}</p>}
      {busy && <p className="text-sm text-[var(--muted)]">{busy}</p>}

      {/* Malzeme, kalınlık, plaka */}
      <div className="card p-4 space-y-3">
        <div className="grid gap-3 grid-cols-2 md:grid-cols-4 xl:grid-cols-6 items-end">
          <div className="col-span-2 md:col-span-1">
            <label className="lbl">Malzeme</label>
            <select className="inp inp-box" value={job.material_id ?? ""} onChange={(e) => update({ material_id: e.target.value || null })}>
              <option value="">Seçin…</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.laser_group ? ` (${m.laser_group})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="lbl">Kalınlık (mm)</label>
            <NumInput className="inp-box" value={job.thickness} onChange={(v) => update({ thickness: v })} />
          </div>
          <div>
            <label className="lbl">Plaka</label>
            <select
              className="inp inp-box"
              value={plateSel}
              onChange={(e) => {
                if (e.target.value === "custom") return setCustomPlate(true);
                setCustomPlate(false);
                const [w, h] = e.target.value.split("x").map(Number);
                update({ plate_w: w, plate_h: h });
              }}
            >
              {PLATE_SIZES.map(([w, h]) => (
                <option key={w} value={`${w}x${h}`}>{h} × {w} mm</option>
              ))}
              <option value="custom">Özel ölçü</option>
            </select>
          </div>
          {plateSel === "custom" && (
            <>
              <div>
                <label className="lbl">Plaka boyu (mm)</label>
                <NumInput className="inp-box" value={plateW} onChange={(v) => v && update({ plate_w: v })} />
              </div>
              <div>
                <label className="lbl">Plaka eni (mm)</label>
                <NumInput className="inp-box" value={plateH} onChange={(v) => v && update({ plate_h: v })} />
              </div>
            </>
          )}
          <div className="col-span-2 md:col-span-1">
            <button className="btn text-sm w-full justify-center" onClick={() => setShowSettings((v) => !v)}>
              {showSettings ? "Ayarları gizle" : "Ücret ve ayarlar"}
            </button>
          </div>
        </div>

        <div className="text-sm">
          {!material ? (
            <span className="text-amber-800">Malzeme seçin.</span>
          ) : !group ? (
            <span className="text-amber-800">
              {material.name} için lazer grubu yok. <Link className="underline" href="/malzemeler">Malzemeler</Link> ekranından Çelik / Paslanmaz / Alüminyum seçin.
            </span>
          ) : !job.thickness ? (
            <span className="text-amber-800">Kalınlığı girin.</span>
          ) : !param ? (
            <span className="text-amber-800">{group} için kesim hızı tablosu boş. <Link className="underline" href="/lazer/ayarlar">Ayarlar</Link></span>
          ) : (
            <span className="text-[var(--muted)]">
              {group} {fmtNum(job.thickness)} mm: kesim <b className="text-[var(--ink)]">{fmtNum(param.speed / 1000, 2)} m/dk</b>, delme{" "}
              <b className="text-[var(--ink)]">{fmtNum(param.pierce_s, 2)} sn</b>
              {param.gas ? `, ${param.gas}` : ""} · makine {fmtTL(settings.hourly_rate)}/saat · malzeme{" "}
              {kgPriceTRY ? `${fmtTL(kgPriceTRY)}/kg` : <span className="text-amber-800">kg fiyatı yok (Malzemeler)</span>}
              {param.note && <span className="block text-amber-800">{param.note}</span>}
            </span>
          )}
        </div>
        {showSettings && (
          <div className="border-t border-[var(--line)] pt-3">
            <LaserSettingsForm value={settings} onChange={updateSettings} />
          </div>
        )}
      </div>

      {/* Parçalar */}
      {items.length === 0 ? (
        <button
          className={`card w-full p-10 text-center border-dashed border-2 ${dragging ? "border-[var(--accent)] bg-[#f2f6fc]" : ""}`}
          onClick={() => fileRef.current?.click()}
        >
          <div className="font-medium">DXF dosyalarını buraya sürükleyin veya tıklayıp seçin</div>
          <div className="text-sm text-[var(--muted)] mt-1">
            Birden fazla dosya seçebilirsiniz. Dosya adı &quot;PARCA_4adet.dxf&quot; gibiyse adet otomatik alınır.
          </div>
        </button>
      ) : (
        <div className={`card overflow-x-auto ${dragging ? "ring-2 ring-[var(--accent)]" : ""}`}>
          <table className="w-full min-w-[1100px] text-[13px]">
            <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)]">
              <tr>
                <th className="px-3 py-2 w-16" />
                <th className="px-2 py-2">Parça / katmanlar</th>
                <th className="px-2 py-2 w-20 text-right">Adet</th>
                <th className="px-2 py-2 w-28 text-right">Ölçü (mm)</th>
                <th className="px-2 py-2 w-24 text-right">Kesim boyu</th>
                <th className="px-2 py-2 w-16 text-right">Delme</th>
                <th className="px-2 py-2 w-20 text-right">Net kg</th>
                <th className="px-2 py-2 w-24 text-right">Süre / adet</th>
                <th className="px-2 py-2 w-28 text-right">Fiyat / adet</th>
                <th className="px-2 py-2 w-28 text-right">Toplam</th>
                {job.project_id && <th className="px-2 py-2 w-48">Proje parçası</th>}
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => {
                const m = metrics.get(it.id)!;
                const qi = q.items[i];
                const sh = shapes.get(it.id)!;
                const warn = [...(it.notes ?? [])];
                if (m.openCount) warn.push(`${m.openCount} kontur kapanmıyor (çizimde boşluk olabilir)`);
                if (m.outerCount > 1) warn.push(`DXF'te ${m.outerCount} ayrı parça var; tek parça gibi yerleştirildi`);
                const unplaced = nestRes.unplaced.find((u) => u.item === i);
                if (unplaced) warn.push(`${unplaced.count} adet plakaya sığmıyor`);
                return (
                  <tr key={it.id} className="border-b border-[var(--line)] last:border-0 align-top">
                    <td className="px-3 py-2">{sh.w > 0 ? <Thumb d={sh.d} w={sh.w} h={sh.h} /> : null}</td>
                    <td className="px-2 py-1.5">
                      <input className="inp font-medium" value={it.name} onChange={(e) => updateItem(it.id, { name: e.target.value })} />
                      <div className="flex flex-wrap gap-1 mt-1 px-1">
                        {Object.entries(m.layers).map(([layer, len]) => {
                          const off = it.excluded_layers.includes(layer);
                          return (
                            <button
                              key={layer}
                              title={off ? "Kesilmiyor; tıkla, kesime ekle" : "Kesiliyor; tıkla, hariç tut"}
                              className={`rounded px-1.5 py-0.5 text-[11px] border ${off ? "line-through text-[var(--muted)] border-dashed border-gray-300" : "border-[#c9d7ef] bg-[#f2f6fc] text-[var(--accent)]"}`}
                              onClick={() =>
                                updateItem(it.id, {
                                  excluded_layers: off ? it.excluded_layers.filter((l) => l !== layer) : [...it.excluded_layers, layer],
                                })
                              }
                            >
                              {layer} · {fmtNum(len / 1000, 2)} m
                            </button>
                          );
                        })}
                      </div>
                      {warn.length > 0 && <div className="text-[11px] text-amber-800 mt-1 px-1">{warn.join(" · ")}</div>}
                    </td>
                    <td className="px-1 py-1.5"><NumInput value={it.qty} onChange={(v) => updateItem(it.id, { qty: Math.max(0, Math.round(v ?? 0)) })} /></td>
                    <td className="px-2 py-2 num">{Math.round(m.bbox.w)} × {Math.round(m.bbox.h)}</td>
                    <td className="px-2 py-2 num">{fmtNum(m.cutLength / 1000, 2)} m</td>
                    <td className="px-2 py-2 num">{m.pierces}</td>
                    <td className="px-2 py-2 num">{job.thickness && material?.density ? fmtNum(qi.netKg, 3) : "–"}</td>
                    <td className="px-2 py-2 num" title={param ? `Kesim ${fmtMin(qi.time.cutMin)}, delme ${fmtMin(qi.time.pierceMin)}, boşta ${fmtMin(qi.time.rapidMin)}` : ""}>
                      {param ? fmtMin(qi.time.totalMin) : "–"}
                    </td>
                    <td className="px-2 py-2 num" title={`Lazer ${fmtTL(qi.machinePiece)} + malzeme ${fmtTL(qi.materialPiece)}`}>
                      {param ? fmtTL(qi.piecePrice) : "–"}
                    </td>
                    <td className="px-2 py-2 num font-medium">{param ? fmtTL(qi.total) : "–"}</td>
                    {job.project_id && (
                      <td className="px-1 py-1.5">
                        <select
                          className={`inp ${it.part_id ? "" : "text-[var(--muted)]"}`}
                          value={it.part_id ?? ""}
                          onChange={(e) => updateItem(it.id, { part_id: e.target.value || null })}
                        >
                          <option value="">Bağlı değil</option>
                          {[...projParts]
                            .sort((a, b) => Number(b.methods?.some((x) => /lazer/i.test(x.method))) - Number(a.methods?.some((x) => /lazer/i.test(x.method))))
                            .map((p) => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                        </select>
                      </td>
                    )}
                    <td className="py-2">
                      <button className="text-[var(--muted)] hover:text-red-700 px-1" title="Kaldır" onClick={() => removeItem(it)}>×</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {items.length > 0 && (
        <>
          {/* Özet */}
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
            <Stat label="Plaka" value={`${nestRes.plates.length} adet`} sub={`${plateH} × ${plateW} mm · ${fmtNum(q.plateKg, 1)} kg/plaka`} />
            <Stat label="Doluluk" value={`%${fmtNum(q.utilization * 100, 1)}`} sub={`${pieces} parça · net ${fmtNum(q.netKg, 2)} kg`} />
            <Stat label="Toplam süre" value={param ? fmtMin(q.totalMin) : "–"} sub={param ? `Kesim ${fmtMin(q.cutMin)} + yükleme ${fmtMin(q.loadMin)}` : ""} />
            <Stat label="Lazer (makine)" value={param ? fmtTL(q.machineCost) : "–"} sub={settings.setup_fee ? `+ hazırlık ${fmtTL(settings.setup_fee)}` : undefined} />
            <Stat label="Malzeme" value={fmtTL(q.materialCost)} sub={settings.material_mode === "plate" ? "Tam plaka" : `Net + %${fmtNum(settings.fire_pct)} fire`} warn={!kgPriceTRY} />
            <Stat label="Toplam (KDV hariç)" value={param ? fmtTL(q.total) : "–"} />
            <Stat label={`KDV %${VAT} dahil`} value={param ? fmtTL(q.total * (1 + VAT / 100)) : "–"} strong />
          </div>
          {nestRes.unplaced.length > 0 && (
            <p className="text-sm text-red-700">
              Bazı parçalar plakaya sığmıyor ve hesaba girmedi; daha büyük plaka seçin veya kenar payını düşürün.
            </p>
          )}

          {/* Plakalar */}
          <div className="space-y-2">
            <h2 className="font-semibold">Plakaya yerleşim</h2>
            <p className="text-xs text-[var(--muted)]">
              Parçalar dış sınır kutularına göre yerleştirilir (iç içe geçirme yok); gerçek yerleşim genelde biraz daha az plaka kullanır.
            </p>
            <div className="grid gap-3 lg:grid-cols-2">
              {plateGroups.slice(0, 8).map((g, gi) => (
                <div key={gi} className="card p-2">
                  <div className="text-xs text-[var(--muted)] mb-1 flex justify-between">
                    <span>
                      Plaka {plateGroups.slice(0, gi).reduce((a, x) => a + x.count, 0) + 1}
                      {g.count > 1 ? `–${plateGroups.slice(0, gi + 1).reduce((a, x) => a + x.count, 0)} (aynı yerleşim ×${g.count})` : ""}
                    </span>
                    <span>{g.placements.length} parça</span>
                  </div>
                  <PlateSvg W={plateW} H={plateH} margin={settings.margin} placements={g.placements} shapes={plateShapes} />
                </div>
              ))}
            </div>
            {plateGroups.length > 8 && <p className="text-sm text-[var(--muted)]">… ve {plateGroups.length - 8} farklı yerleşim daha</p>}
          </div>

          {/* Projeye yaz */}
          <div className="card p-4 space-y-2">
            <h2 className="font-semibold">Projedeki parçalara yaz</h2>
            <p className="text-sm text-[var(--muted)]">
              Proje seçin; DXF adları parça adlarıyla otomatik eşleşir, gerekirse tablodan değiştirin. Yazınca parçanın
              &quot;Lazer&quot; yöntemine adet başı kesim ücreti, malzeme maliyetine adet başı malzeme (fire dahil), ölçüsüne kalınlık ve net alan girilir.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select className="inp inp-box !w-72" value={job.project_id ?? ""} onChange={(e) => chooseProject(e.target.value)}>
                <option value="">Proje seçin…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <button className="btn btn-primary" disabled={!linkedCount || !param || !!busy} onClick={writeToProject}>
                {linkedCount} parçaya yaz
              </button>
              {job.project_id && (
                <Link className="text-sm text-[var(--accent)] underline" href={`/projeler/${job.project_id}`}>Projeyi aç</Link>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, strong, warn }: { label: string; value: string; sub?: string; strong?: boolean; warn?: boolean }) {
  return (
    <div className={`card p-3 ${warn ? "border-amber-300" : ""}`}>
      <span className="lbl">{label}</span>
      <div className={`num text-left ${strong ? "text-lg font-semibold text-[var(--accent)]" : "text-base font-medium"} ${warn ? "text-amber-800" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-[var(--muted)] mt-0.5">{sub}</div>}
    </div>
  );
}
