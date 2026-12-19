"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase/client";

export type SaveState = "idle" | "saving" | "saved" | "error";

// Sayfa değişirken süren kayıtlar: yeni sayfa eski veriyi okumasın diye önce bunlar beklenir
const running = new Set<Promise<void>>();

/** Süren kayıtlar bitince (en çok 5 sn) döner */
export async function savesSettled() {
  if (running.size) await Promise.race([Promise.allSettled([...running]), new Promise((r) => setTimeout(r, 5000))]);
}

const RETRY_MS = [2000, 5000, 10000, 30000];

/**
 * Satır bazında gecikmeli kaydetme: aynı satırdaki değişiklikler birleştirilip 600 ms sonra yazılır.
 * - Aynı satıra aynı anda tek istek gider; böylece eski değer yenisinin üzerine yazılamaz.
 * - Yazma başarısız olursa (bağlantı, oturum…) değişiklik kaybolmaz: bekleyenlere geri konur ve
 *   artan aralıklarla yeniden denenir. Satır bulunamazsa (silinmiş ya da yetki yok) tekrar denenmez.
 */
export function useSaver(table: string, delay = 600) {
  const pending = useRef(new Map<string, Record<string, unknown>>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inflight = useRef(new Set<string>());
  const failures = useRef(new Map<string, number>());
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);

  const settle = useCallback(() => {
    if (inflight.current.size || pending.current.size) return;
    if (failures.current.size === 0) {
      setError(null);
      setState("saved");
    } else {
      setState("error"); // başka bir satır hâlâ kaydedilemedi
    }
  }, []);

  const write = useCallback(
    async (id: string): Promise<void> => {
      const t = timers.current.get(id);
      if (t) clearTimeout(t);
      timers.current.delete(id);
      if (inflight.current.has(id)) return; // bitince kendisi tekrar çağırır
      const patch = pending.current.get(id);
      if (!patch) return;
      pending.current.delete(id);
      inflight.current.add(id);
      setState("saving");

      let message: string | null = null;
      let retry = true;
      try {
        const { data, error } = await supabase().from(table).update(patch).eq("id", id).select("id");
        if (error) message = error.message;
        else if (!data?.length) {
          message = "kayıt bulunamadı veya yetki yok";
          retry = false;
        }
      } catch (e) {
        message = (e as Error).message || "bağlantı hatası";
      }
      inflight.current.delete(id);

      if (message) {
        const n = (failures.current.get(id) ?? 0) + 1;
        failures.current.set(id, n);
        setError(message);
        setState("error");
        if (retry) {
          // Bekleyen değişikliği geri koy; bu arada yazılan daha yeni değerler önceliklidir
          pending.current.set(id, { ...patch, ...(pending.current.get(id) ?? {}) });
          const wait = RETRY_MS[Math.min(n - 1, RETRY_MS.length - 1)];
          timers.current.set(id, setTimeout(() => flushRef.current(id), wait));
          return;
        }
      } else {
        failures.current.delete(id);
      }

      // İstek sürerken yeni değişiklik geldiyse ve zamanlayıcısı dolduysa hemen yaz
      if (pending.current.has(id) && !timers.current.has(id)) {
        await write(id);
        return;
      }
      settle();
    },
    [table, settle],
  );

  const flush = useCallback(
    (id: string) => {
      const p = write(id);
      running.add(p);
      p.finally(() => running.delete(p));
    },
    [write],
  );
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const schedule = useCallback(
    (id: string, patch: Record<string, unknown>) => {
      pending.current.set(id, { ...(pending.current.get(id) ?? {}), ...patch });
      const t = timers.current.get(id);
      if (t) clearTimeout(t);
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          flush(id);
        }, delay),
      );
      setState((s) => (s === "error" ? s : "saving"));
    },
    [delay, flush],
  );

  // Sayfadan çıkarken bekleyenleri yaz; kaydedilmemiş değişiklik varsa tarayıcı uyarı gösterir
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (pending.current.size || inflight.current.size) {
        for (const id of [...pending.current.keys()]) flush(id);
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      for (const id of [...pending.current.keys()]) flush(id);
    };
  }, [flush]);

  return { schedule, state, error };
}
