"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { useFx } from "@/lib/useFx";
import { fmtNum } from "@/lib/calc";

const LINKS = [
  { href: "/", label: "Projeler" },
  { href: "/katalog", label: "Katalog" },
  { href: "/agirlik", label: "Ağırlık" },
  { href: "/lazer", label: "Lazer" },
  { href: "/malzemeler", label: "Malzemeler" },
  { href: "/stok", label: "Stok" },
];

export default function Nav() {
  const path = usePathname();
  const { fx, error } = useFx();

  async function signOut() {
    await supabase().auth.signOut();
    window.location.href = "/login";
  }

  return (
    <header className="bg-white border-b border-[var(--line)]">
      <div className="max-w-[1600px] mx-auto px-4 h-16 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
        <Link href="/" className="text-xl font-bold tracking-tight mr-6">Calculate</Link>
        {LINKS.map((l) => {
          const inCatalog = path.startsWith("/katalog") || /^\/projeler\/[^/]+\/katalog/.test(path);
          const active =
            l.href === "/katalog" ? inCatalog : l.href === "/" ? path === "/" || (path.startsWith("/projeler") && !inCatalog) : path.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`px-4 py-2 rounded-lg text-base ${active ? "bg-[#e8eef8] text-[var(--accent)] font-medium" : "hover:bg-gray-100"}`}
            >
              {l.label}
            </Link>
          );
        })}
        <div className="ml-auto pl-4 flex items-center gap-4 text-sm text-[var(--muted)]">
          {fx ? (
            <span title={`${fx.source ?? "TCMB"} döviz satış, ${fx.date ?? ""}`}>
              USD {fmtNum(fx.USD, 4)} · EUR {fmtNum(fx.EUR, 4)}
            </span>
          ) : error ? (
            <span className="text-amber-700" title={error}>Kur alınamadı</span>
          ) : (
            <span>Kur yükleniyor…</span>
          )}
          <button className="btn text-sm" onClick={signOut}>Çıkış</button>
        </div>
      </div>
    </header>
  );
}
