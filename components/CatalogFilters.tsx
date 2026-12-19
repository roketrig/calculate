"use client";

import { useState } from "react";
import { FACETS, type FacetKey, type Filters, type facetOptions } from "@/lib/catalog";

type FacetData = ReturnType<typeof facetOptions>[number];

const SHOWN = 10;
const QUALITY: Record<string, string> = { HR: "HR (sıcak haddelenmiş)", CR: "CR (soğuk haddelenmiş)" };
const show = (key: FacetKey, v: string) =>
  key === "quality" ? (QUALITY[v] ?? v) : key === "thickness" ? v.replace(".", ",") : v;

export default function CatalogFilters({
  facets,
  filters,
  onChange,
}: {
  facets: FacetData[];
  filters: Filters;
  onChange: (f: Filters) => void;
}) {
  const active = FACETS.flatMap(({ key }) => (filters[key] ?? []).map((v) => ({ key, v })));
  const toggle = (key: FacetKey, v: string) => {
    const cur = filters[key] ?? [];
    onChange({ ...filters, [key]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] });
  };

  return (
    <div className="card divide-y divide-[var(--line)]">
      <div className="p-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Filtreler</h2>
          {active.length > 0 && (
            <button className="text-xs text-[var(--accent)] hover:underline" onClick={() => onChange({})}>Temizle</button>
          )}
        </div>
        {active.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {active.map(({ key, v }) => (
              <button
                key={key + v}
                className="rounded-full bg-[#e8eef8] text-[var(--accent)] text-xs px-2 py-0.5"
                onClick={() => toggle(key, v)}
                aria-label={`${show(key, v)} filtresini kaldır`}
              >
                {show(key, v)} ×
              </button>
            ))}
          </div>
        )}
      </div>
      {facets.map((f) => (
        <Facet key={f.key} facet={f} selected={filters[f.key] ?? []} onToggle={(v) => toggle(f.key, v)} />
      ))}
    </div>
  );
}

function Facet({ facet, selected, onToggle }: { facet: FacetData; selected: string[]; onToggle: (v: string) => void }) {
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const long = facet.options.length > SHOWN;
  const t = q.toLocaleLowerCase("tr-TR").replace(/[/*]/g, "x");
  const list = facet.options.filter((o) => !t || show(facet.key, o.value).toLocaleLowerCase("tr-TR").includes(t));
  const visible = all || t ? list : list.filter((o, i) => i < SHOWN || selected.includes(o.value));
  return (
    <div role="group" aria-label={facet.label} className="p-3">
      <div className="font-medium text-sm mb-1.5">{facet.label}</div>
      {long && (
        <input
          className="inp inp-box mb-1.5 text-sm"
          placeholder={`${facet.label} ara…`}
          aria-label={`${facet.label} ara`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      )}
      <div className={all || t ? "max-h-72 overflow-y-auto" : ""}>
        {visible.map((o) => {
          const on = selected.includes(o.value);
          return (
            <label key={o.value} className={`flex items-center gap-2 py-1 text-sm cursor-pointer ${!o.count && !on ? "opacity-40" : ""}`}>
              <input type="checkbox" checked={on} onChange={() => onToggle(o.value)} />
              <span className="flex-1">{show(facet.key, o.value)}</span>
              <span className="text-xs text-[var(--muted)]">{o.count}</span>
            </label>
          );
        })}
        {visible.length === 0 && <p className="text-xs text-[var(--muted)]">Eşleşen seçenek yok.</p>}
      </div>
      {long && !t && (
        <button className="text-xs text-[var(--accent)] hover:underline mt-1" onClick={() => setAll(!all)}>
          {all ? "Daha az göster" : `Tümünü göster (${facet.options.length})`}
        </button>
      )}
    </div>
  );
}
