import type { Part } from "./calc";
import { supabase } from "./supabase/client";

/** Parçaları projenin sonuna ekler. Hata mesajı ya da null döner. */
export async function insertParts(projectId: string, rows: (Partial<Part> & { name: string })[]): Promise<string | null> {
  const sb = supabase();
  const last = await sb.from("parts").select("position").eq("project_id", projectId).order("position", { ascending: false }).limit(1);
  if (last.error) return last.error.message;
  const start = (last.data[0]?.position ?? -1) + 1;
  const { error } = await sb
    .from("parts")
    .insert(rows.map((r, i) => ({ methods: [], ...r, project_id: projectId, position: start + i })));
  return error?.message ?? null;
}
