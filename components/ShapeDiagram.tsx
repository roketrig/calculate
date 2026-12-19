import type { CalcKey } from "@/lib/weight";

const FILL = { fill: "#dbe7f7", stroke: "var(--accent)", strokeWidth: 1.6, strokeLinejoin: "round" as const };
const hexPoints = (cx: number, cy: number, r: number) =>
  [0, 60, 120, 180, 240, 300].map((a) => `${(cx + r * Math.cos((a * Math.PI) / 180)).toFixed(1)},${(cy + r * Math.sin((a * Math.PI) / 180)).toFixed(1)}`).join(" ");

/** Seçili şeklin kesiti. small: düğme simgesi; değilse ölçü çizgileri ve girilen değerlerle */
export default function ShapeDiagram({ shape, dims = {}, small }: { shape: CalcKey; dims?: Record<string, number | null>; small?: boolean }) {
  const txt = (name: string, key: string) => (dims[key] ? `${name} = ${String(Number(dims[key]!.toFixed(2))).replace(".", ",")}` : name);
  // Kesit 70–190 × 30–150 alanına çizilir
  const section: Record<CalcKey, React.ReactNode> = {
    sac: <path d="M50 125 100 55h110l-50 70zM50 125v10h110l50-70V55M160 125v10" {...FILL} />,
    kutu: <path fillRule="evenodd" d="M82 30h96a12 12 0 0 1 12 12v96a12 12 0 0 1-12 12H82a12 12 0 0 1-12-12V42a12 12 0 0 1 12-12zM86 44a2 2 0 0 0-2 2v88a2 2 0 0 0 2 2h88a2 2 0 0 0 2-2V46a2 2 0 0 0-2-2z" {...FILL} />,
    kare: <rect x="70" y="30" width="120" height="120" {...FILL} />,
    lama: <rect x="70" y="75" width="120" height="32" {...FILL} />,
    boru: <path fillRule="evenodd" d="M70 90a60 60 0 1 0 120 0 60 60 0 1 0-120 0zM85 90a45 45 0 1 0 90 0 45 45 0 1 0-90 0z" {...FILL} />,
    mil: <circle cx="130" cy="90" r="60" {...FILL} />,
    altikose: <polygon points={hexPoints(130, 90, 69.3)} {...FILL} />,
    kosebent: <path d="M70 30h18v102h102v18H70z" {...FILL} />,
    t: <path d="M70 30h120v18h-51v102h-18V48H70z" {...FILL} />,
    u: <path d="M70 30h16v92a12 12 0 0 0 12 12h64a12 12 0 0 0 12-12V30h16v92a28 28 0 0 1-28 28H98a28 28 0 0 1-28-28z" {...FILL} />,
    standart: <path d="M80 30h100v16h-38v88h38v16H80v-16h38V46H80z" {...FILL} />,
  };
  if (small)
    return (
      <svg viewBox="44 24 172 132" className="w-9 h-7 shrink-0" aria-hidden>
        {section[shape]}
      </svg>
    );

  const H = (label: string, y = 172, x1 = 70, x2 = 190) => (
    <g key={`h${y}`}>
      <path d={`M${x1} ${y - 8}v12M${x2} ${y - 8}v12M${x1} ${y}H${x2}`} />
      <text x={(x1 + x2) / 2} y={y + 15} textAnchor="middle">{label}</text>
    </g>
  );
  const V = (label: string, y1 = 30, y2 = 150, x = 206) => (
    <g key={`v${x}`}>
      <path d={`M${x - 8} ${y1}h12M${x - 8} ${y2}h12M${x} ${y1}V${y2}`} />
      <text x={x + 8} y={(y1 + y2) / 2 + 4}>{label}</text>
    </g>
  );
  /** Et kalınlığı/radyus için uç noktaya giden çizgi */
  const lead = (label: string, x: number, y: number, tx = 62, ty = 20) => (
    <g key={`l${label}${x}`}>
      <path d={`M${tx} ${ty}L${x} ${y}`} />
      <circle cx={x} cy={y} r="2" fill="currentColor" />
      <text x={tx - 4} y={ty + 2} textAnchor="end">{label}</text>
    </g>
  );
  const marks: Record<CalcKey, React.ReactNode> = {
    sac: [H(txt("A", "w"), 152, 50, 160), V(txt("B", "l"), 55, 125, 222), lead(txt("t", "t"), 50, 130, 40, 100)],
    kutu: [H(txt("A", "w")), V(txt("B", "h")), lead(txt("t", "wall"), 77, 70, 54, 70), lead(txt("r", "r"), 73, 34)],
    kare: [H(txt("A", "a"))],
    lama: [H(txt("A", "a"), 128), V(txt("t", "c"), 75, 107)],
    boru: [H(txt("D", "od")), lead(txt("t", "wall"), 77, 90, 54, 60)],
    mil: [H(txt("D", "d"))],
    altikose: [V(txt("S", "s"), 30, 150, 214)],
    kosebent: [H(txt("B", "b")), V(txt("A", "a")), lead(txt("t", "t"), 79, 70, 54, 50)],
    t: [H(txt("A", "a")), V(txt("B", "b")), lead(txt("t", "t"), 80, 39, 54, 60)],
    u: [H(txt("A", "a")), V(txt("B", "b")), lead(txt("t", "t"), 78, 60, 54, 50), lead(txt("r", "r"), 90, 130, 54, 110)],
    standart: null,
  };
  return (
    <svg viewBox="-20 8 310 184" className="w-full max-w-sm mx-auto text-[var(--muted)]" role="img" aria-label="Kesit çizimi">
      {section[shape]}
      <g fill="none" stroke="currentColor" strokeWidth="1" className="[&_text]:fill-[var(--ink)] [&_text]:stroke-none [&_text]:text-[12px]">
        {marks[shape]}
      </g>
    </svg>
  );
}
