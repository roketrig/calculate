import type { GroupKey } from "@/lib/catalog";

/** Ürün grubunun kesit çizimi */
export default function GroupIcon({ group }: { group: GroupKey }) {
  const d: Record<GroupKey, React.ReactNode> = {
    kutu: <><rect x="6" y="6" width="28" height="28" rx="3" /><rect x="11" y="11" width="18" height="18" rx="1.5" /></>,
    boru: <><circle cx="20" cy="20" r="14" /><circle cx="20" cy="20" r="9.5" /></>,
    ozel: <><rect x="4" y="11" width="32" height="18" rx="9" /><rect x="8" y="15" width="24" height="10" rx="5" /></>,
    sac: <><path d="M4 22 18 10h18L22 22Z" /><path d="M4 22v4h18l14-12v-4M22 22v4" /></>,
    dolu: <><circle cx="13" cy="14" r="8" /><rect x="22" y="22" width="13" height="13" /><path d="M24 8h12v6H24zM5 27h12v7H5z" /></>,
    hadde: <><path d="M5 6h5v23h11v5H5z" /><path d="M24 6h12v4h-4v20h4v4H24v-4h4V10h-4z" /></>,
    baglanti: <><path d="m13 5 7 4v8l-7 4-7-4V9z" /><circle cx="13" cy="13" r="3.5" /><path d="M24 12h11v5H24zM27 17h5v18h-5zM27 22h5M27 26h5M27 30h5" /></>,
  };
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
      {d[group]}
    </svg>
  );
}
