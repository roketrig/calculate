import type { SaveState } from "@/lib/useSaver";

export default function SaveBadge({ state, error }: { state: SaveState; error: string | null }) {
  const text = { idle: "", saving: "Kaydediliyor…", saved: "Kaydedildi", error: `Kaydedilemedi: ${error}` }[state];
  return text ? (
    <span className={`text-xs ${state === "error" ? "text-red-700" : "text-[var(--muted)]"}`}>{text}</span>
  ) : null;
}
