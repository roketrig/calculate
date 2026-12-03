import { NextResponse } from "next/server";
import { parseTcmbXml } from "@/lib/fx";

const get = (url: string) => fetch(url, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(6000) });

// Önce TCMB döviz satış kuru; erişilemezse açık kaynak yedek (open.er-api.com). 1 saat önbellek.
export async function GET() {
  const errors: string[] = [];
  try {
    const res = await get("https://www.tcmb.gov.tr/kurlar/today.xml");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rates = parseTcmbXml(await res.text());
    if (!rates) throw new Error("ayrıştırılamadı");
    return NextResponse.json({ ...rates, source: "TCMB" });
  } catch (e) {
    errors.push(`TCMB: ${(e as Error).message}`);
  }
  try {
    const res = await get("https://open.er-api.com/v6/latest/USD");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const tryRate = j?.rates?.TRY;
    const eurRate = j?.rates?.EUR;
    if (!tryRate || !eurRate) throw new Error("kur yok");
    return NextResponse.json({
      USD: tryRate,
      EUR: tryRate / eurRate,
      date: new Date((j.time_last_update_unix ?? Date.now() / 1000) * 1000).toLocaleDateString("tr-TR"),
      source: "open.er-api.com",
    });
  } catch (e) {
    errors.push(`Yedek: ${(e as Error).message}`);
  }
  return NextResponse.json({ error: errors.join(" · ") }, { status: 502 });
}
