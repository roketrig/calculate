import { Suspense } from "react";
import PartsEditor from "@/components/PartsEditor";

export default function CatalogEditPage() {
  return (
    <Suspense fallback={<p className="text-[var(--muted)]">Yükleniyor…</p>}>
      <PartsEditor />
    </Suspense>
  );
}
