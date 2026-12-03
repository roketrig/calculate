"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase/client";

export type SaveState = "idle" | "saving" | "saved" | "error";

/** Satır bazında gecikmeli kaydetme: aynı satırdaki değişiklikler birleştirilip 600 ms sonra yazılır. */
export function useSaver(table: string, delay = 600) {
  const pending = useRef(new Map<string, Record<string, unknown>>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inflight = useRef(0);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);

  const flush = useCallback(
    async (id: string) => {
      const patch = pending.current.get(id);
      pending.current.delete(id);
      timers.current.delete(id);
      if (!patch) return;
      inflight.current++;
      setState("saving");
      const { error } = await supabase().from(table).update(patch).eq("id", id);
      inflight.current--;
      if (error) {
        setError(error.message);
        setState("error");
      } else if (inflight.current === 0 && pending.current.size === 0) {
        setState("saved");
      }
    },
    [table],
  );

  const schedule = useCallback(
    (id: string, patch: Record<string, unknown>) => {
      pending.current.set(id, { ...(pending.current.get(id) ?? {}), ...patch });
      const t = timers.current.get(id);
      if (t) clearTimeout(t);
      timers.current.set(id, setTimeout(() => flush(id), delay));
      setState("saving");
    },
    [delay, flush],
  );

  // Sayfadan çıkarken bekleyenleri yaz
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (pending.current.size) {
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
