"use client";

import type { BBox, Contour } from "@/lib/geometry";
import type { Placement } from "@/lib/nesting";

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Konturları sınır kutusunun sol-altı 0,0 olacak şekilde SVG path'ine çevirir */
export function contoursPath(contours: Contour[], bbox: BBox, excluded: string[]) {
  const ex = new Set(excluded);
  let d = "";
  for (const c of contours) {
    if (ex.has(c.layer) || c.pts.length < 2) continue;
    d += c.pts.map(([x, y], i) => `${i ? "L" : "M"}${r1(x - bbox.minX)} ${r1(y - bbox.minY)}`).join("");
    if (c.closed) d += "Z";
  }
  return d;
}

export function Thumb({ d, w, h, size = 56 }: { d: string; w: number; h: number; size?: number }) {
  const pad = Math.max(w, h) * 0.04 || 1;
  return (
    <svg
      width={size}
      height={size * 0.7}
      viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`}
      className="bg-white border border-[var(--line)] rounded"
      preserveAspectRatio="xMidYMid meet"
    >
      <g transform={`translate(0 ${h}) scale(1 -1)`}>
        <path d={d} fill="#e8eef8" fillRule="evenodd" stroke="#1f5fbf" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

export function PlateSvg({
  W,
  H,
  margin,
  placements,
  shapes,
}: {
  W: number;
  H: number;
  margin: number;
  placements: Placement[];
  shapes: Map<number, { d: string; w: number; h: number }>;
}) {
  const used = new Set(placements.map((p) => p.item));
  return (
    <svg viewBox={`-20 -20 ${W + 40} ${H + 40}`} className="w-full h-auto bg-white" role="img">
      <defs>
        {[...used].map((i) => (
          <path key={i} id={`shape-${i}`} d={shapes.get(i)?.d ?? ""} />
        ))}
      </defs>
      {/* DXF koordinatları (y yukarı) */}
      <g transform={`translate(0 ${H}) scale(1 -1)`}>
        <rect x={0} y={0} width={W} height={H} fill="#f3f4f6" stroke="#9aa3af" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <rect
          x={margin}
          y={margin}
          width={W - 2 * margin}
          height={H - 2 * margin}
          fill="none"
          stroke="#c4c9d1"
          strokeDasharray="6 6"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {placements.map((p, k) => {
          const fw = p.rot ? p.h : p.w;
          const fh = p.rot ? p.w : p.h;
          const t = p.rot ? `translate(${p.x + p.h} ${p.y}) rotate(90)` : `translate(${p.x} ${p.y})`;
          return (
            <g key={k}>
              <rect x={p.x} y={p.y} width={fw} height={fh} fill="#ffffff" stroke="#dbe3ef" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
              <use href={`#shape-${p.item}`} transform={t} fill="#cfdcf2" fillRule="evenodd" stroke="#1f5fbf" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </g>
    </svg>
  );
}
