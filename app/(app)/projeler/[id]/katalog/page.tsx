"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { calcLine, lineToPart, newLine, type BasketLine } from "@/lib/basket";
import { fmtNum, fmtTL, LENGTH_KEY, pieceWeightKg, toTRY, type FxRates, type Material, type Part } from "@/lib/calc";
import {
  CATALOG,
  CATALOG_BY_ID,
  facetOptions,
  GROUPS,
  itemMaterial,
  matches,
  matchesText,
  parsePriceCsv,
  type CatalogItem,
  type Filters,
  type GroupKey,
  type PriceList,
} from "@/lib/catalog";
import { useFx } from "@/lib/useFx";
import BasketLineCard from "@/components/BasketLineCard";
import CatalogFilters from "@/components/CatalogFilters";
import GroupIcon from "@/components/GroupIcon";

const PAGE = 60;
const PRICE_KEY = "catalog_prices";
const UNIT_LABEL: Record<number, string> = { 1: "adet", 2: "m", 3: "kg" };

export default function CatalogPage() {
  return (
    <Suspense fallback={<p className="text-[var(--muted)]">Yükleniyor…</p>}>
      <Catalog />
    </Suspense>
  );
}

function Catalog() {
  const { id } = useParams<{ id: string }>();
  const partId = useSearchParams().get("parca");
  const router = useRouter();
  const { fx } = useFx();

  const [projectName, setProjectName] = useState("");
  const [part, setPart] = useState<Part | null>(null); // doluysa seçim bu parçaya yazılır
  const [materials, setMaterials] = useState<Material[]>([]);
  const [list, setList] = useState<PriceList>({ source: "", prices: {} });
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const [group, setGroup] = useState<GroupKey>("kutu");
  const [filters, setFilters] = useState<Filters>({});
  const [q, setQ] = useState("");
  const text = useDeferredValue(q).trim();
  const [onlyPriced, setOnlyPriced] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [basket, setBasket] = useState<BasketLine[]>([]);
  const file = useRef<HTMLInputElement>(null);

  const storeKey = `sepet:${id}`;

  useEffect(() => {
    (async () => {
      const sb = supabase();
      const [p, ms, pr, pt] = await Promise.all([
        sb.from("projects").select("name").eq("id", id).single(),
        sb.from("materials").select("*").order("name"),
        sb.from("app_settings").select("value").eq("key", PRICE_KEY).maybeSingle(),
        partId ? sb.from("parts").select("*").eq("id", partId).eq("project_id", id).single() : null,
      ]);
      const e = p.error ?? ms.error ?? pr.error ?? pt?.error;
      if (e) return setErr(e.message);
      setProjectName(p.data!.name);
      setMaterials(ms.data as Material[]);
      if (pr.data?.value) setList(pr.data.value as PriceList);
      if (pt?.data) setPart(pt.data as Part);
      else {
        // Yarım kalan sepet bu tarayıcıda saklanır
        try {
          const saved = JSON.parse(localStorage.getItem(storeKey) ?? "[]") as BasketLine[];
          setBasket(saved.filter((l) => CATALOG_BY_ID.has(l.itemId)));
        } catch {}
      }
      setReady(true);
    })();
  }, [id, partId, storeKey]);

  useEffect(() => {
    if (!ready || partId) return;
    try {
      localStorage.setItem(storeKey, JSON.stringify(basket));
    } catch {}
  }, [basket, ready, partId, storeKey]);

  /* ---------- Liste ---------- */
  const found = useMemo(
    () => CATALOG.filter((i) => (!text || matchesText(i, text)) && (!onlyPriced || list.prices[i.id])),
    [text, onlyPriced, list],
  );
  const pool = useMemo(() => found.filter((i) => i.group === group), [found, group]);
  const facets = useMemo(() => facetOptions(pool, filters), [pool, filters]);
  const shown = useMemo(() => pool.filter((i) => matches(i, filters)), [pool, filters]);
  const groupCounts = useMemo(() => {
    const m = new Map<GroupKey, number>();
    for (const i of found) m.set(i.group, (m.get(i.group) ?? 0) + 1);
    return m;
  }, [found]);
  useEffect(() => setLimit(PAGE), [group, filters, text, onlyPriced]);

  const inBasket = useMemo(() => new Set(basket.map((l) => l.itemId)), [basket]);

  function makeLine(item: CatalogItem): BasketLine {
    const line = newLine(item, list.prices, crypto.randomUUID());
    if (!part) return line;
    // Miktarı metre olan parçada 1 birim = 1000 mm; diğerlerinde parçanın eski boyu korunur
    const old = part.dims?.[LENGTH_KEY[part.shape] ?? ""] ?? null;
    if (line.length !== null && item.shape !== "plate") line.length = part.unit === "Metre" ? 1000 : (old ?? line.length);
    return { ...line, qty: part.qty, series: part.series_qty };
  }

  function toggle(item: CatalogItem) {
    setMsg("");
    if (inBasket.has(item.id)) setBasket((b) => b.filter((l) => l.itemId !== item.id));
    else {
      const line = makeLine(item);
      setBasket((b) => (part ? [line] : [...b, line]));
    }
  }
  const patch = (key: string, p: Partial<BasketLine>) => setBasket((b) => b.map((l) => (l.key === key ? { ...l, ...p } : l)));

  const calcs = useMemo(() => new Map(basket.map((l) => [l.key, calcLine(l, materials, fx)])), [basket, materials, fx]);
  const totals = basket.reduce(
    (a, l) => {
      const c = calcs.get(l.key)!;
      return { kg: a.kg + (c.totalWeightKg ?? 0), tl: a.tl + c.total, missing: a.missing + (c.unitCost ? 0 : 1) };
    },
    { kg: 0, tl: 0, missing: 0 },
  );
  const invalid = basket.some((l) => {
    const { shape } = CATALOG_BY_ID.get(l.itemId)!;
    const bad = (v: number | null) => !(v && v > 0);
    return bad(l.qty) || (LENGTH_KEY[shape] && bad(l.length)) || (shape === "plate" && bad(l.width));
  });

  /* ---------- Fiyat listesi ---------- */
  async function savePrices(change: (old: PriceList) => PriceList) {
    const sb = supabase();
    // Başka kullanıcının eklediği fiyatları ezmemek için önce güncel hali okunur
    const cur = await sb.from("app_settings").select("value").eq("key", PRICE_KEY).maybeSingle();
    if (cur.error) throw new Error(cur.error.message);
    const next = change((cur.data?.value as PriceList) ?? { source: "", prices: {} });
    const { error } = await sb.from("app_settings").upsert({ key: PRICE_KEY, value: next });
    if (error) throw new Error(error.message);
    setList(next);
    return next;
  }

  async function loadFile(f: File) {
    setErr("");
    setMsg("");
    setBusy(true);
    try {
      const { list: incoming, loaded, skipped } = parsePriceCsv(await f.text());
      if (!loaded) throw new Error("Dosyada katalogla eşleşen fiyat bulunamadı.");
      const next = await savePrices((old) => ({ source: incoming.source || old.source, prices: { ...old.prices, ...incoming.prices } }));
      // Sepette fiyatı boş olan satırlara yeni liste fiyatını koy
      setBasket((b) =>
        b.map((l) => {
          const p = next.prices[l.itemId];
          return l.price === null && p ? { ...l, price: p[0], unit: p[1] } : l;
        }),
      );
      setMsg(
        `${loaded} fiyat yüklendi.` +
          (skipped.length ? ` Katalogda olmadığı için ${skipped.length} satır atlandı: ${skipped.slice(0, 3).join(" | ")}` : ""),
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  async function rememberPrice(l: BasketLine) {
    setErr("");
    try {
      await savePrices((old) => ({ ...old, prices: { ...old.prices, [l.itemId]: [l.price!, l.unit] } }));
      setMsg(`${CATALOG_BY_ID.get(l.itemId)!.name} fiyatı kataloğa kaydedildi.`);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  /* ---------- Projeye yaz ---------- */
  async function submit() {
    if (busy || invalid || !basket.length) return;
    setErr("");
    setBusy(true);
    const error = part ? await writeToPart(part, basket[0]) : await addRows();
    if (error) {
      setBusy(false);
      return setErr(error);
    }
    if (!part) localStorage.removeItem(storeKey);
    router.push(`/projeler/${id}`);
  }

  async function writeToPart(target: Part, l: BasketLine): Promise<string | null> {
    const { notes, ...fields } = lineToPart(l, materials);
    const { data, error } = await supabase()
      .from("parts")
      .update({ ...fields, qty: l.qty, series_qty: l.series, notes: target.notes || notes })
      .eq("id", target.id)
      .select("id");
    return error?.message ?? (data?.length ? null : "Parça bulunamadı ya da yetki yok.");
  }

  async function addRows(): Promise<string | null> {
    const sb = supabase();
    const last = await sb.from("parts").select("position").eq("project_id", id).order("position", { ascending: false }).limit(1);
    if (last.error) return last.error.message;
    const start = (last.data[0]?.position ?? -1) + 1;
    const { error } = await sb.from("parts").insert(
      basket.map((l, i) => {
        const p = list.prices[l.itemId];
        const fromList = p && p[0] === l.price && p[1] === l.unit;
        return {
          project_id: id,
          position: start + i,
          name: CATALOG_BY_ID.get(l.itemId)!.name,
          qty: l.qty,
          series_qty: l.series,
          methods: [],
          ...lineToPart(l, materials, fromList ? list.source : ""),
        };
      }),
    );
    return error?.message ?? null;
  }

  if (!ready) return <p className={err ? "card p-3 text-red-700" : "text-[var(--muted)]"}>{err || "Yükleniyor…"}</p>;

  const priceCount = Object.keys(list.prices).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/projeler/${id}`} className="text-[var(--muted)] hover:text-[var(--ink)]">← {projectName}</Link>
        <h1 className="text-xl font-semibold">{part ? `Malzeme seç: ${part.name}` : "Ürün seç"}</h1>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
          {priceCount ? `${list.source ? `${list.source} · ` : ""}${priceCount} fiyat` : "Fiyat listesi yüklenmedi"}
          <input
            ref={file}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            aria-label="Fiyat listesi dosyası"
            onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])}
          />
          <button className="btn" disabled={busy} onClick={() => file.current?.click()}>Fiyat listesi yükle</button>
        </div>
      </div>
      {err && <p role="alert" className="card p-3 text-red-700">{err}</p>}
      {msg && <p role="status" className="card p-3 text-sm">{msg}</p>}

      {/* Ürün grupları */}
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 xl:grid-cols-7">
        {GROUPS.map((g) => (
          <button
            key={g.key}
            title={g.hint}
            aria-pressed={group === g.key}
            onClick={() => {
              setGroup(g.key);
              setFilters({});
            }}
            className={`card p-3 flex items-center gap-3 text-left cursor-pointer ${group === g.key ? "!border-[var(--accent)] !bg-[#e8eef8] text-[var(--accent)]" : "hover:bg-gray-50"}`}
          >
            <GroupIcon group={g.key} />
            <span className="min-w-0">
              <span className="block font-medium leading-tight">{g.label}</span>
              <span className="block text-xs text-[var(--muted)]">{groupCounts.get(g.key) ?? 0} ürün</span>
            </span>
          </button>
        ))}
      </div>

      <div className="grid gap-4 items-start lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[230px_minmax(0,1fr)_390px]">
        <CatalogFilters key={group} facets={facets} filters={filters} onChange={setFilters} />

        {/* Ürünler */}
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <input
              className="inp inp-box !w-64"
              placeholder="Ürün ara: 10x10x1, Ø20, M8…"
              aria-label="Ürün ara"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={onlyPriced} onChange={(e) => setOnlyPriced(e.target.checked)} />
              Sadece liste fiyatı olanlar
            </label>
            <span className="text-sm text-[var(--muted)]">{shown.length} ürün</span>
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="text-left text-xs text-[var(--muted)] border-b border-[var(--line)]">
                <tr>
                  <th className="w-9" />
                  <th className="px-2 py-2">Ürün</th>
                  <th className="px-2 py-2">Malzeme</th>
                  <th className="px-2 py-2 text-right">Ağırlık</th>
                  <th className="px-2 py-2 text-right">Birim fiyat</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, limit).map((it) => (
                  <ItemRow
                    key={it.id}
                    item={it}
                    selected={inBasket.has(it.id)}
                    material={itemMaterial(it, materials)}
                    price={list.prices[it.id]}
                    fx={fx}
                    onToggle={() => toggle(it)}
                  />
                ))}
              </tbody>
            </table>
            {shown.length === 0 && <p className="p-4 text-[var(--muted)]">Bu filtrelere uyan ürün yok. Bir filtreyi kaldırın ya da başka bir ürün grubuna bakın.</p>}
          </div>
          {shown.length > limit && (
            <button className="btn w-full justify-center" onClick={() => setLimit(limit + PAGE * 2)}>
              Daha fazla göster ({shown.length - limit} ürün kaldı)
            </button>
          )}
        </div>

        {/* Seçilenler */}
        <aside className="card lg:col-span-2 xl:col-span-1 xl:sticky xl:top-4 flex flex-col xl:max-h-[calc(100vh-2rem)]" aria-label="Seçilenler">
          <div className="p-3 border-b border-[var(--line)] flex items-center">
            <h2 className="font-semibold">{part ? "Seçilen malzeme" : `Seçilenler (${basket.length})`}</h2>
            {basket.length > 1 && (
              <button className="ml-auto text-xs text-[var(--muted)] hover:underline" onClick={() => setBasket([])}>Tümünü çıkar</button>
            )}
          </div>
          <div className="overflow-y-auto divide-y divide-[var(--line)]">
            {basket.length === 0 && (
              <p className="p-4 text-sm text-[var(--muted)]">
                {part ? "Listeden bir ürün işaretleyin; ölçü, kg ve fiyat bu parçaya yazılır." : "Listeden ürün işaretleyin. Birden fazla seçebilirsiniz."}
              </p>
            )}
            {basket.map((l) => (
              <BasketLineCard
                key={l.key}
                line={l}
                calc={calcs.get(l.key)!}
                listPrice={list.prices[l.itemId]}
                onPatch={(p) => patch(l.key, p)}
                onRemove={() => setBasket((b) => b.filter((x) => x.key !== l.key))}
                onCopy={
                  part
                    ? undefined
                    : () => {
                        const copy = { ...l, key: crypto.randomUUID() };
                        setBasket((b) => b.flatMap((x) => (x.key === l.key ? [x, copy] : [x])));
                      }
                }
                onRemember={() => rememberPrice(l)}
              />
            ))}
          </div>
          <div className="p-3 border-t border-[var(--line)] space-y-2">
            <div className="flex justify-between text-sm">
              <span>Toplam ağırlık</span>
              <b className="num">{fmtNum(totals.kg, 2)} kg</b>
            </div>
            <div className="flex justify-between text-sm">
              <span>Toplam (KDV hariç)</span>
              <b className="num">{fmtTL(totals.tl)}</b>
            </div>
            {totals.missing > 0 && (
              <p className="text-xs text-amber-800">{totals.missing} ürünün fiyatı yok. Birim fiyat yazın ya da Malzemeler sayfasına kg fiyatı girin.</p>
            )}
            {invalid && <p className="text-xs text-red-700">Miktar, en ve boy 0&apos;dan büyük olmalı.</p>}
            {part && <p className="text-xs text-[var(--muted)]">Parçanın ölçüsü ve malzeme maliyeti değişir. Adı ve tedarik yöntemleri aynı kalır.</p>}
            <button className="btn btn-primary w-full justify-center" disabled={busy || invalid || !basket.length} onClick={submit}>
              {busy ? "Kaydediliyor…" : part ? "Parçaya yaz" : `Projeye ekle${basket.length ? ` (${basket.length})` : ""}`}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function ItemRow({
  item,
  selected,
  material,
  price,
  fx,
  onToggle,
}: {
  item: CatalogItem;
  selected: boolean;
  material: Material | undefined;
  price: [number, number] | undefined;
  fx: FxRates | null;
  onToggle: () => void;
}) {
  const perPiece = item.shape === "plate" || item.shape === "piece";
  const lk = LENGTH_KEY[item.shape];
  const kg = pieceWeightKg(item.shape, perPiece || !lk ? item.dims : { ...item.dims, [lk]: 1000 }, material?.density || item.density);
  const kgPrice = material?.price_per_kg ? toTRY(material.price_per_kg, material.currency, fx) : null;
  const per = (u: string) => <span className="text-xs text-[var(--muted)]">/{u}</span>;
  return (
    <tr className={`border-b border-[var(--line)] last:border-0 cursor-pointer ${selected ? "bg-[#f2f6fc]" : "hover:bg-gray-50"}`} onClick={onToggle}>
      <td className="text-center">
        <input type="checkbox" checked={selected} onChange={onToggle} onClick={(e) => e.stopPropagation()} aria-label={item.name} />
      </td>
      <td className="px-2 py-2 font-medium">{item.name}</td>
      <td className="px-2 text-[var(--muted)]">{material?.name ?? item.material}</td>
      <td className="px-2 num whitespace-nowrap" title={item.approx ? "Yaklaşık ağırlık" : undefined}>
        {item.approx && "≈ "}
        {fmtNum(kg, kg && kg < 0.1 ? 5 : 3)} kg{per(perPiece ? "adet" : "m")}
      </td>
      <td className="px-2 num whitespace-nowrap">
        {price ? (
          <>{fmtTL(price[0])}{per(UNIT_LABEL[price[1]])}</>
        ) : kgPrice && item.shape !== "piece" ? (
          <span title="Malzemeler sayfasındaki kg fiyatı">{fmtTL(kgPrice)}{per("kg")}</span>
        ) : (
          <span className="text-[var(--muted)]">–</span>
        )}
      </td>
    </tr>
  );
}
