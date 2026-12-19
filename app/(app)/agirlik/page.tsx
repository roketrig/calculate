"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { fmtNum, fmtTL, LENGTH_KEY, PRICE_UNITS, toTRY, type Material } from "@/lib/calc";
import { insertParts } from "@/lib/insertParts";
import { useFx } from "@/lib/useFx";
import {
  CALC_BY_KEY,
  CALC_SHAPES,
  calcWeightLine,
  EXTRA_DENSITIES,
  lineName,
  lineProblem,
  STANDARD,
  weightToPart,
  type WeightLine,
} from "@/lib/weight";
import NumInput from "@/components/NumInput";
import ShapeDiagram from "@/components/ShapeDiagram";

const STORE = "agirlik-listesi";
const START: WeightLine = { key: "form", calc: "sac", dims: {}, standard: null, material: "ST37", density: 7.85, qty: 1, price: null, unit: 3 };

export default function WeightPage() {
  const router = useRouter();
  const { fx } = useFx();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [projectId, setProjectId] = useState("");
  const [form, setForm] = useState<WeightLine>(START);
  const [series, setSeries] = useState("NPU");
  const [meters, setMeters] = useState(false); // boy birimi: m / mm
  const [list, setList] = useState<WeightLine[]>([]);
  const [ready, setReady] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "[]") as WeightLine[];
      setList(saved.filter((l) => CALC_BY_KEY.has(l.calc)));
    } catch {}
    setReady(true);
    (async () => {
      const sb = supabase();
      const [m, p] = await Promise.all([
        sb.from("materials").select("*").order("name"),
        sb.from("projects").select("id,name").order("updated_at", { ascending: false }),
      ]);
      if (m.error || p.error) return setErr((m.error ?? p.error)!.message);
      const ms = (m.data as Material[]).filter((x) => x.density > 0);
      setMaterials(ms);
      setProjects(p.data);
      const first = ms.find((x) => x.name === START.material) ?? ms[0];
      if (first) setForm((f) => (f.material === START.material ? { ...f, material: first.name, density: first.density } : f));
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(list));
    } catch {}
  }, [list, ready]);

  const def = CALC_BY_KEY.get(form.calc)!;
  const lengthKey = form.calc === "sac" ? null : LENGTH_KEY[def.shape];
  const set = (p: Partial<WeightLine>) => setForm((f) => ({ ...f, ...p }));
  const setDim = (k: string, v: number | null) => setForm((f) => ({ ...f, dims: { ...f.dims, [k]: v } }));
  const extras = EXTRA_DENSITIES.filter(([n]) => !materials.some((m) => m.name === n));

  function pickMaterial(name: string) {
    const density = materials.find((m) => m.name === name)?.density ?? extras.find(([n]) => n === name)?.[1] ?? null;
    set({ material: name, density });
  }

  const problem = lineProblem(form);
  const result = useMemo(() => (problem ? null : calcWeightLine(form, materials, fx)), [form, problem, materials, fx]);
  const mat = materials.find((m) => m.name === form.material);
  const kgPrice = mat?.price_per_kg ? toTRY(mat.price_per_kg, mat.currency, fx) : null;

  const rows = useMemo(() => list.map((l) => ({ line: l, c: calcWeightLine(l, materials, fx) })), [list, materials, fx]);
  const totalKg = rows.reduce((a, r) => a + (r.c.totalWeightKg ?? 0), 0);
  const totalTL = rows.reduce((a, r) => a + r.c.total, 0);
  const badQty = list.some((l) => !(l.qty && l.qty > 0));

  function add(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (problem) return;
    setList((l) => [...l, { ...form, key: crypto.randomUUID() }]);
    setTried(false);
  }

  async function sendToProject() {
    if (busy || !projectId || !list.length || badQty) return;
    setBusy(true);
    setErr("");
    const error = await insertParts(projectId, list.map((l) => weightToPart(l, materials)));
    if (error) {
      setBusy(false);
      return setErr(error);
    }
    localStorage.removeItem(STORE);
    router.push(`/projeler/${projectId}`);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Ağırlık hesaplama</h1>
      {err && <p role="alert" className="card p-3 text-red-700">{err}</p>}

      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-11">
        {CALC_SHAPES.map((s) => (
          <button
            key={s.key}
            aria-pressed={form.calc === s.key}
            onClick={() => {
              // Sacda metre fiyatı olmaz
              set({ calc: s.key, unit: s.key === "sac" && form.unit === 2 ? 3 : form.unit });
              setTried(false);
            }}
            className={`card px-2 py-2.5 flex xl:flex-col items-center gap-2 xl:gap-1 text-sm cursor-pointer ${form.calc === s.key ? "!border-[var(--accent)] !bg-[#e8eef8] text-[var(--accent)] font-medium" : "hover:bg-gray-50"}`}
          >
            <ShapeDiagram shape={s.key} small />
            {s.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 items-start lg:grid-cols-2 xl:grid-cols-[340px_360px_minmax(0,1fr)]">
        {/* Çizim ve sonuç */}
        <div className="card p-4 space-y-3">
          <h2 className="font-semibold">{def.label}</h2>
          <ShapeDiagram shape={form.calc} dims={form.dims} />
          <div className="border-t border-[var(--line)] pt-3" aria-live="polite">
            <span className="lbl">Toplam ağırlık{form.qty && form.qty !== 1 ? ` (${fmtNum(form.qty)} adet)` : ""}</span>
            <div className="text-3xl font-semibold tabular-nums">{result ? `${fmtNum(result.totalWeightKg, 3)} kg` : "–"}</div>
            {result && (
              <div className="mt-2 text-sm grid grid-cols-[auto_1fr] gap-x-3">
                <span className="text-[var(--muted)]">1 adet</span>
                <span className="num">{fmtNum(result.weightKg, 3)} kg</span>
                {lengthKey && form.dims[lengthKey] ? (
                  <>
                    <span className="text-[var(--muted)]">1 metre</span>
                    <span className="num">{fmtNum((result.weightKg! * 1000) / form.dims[lengthKey]!, 3)} kg</span>
                  </>
                ) : null}
                <span className="text-[var(--muted)]">Malzeme tutarı (KDV hariç)</span>
                <span className="num">{result.total ? fmtTL(result.total) : "fiyat yok"}</span>
              </div>
            )}
          </div>
        </div>

        {/* Ölçüler */}
        <form className="card p-4 space-y-3" onSubmit={add}>
          <h2 className="font-semibold">Ölçüler</h2>
          {form.calc === "standart" && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="lbl">Seri</span>
                <select
                  className="inp inp-box"
                  value={series}
                  onChange={(e) => {
                    setSeries(e.target.value);
                    set({ standard: null });
                  }}
                >
                  {[...STANDARD.keys()].map((k) => <option key={k}>{k}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="lbl">Profil</span>
                <select className="inp inp-box" value={form.standard ?? ""} onChange={(e) => set({ standard: e.target.value || null })}>
                  <option value="">Seçin</option>
                  {STANDARD.get(series)!.map((i) => (
                    <option key={i.id} value={i.id}>{i.name} ({fmtNum(i.dims.kgm)} kg/m)</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {def.fields.map((f) => {
              const isLength = f.key === lengthKey;
              const k = isLength && meters ? 1000 : 1;
              const v = form.dims[f.key] ?? null;
              return (
                <div key={form.calc + f.key} className={isLength ? "col-span-2" : ""}>
                  <label className="lbl" htmlFor={`olcu-${f.key}`}>
                    {f.label}{isLength ? "" : " mm"}
                  </label>
                  <div className="flex gap-2">
                    <NumInput
                      id={`olcu-${f.key}`}
                      className="inp-box"
                      placeholder={f.optional ? "isteğe bağlı" : undefined}
                      value={v === null ? null : Number((v / k).toFixed(6))}
                      onChange={(x) => setDim(f.key, x === null ? null : x * k)}
                    />
                    {isLength && (
                      <select className="inp inp-box !w-24" aria-label="Boy birimi" value={meters ? "m" : "mm"} onChange={(e) => setMeters(e.target.value === "m")}>
                        <option value="mm">mm</option>
                        <option value="m">metre</option>
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <label className="block">
              <span className="lbl">Malzeme</span>
              <select className="inp inp-box" value={form.material} onChange={(e) => pickMaterial(e.target.value)}>
                {!materials.some((m) => m.name === form.material) && !extras.some(([n]) => n === form.material) && <option>{form.material}</option>}
                {materials.length > 0 && (
                  <optgroup label="Malzemelerim">
                    {materials.map((m) => <option key={m.id}>{m.name}</option>)}
                  </optgroup>
                )}
                <optgroup label="Diğer">
                  {extras.map(([n]) => <option key={n}>{n}</option>)}
                </optgroup>
              </select>
            </label>
            <label className="block">
              <span className="lbl">Yoğunluk g/cm³</span>
              <NumInput className="inp-box" value={form.density} onChange={(v) => set({ density: v })} />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="lbl">Adet</span>
              <NumInput className="inp-box" value={form.qty} onChange={(v) => set({ qty: v })} />
            </label>
            <label className="block">
              <span className="lbl">Birim fiyat (₺)</span>
              <NumInput className="inp-box" value={form.price} placeholder={kgPrice && form.unit === 3 ? fmtNum(kgPrice) : ""} onChange={(v) => set({ price: v })} />
            </label>
            <label className="block">
              <span className="lbl">Fiyat birimi</span>
              <select className="inp inp-box" value={form.unit} onChange={(e) => set({ unit: Number(e.target.value) })}>
                {PRICE_UNITS.filter((u) => u.code !== 2 || form.calc !== "sac").map((u) => (
                  <option key={u.code} value={u.code}>{u.label}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-[var(--muted)]">
            {form.price ? "" : kgPrice ? `Fiyat boşsa Malzemeler'deki ${fmtTL(kgPrice)}/kg kullanılır.` : "Fiyat isteğe bağlı."}
          </p>
          {problem && (tried || problem.startsWith("Bu")) && <p role="alert" className="text-sm text-red-700">{problem}</p>}
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary flex-1 justify-center">Listeye ekle</button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                set({ dims: {}, standard: null, qty: 1, price: null });
                setTried(false);
              }}
            >
              Temizle
            </button>
          </div>
        </form>

        {/* Liste */}
        <section className="card lg:col-span-2 xl:col-span-1 min-w-0" aria-label="Hesaplamalarım">
          <div className="p-3 border-b border-[var(--line)] flex items-center">
            <h2 className="font-semibold">Hesaplamalarım ({list.length})</h2>
            {list.length > 0 && (
              <button className="ml-auto text-xs text-[var(--muted)] hover:underline" onClick={() => confirm("Listedeki tüm hesaplar silinsin mi?") && setList([])}>
                Tümünü sil
              </button>
            )}
          </div>
          {list.length === 0 ? (
            <p className="p-4 text-sm text-[var(--muted)]">Ölçüleri yazıp Enter&apos;a basın; hesaplar burada birikir ve toplanır.</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-[13px]">
                  <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)]">
                    <tr>
                      <th className="px-3 py-2">Ürün</th>
                      <th className="px-2 py-2 w-20 text-right">Adet</th>
                      <th className="px-2 py-2 text-right">kg/adet</th>
                      <th className="px-2 py-2 text-right">Toplam kg</th>
                      <th className="px-2 py-2 text-right">Tutar</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ line, c }) => (
                      <tr key={line.key} className="border-b border-[var(--line)]">
                        <td className="px-3 py-1.5">
                          <span className="font-medium">{lineName(line)}</span>
                          <span className="block text-xs text-[var(--muted)]">{line.material}</span>
                        </td>
                        <td className="px-1">
                          <NumInput
                            className="inp-box"
                            aria-label={`${lineName(line)} adet`}
                            value={line.qty}
                            onChange={(v) => setList((ls) => ls.map((x) => (x.key === line.key ? { ...x, qty: v } : x)))}
                          />
                        </td>
                        <td className="px-2 num">{fmtNum(c.weightKg, 3)}</td>
                        <td className="px-2 num font-medium">{fmtNum(c.totalWeightKg, 2)}</td>
                        <td className="px-2 num whitespace-nowrap">{c.total ? fmtTL(c.total) : "–"}</td>
                        <td>
                          <button
                            className="text-[var(--muted)] hover:text-red-700 px-2"
                            aria-label={`${lineName(line)} sil`}
                            onClick={() => setList((ls) => ls.filter((x) => x.key !== line.key))}
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="p-3 space-y-3">
                <div className="flex justify-between font-semibold">
                  <span>Toplam</span>
                  <span className="num">{fmtNum(totalKg, 2)} kg{totalTL ? ` · ${fmtTL(totalTL)}` : ""}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select className="inp inp-box !w-auto flex-1 min-w-40" aria-label="Proje" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                    <option value="">Proje seçin</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button className="btn btn-primary" disabled={!projectId || busy || badQty} onClick={sendToProject}>
                    {busy ? "Ekleniyor…" : "Projeye ekle"}
                  </button>
                </div>
                {badQty && <p className="text-xs text-red-700">Adet 0&apos;dan büyük olmalı.</p>}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
