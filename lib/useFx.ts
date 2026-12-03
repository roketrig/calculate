"use client";

import { useEffect, useState } from "react";
import type { FxRates } from "./calc";

let cache: Promise<FxRates> | null = null;

function load(): Promise<FxRates> {
  if (!cache) {
    cache = fetch("/api/kur").then(async (r) => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Kur alınamadı");
      return j as FxRates;
    });
    cache.catch(() => (cache = null));
  }
  return cache;
}

/** TCMB kurlarını getirir; alınamazsa elle girilebilir (setManual). */
export function useFx() {
  const [fx, setFx] = useState<FxRates | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    load()
      .then((r) => alive && setFx(r))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);
  return { fx, error, setManual: (r: FxRates) => setFx(r) };
}
