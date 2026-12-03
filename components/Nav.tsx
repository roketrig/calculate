"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { useFx } from "@/lib/useFx";
import { fmtNum } from "@/lib/calc";

const LINKS = [
  { href: "/", label: "Projeler" },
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
      <div className="max-w-[1600px] mx-auto px-4 h-12 flex items-center gap-1">
        <span className="font-semibold mr-4">Maliyet Hesap</span>
        {LINKS.map((l) => {
          const active = l.href === "/" ? path === "/" || path.startsWith("/projeler") : path.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`px-3 py-1.5 rounded-md ${active ? "bg-[#e8eef8] text-[var(--accent)] font-medium" : "hover:bg-gray-100"}`}
            >
              {l.label}
            </Link>
          );
        })}
        <div className="ml-auto flex items-center gap-4 text-xs text-[var(--muted)]">
          {fx ? (
            <span title={`${fx.source ?? "TCMB"} döviz satış, ${fx.date ?? ""}`}>
              USD {fmtNum(fx.USD, 4)} · EUR {fmtNum(fx.EUR, 4)}
            </span>
          ) : error ? (
            <span className="text-amber-700" title={error}>Kur alınamadı</span>
          ) : (
            <span>Kur yükleniyor…</span>
          )}
          <button className="btn !py-1 !px-2 text-xs" onClick={signOut}>Çıkış</button>
        </div>
      </div>
    </header>
  );
}
