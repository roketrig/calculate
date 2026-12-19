"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

/** Menüdeki Katalog: en son değişen projenin kataloğunu açar (proje sayfanın üstünden değiştirilebilir) */
export default function CatalogEntry() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase().from("projects").select("id").order("updated_at", { ascending: false }).limit(1);
      if (error) setMsg(error.message);
      else if (data.length) router.replace(`/projeler/${data[0].id}/katalog`);
      else setEmpty(true);
    })();
  }, [router]);
  if (empty)
    return (
      <p className="card p-4">
        Katalog bir projeye bağlı çalışır. Önce <Link className="text-[var(--accent)] underline" href="/">Projeler</Link> sayfasından bir proje oluşturun.
      </p>
    );
  return <p className={msg ? "card p-3 text-red-700" : "text-[var(--muted)]"}>{msg ?? "Yükleniyor…"}</p>;
}
