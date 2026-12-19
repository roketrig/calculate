"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { savesSettled, useSaver } from "@/lib/useSaver";
import SaveBadge from "@/components/SaveBadge";

/** Katalog: bir projenin parçaları burada düzenlenir ve yeni ürünler buradan seçilir */
export default function CatalogLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const path = usePathname();
  const router = useRouter();
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [err, setErr] = useState("");
  const saver = useSaver("projects");

  useEffect(() => {
    (async () => {
      await savesSettled();
      const { data, error } = await supabase().from("projects").select("id,name").order("updated_at", { ascending: false });
      if (error) setErr(error.message);
      else setProjects(data);
    })();
  }, []);

  const project = projects.find((p) => p.id === id);
  const base = `/projeler/${id}/katalog`;
  const tab = (href: string, label: string) => (
    <Link
      href={href}
      aria-current={path === href ? "page" : undefined}
      className={`px-4 py-2 border-b-2 -mb-px ${path === href ? "border-[var(--accent)] text-[var(--accent)] font-medium" : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Katalog</h1>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-[var(--muted)]">Proje</span>
          <select className="inp inp-box !w-56" value={id} onChange={(e) => router.push(`/projeler/${e.target.value}/katalog`)}>
            {!project && <option value={id}>…</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-[var(--muted)]">Proje adı</span>
          <input
            className="inp inp-box !w-64"
            value={project?.name ?? ""}
            disabled={!project}
            onChange={(e) => {
              const name = e.target.value;
              setProjects((ps) => ps.map((p) => (p.id === id ? { ...p, name } : p)));
              saver.schedule(id, { name });
            }}
          />
        </label>
        <SaveBadge state={saver.state} error={saver.error} />
        <Link className="btn ml-auto" href={`/projeler/${id}`}>Projeye dön</Link>
      </div>
      {err && <p role="alert" className="card p-3 text-red-700">{err}</p>}
      <nav className="flex gap-1 border-b border-[var(--line)]" aria-label="Katalog bölümleri">
        {tab(base, "Parçaları düzenle")}
        {tab(`${base}/urun`, "Ürün ekle")}
      </nav>
      {children}
    </div>
  );
}
