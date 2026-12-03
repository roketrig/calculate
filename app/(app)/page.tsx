"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { matchMaterial, type Material } from "@/lib/calc";
import { parseWorkbook, type ImportResult } from "@/lib/excel-import";

type ProjectRow = { id: string; name: string; updated_at: string; parts: { count: number }[] };
type Preview = { fileName: string; result: ImportResult; unmatched: string[] };

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRow[] | null>(null);
  const [err, setErr] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [replaceStock, setReplaceStock] = useState(true);
  const [busy, setBusy] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    const { data, error } = await supabase()
      .from("projects")
      .select("id,name,updated_at,parts(count)")
      .order("updated_at", { ascending: false });
    if (error) setErr(error.message);
    else setProjects(data as ProjectRow[]);
  }
  useEffect(() => {
    load();
  }, []);

  async function createEmpty() {
    const name = prompt("Proje adı:");
    if (!name?.trim()) return;
    const { data, error } = await supabase().from("projects").insert({ name: name.trim() }).select("id").single();
    if (error) return setErr(error.message);
    router.push(`/projeler/${data.id}`);
  }

  async function remove(p: ProjectRow) {
    if (!confirm(`"${p.name}" projesi ve tüm parçaları silinsin mi? Bu işlem geri alınamaz.`)) return;
    const { error } = await supabase().from("projects").delete().eq("id", p.id);
    if (error) setErr(error.message);
    else load();
  }

  async function onFile(file: File) {
    setErr("");
    setBusy("Excel okunuyor…");
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const result = parseWorkbook(wb);
      const { data: mats } = await supabase().from("materials").select("*");
      const unmatched = [
        ...new Set(
          result.parts
            .map((p) => p.material_text)
            .filter((t): t is string => !!t && !matchMaterial(t, (mats ?? []) as Material[])),
        ),
      ];
      setPreview({ fileName: file.name, result, unmatched });
    } catch (e) {
      setErr(`Excel okunamadı: ${(e as Error).message}`);
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function confirmImport() {
    if (!preview) return;
    const sb = supabase();
    setErr("");
    try {
      setBusy("Malzemeler eşleştiriliyor…");
      if (preview.unmatched.length) {
        const { error } = await sb
          .from("materials")
          .insert(preview.unmatched.map((n) => ({ name: n, aliases: [n], density: 0 })));
        if (error) throw error;
      }
      const { data: mats, error: mErr } = await sb.from("materials").select("*");
      if (mErr) throw mErr;

      setBusy("Proje oluşturuluyor…");
      const name = preview.fileName.replace(/\.xlsx?$/i, "").replace(/_/g, " ");
      const { data: proj, error: pErr } = await sb.from("projects").insert({ name }).select("id").single();
      if (pErr) throw pErr;

      const rows = preview.result.parts.map((p) => ({
        ...p,
        project_id: proj.id,
        material_id: matchMaterial(p.material_text, mats as Material[])?.id ?? null,
      }));
      for (let i = 0; i < rows.length; i += 200) {
        setBusy(`Parçalar yazılıyor… ${Math.min(i + 200, rows.length)}/${rows.length}`);
        const { error } = await sb.from("parts").insert(rows.slice(i, i + 200));
        if (error) throw error;
      }

      if (replaceStock && preview.result.stock.length) {
        setBusy("Stok listesi yazılıyor…");
        const { error: dErr } = await sb.from("stock_items").delete().not("id", "is", null);
        if (dErr) throw dErr;
        const { error } = await sb.from("stock_items").insert(preview.result.stock);
        if (error) throw error;
      }
      router.push(`/projeler/${proj.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy("");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold mr-auto">Projeler</h1>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={!!busy}>
          Excel&apos;den içe aktar
        </button>
        <button className="btn btn-primary" onClick={createEmpty}>Yeni proje</button>
      </div>

      {err && <p className="card p-3 text-red-700 border-red-200">{err}</p>}
      {busy && <p className="text-[var(--muted)]">{busy}</p>}

      {preview && (
        <div className="card p-4 space-y-3">
          <h2 className="font-semibold">İçe aktarma önizlemesi: {preview.fileName}</h2>
          <ul className="text-sm space-y-1">
            <li><b>{preview.result.parts.length}</b> parça</li>
            <li>
              <b>{preview.result.parts.filter((p) => p.shape !== "none").length}</b> parçada ham ölçüden şekil
              çıkarıldı (kg otomatik hesaplanacak)
            </li>
            <li><b>{preview.result.stock.length}</b> stok kalemi (Sayfa2)</li>
            {preview.unmatched.length > 0 && (
              <li className="text-amber-800">
                Tanımlı olmayan malzemeler yeni kayıt olarak eklenecek (yoğunluğu sonra girin):{" "}
                {preview.unmatched.join(", ")}
              </li>
            )}
            {preview.result.warnings.map((w) => (
              <li key={w} className="text-amber-800">{w}</li>
            ))}
          </ul>
          {preview.result.stock.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={replaceStock} onChange={(e) => setReplaceStock(e.target.checked)} />
              Stok listesini bu dosyadakiyle değiştir
            </label>
          )}
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={confirmImport} disabled={!!busy}>İçe aktar</button>
            <button className="btn" onClick={() => setPreview(null)} disabled={!!busy}>Vazgeç</button>
          </div>
        </div>
      )}

      <div className="card divide-y divide-[var(--line)]">
        {projects === null && !err && <p className="p-4 text-[var(--muted)]">Yükleniyor…</p>}
        {projects?.length === 0 && (
          <p className="p-4 text-[var(--muted)]">
            Henüz proje yok. Mevcut Excel listenizi içe aktararak başlayabilirsiniz.
          </p>
        )}
        {projects?.map((p) => (
          <div key={p.id} className="flex items-center gap-4 px-4 py-3 hover:bg-gray-50">
            <Link href={`/projeler/${p.id}`} className="font-medium text-[var(--accent)] mr-auto">
              {p.name}
            </Link>
            <span className="text-sm text-[var(--muted)]">{p.parts?.[0]?.count ?? 0} parça</span>
            <span className="text-sm text-[var(--muted)] w-36 text-right">
              {new Date(p.updated_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}
            </span>
            <button className="btn btn-danger !py-1 !px-2 text-xs" onClick={() => remove(p)}>Sil</button>
          </div>
        ))}
      </div>
    </div>
  );
}
