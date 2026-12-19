// Ürün kataloğu: standart ölçüler, ağırlıklar, filtreler (React/Supabase bağımsız)
import { matchMaterial, parseNum, type Material, type ShapeKey } from "./calc.ts";
import { BOX_SIZES, D_SIZES, ELLIPSE_SIZES, OVAL_SIZES, PIPE_SIZES } from "./catalog-sizes.ts";

export type GroupKey = "kutu" | "boru" | "ozel" | "sac" | "dolu" | "hadde" | "baglanti";

export const GROUPS: { key: GroupKey; label: string; hint: string }[] = [
  { key: "kutu", label: "Kutu profil", hint: "Kare, dikdörtgen" },
  { key: "boru", label: "Boru", hint: "Ø6 – Ø219" },
  { key: "ozel", label: "Özel profil", hint: "Oval, elips, D" },
  { key: "sac", label: "Sac ve levha", hint: "Çelik, paslanmaz, alüminyum" },
  { key: "dolu", label: "Dolu malzeme", hint: "Mil, kare, lama, altıköşe" },
  { key: "hadde", label: "Hadde profil", hint: "Köşebent, NPU, NPI, IPE, HEA, HEB, UPE" },
  { key: "baglanti", label: "Bağlantı elemanı", hint: "Cıvata, somun, pul" },
];

export type CatalogItem = {
  id: string;
  group: GroupKey;
  name: string;
  type: string;
  material: string; // Malzemeler tablosundaki ad/takma ad ile eşleşir
  size: string | null;
  thickness: number | null;
  quality: string | null;
  plate: string | null;
  length: number | null; // cıvata boyu
  shape: ShapeKey;
  dims: Record<string, number>; // boy hariç ölçüler
  density: number; // malzeme tanımlı değilse kullanılacak yoğunluk
  approx?: boolean; // ağırlık yaklaşık
};

/** Satın alınan standart boy (mm) */
export const BAR_LENGTH = 6000;

const DENSITY: Record<string, number> = {
  ST37: 7.85, "4140": 7.85, Paslanmaz: 7.93, Alüminyum: 2.7, AL6061: 2.7, AL7075: 2.81, Kestamit: 1.15,
};
const n = (v: number) => String(v).replace(".", ",");

const base = { size: null, thickness: null, quality: null, plate: null, length: null };

/** "1.5HR" → { t: 1.5, q: "HR" } */
const splitThickness = (s: string) => ({ t: parseFloat(s), q: s.endsWith("HR") ? "HR" : s.endsWith("CR") ? "CR" : null });

function eachSize(src: [string, string][], fn: (size: string, t: number, q: string | null, code: string) => void) {
  for (const [sizes, ts] of src)
    for (const size of sizes.split(" "))
      for (const code of ts.split(" ")) {
        const { t, q } = splitThickness(code);
        fn(size, t, q, code);
      }
}

/** Kapalı ince cidarlı profillerin kg/m değeri: et orta çizgisi çevresi × et × yoğunluk */
function ringKgM(kind: "oval" | "elips" | "d", a: number, b: number, t: number) {
  const [h, w] = [Math.min(a, b) - t, Math.max(a, b) - t];
  let per: number;
  if (kind === "oval") per = 2 * (w - h) + Math.PI * h;
  else if (kind === "elips") {
    const [x, y] = [w / 2, h / 2];
    per = Math.PI * (3 * (x + y) - Math.sqrt((3 * x + y) * (x + 3 * y)));
  } else per = h + 2 * (w - h / 2) + (Math.PI * h) / 2; // düz taban + iki yan + yarım daire
  return (per * t * 7.85) / 1000;
}

// Eşit kollu köşebent (EN 10056-1), NPU (UPN), NPI (IPN), IPE: [ölçü, kg/m]
const ANGLES: [string, number][] = [
  ["20x20x3", 0.882], ["25x25x3", 1.12], ["30x30x3", 1.36], ["30x30x4", 1.78], ["35x35x4", 2.09], ["40x40x4", 2.42],
  ["40x40x5", 2.97], ["45x45x5", 3.38], ["50x50x5", 3.77], ["50x50x6", 4.47], ["60x60x6", 5.42], ["60x60x8", 7.09],
  ["65x65x7", 6.83], ["70x70x7", 7.38], ["75x75x8", 8.99], ["80x80x8", 9.63], ["90x90x9", 12.2], ["100x100x10", 15],
  ["100x100x12", 17.8], ["120x120x12", 21.6], ["150x150x15", 33.8],
];
const NPU: [number, number][] = [
  [40, 2.87], [50, 3.86], [60, 5.07],
  [65, 7.09], [80, 8.64], [100, 10.6], [120, 13.4], [140, 16], [160, 18.8], [180, 22], [200, 25.3], [220, 29.4],
  [240, 33.2], [260, 37.9], [280, 41.8], [300, 46.2], [320, 59.5], [350, 60.6], [380, 63.1], [400, 71.8],
];
const NPI: [number, number][] = [
  [80, 5.94], [100, 8.34], [120, 11.1], [140, 14.3], [160, 17.9], [180, 21.9], [200, 26.2], [220, 31.1], [240, 36.2],
  [260, 41.9], [280, 47.9], [300, 54.2], [320, 61], [340, 68], [360, 76.1], [380, 84], [400, 92.4],
  [450, 115], [500, 141], [550, 166], [600, 199],
];
const IPE: [number, number][] = [
  [80, 6], [100, 8.1], [120, 10.4], [140, 12.9], [160, 15.8], [180, 18.8], [200, 22.4], [220, 26.2], [240, 30.7],
  [270, 36.1], [300, 42.2], [330, 49.1], [360, 57.1], [400, 66.3],
  [450, 77.6], [500, 90.7], [550, 106], [600, 122],
];
// Paralel flanşlı profiller (EN 10365): [anma, yükseklik, genişlik, gövde, flanş, radyus] mm — ağırlık kesitten hesaplanır
type Section = [number, number, number, number, number, number];
const HEA: Section[] = [
  [100, 96, 100, 5, 8, 12], [120, 114, 120, 5, 8, 12], [140, 133, 140, 5.5, 8.5, 12], [160, 152, 160, 6, 9, 15],
  [180, 171, 180, 6, 9.5, 15], [200, 190, 200, 6.5, 10, 18], [220, 210, 220, 7, 11, 18], [240, 230, 240, 7.5, 12, 21],
  [260, 250, 260, 7.5, 12.5, 24], [280, 270, 280, 8, 13, 24], [300, 290, 300, 8.5, 14, 27], [320, 310, 300, 9, 15.5, 27],
  [340, 330, 300, 9.5, 16.5, 27], [360, 350, 300, 10, 17.5, 27], [400, 390, 300, 11, 19, 27], [450, 440, 300, 11.5, 21, 27],
  [500, 490, 300, 12, 23, 27], [550, 540, 300, 12.5, 24, 27], [600, 590, 300, 13, 25, 27], [650, 640, 300, 13.5, 26, 27],
  [700, 690, 300, 14.5, 27, 27], [800, 790, 300, 15, 28, 30], [900, 890, 300, 16, 30, 30], [1000, 990, 300, 16.5, 31, 30],
];
const HEB: Section[] = [
  [100, 100, 100, 6, 10, 12], [120, 120, 120, 6.5, 11, 12], [140, 140, 140, 7, 12, 12], [160, 160, 160, 8, 13, 15],
  [180, 180, 180, 8.5, 14, 15], [200, 200, 200, 9, 15, 18], [220, 220, 220, 9.5, 16, 18], [240, 240, 240, 10, 17, 21],
  [260, 260, 260, 10, 17.5, 24], [280, 280, 280, 10.5, 18, 24], [300, 300, 300, 11, 19, 27], [320, 320, 300, 11.5, 20.5, 27],
  [340, 340, 300, 12, 21.5, 27], [360, 360, 300, 12.5, 22.5, 27], [400, 400, 300, 13.5, 24, 27], [450, 450, 300, 14, 26, 27],
  [500, 500, 300, 14.5, 28, 27], [550, 550, 300, 15, 29, 27], [600, 600, 300, 15.5, 30, 27], [650, 650, 300, 16, 31, 27],
  [700, 700, 300, 17, 32, 27], [800, 800, 300, 17.5, 33, 30], [900, 900, 300, 18.5, 35, 30], [1000, 1000, 300, 19, 36, 30],
];
const UPE: Section[] = [
  [80, 80, 50, 4, 7, 10], [100, 100, 55, 4.5, 7.5, 10], [120, 120, 60, 5, 8, 12], [140, 140, 65, 5, 9, 12],
  [160, 160, 70, 5.5, 9.5, 12], [180, 180, 75, 5.5, 10.5, 12], [200, 200, 80, 6, 11, 13], [220, 220, 85, 6.5, 12, 13],
  [240, 240, 90, 7, 12.5, 15], [270, 270, 95, 7.5, 13.5, 15], [300, 300, 100, 9.5, 15, 15], [330, 330, 105, 11, 16, 18],
  [360, 360, 110, 12, 17, 18], [400, 400, 115, 13.5, 18, 18],
];
/** H/I kesitte 4, U kesitte 2 iç köşe radyusu vardır */
const sectionKgM = ([, h, b, tw, tf, r]: Section, fillets: 2 | 4) =>
  Number(((2 * b * tf + (h - 2 * tf) * tw + fillets * (1 - Math.PI / 4) * r * r) * 0.00785).toPrecision(3));
const sectionTable = (src: Section[], fillets: 2 | 4): [number, number][] => src.map((s) => [s[0], sectionKgM(s, fillets)]);

const PLATES: [number, number][] = [[1000, 2000], [1250, 2500], [1500, 3000], [1500, 6000]];
// [tür, kod, malzeme, kalınlıklar, plaka sırası]
const SHEETS: [string, string, string, number[], number[]][] = [
  ["DKP sac", "dkp", "ST37", [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.5, 2, 2.5, 3], [0, 1, 2]],
  ["HRP sac", "hrp", "ST37", [1.5, 2, 2.5, 3, 4, 5, 6], [0, 1, 2]],
  ["Siyah sac", "siyah", "ST37", [1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50], [0, 1, 2, 3]],
  ["Galvaniz sac", "galvaniz", "ST37", [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.5, 2, 2.5, 3], [0, 1, 2]],
  ["Paslanmaz sac 304", "p304", "Paslanmaz", [0.5, 0.6, 0.8, 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20], [0, 1, 2]],
  ["Paslanmaz sac 316", "p316", "Paslanmaz", [0.5, 0.8, 1, 1.5, 2, 3, 4, 5, 6, 8, 10], [0, 1, 2]],
  ["Alüminyum levha 5754", "a5754", "Alüminyum", [0.5, 0.8, 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20], [0, 1, 2]],
  ["Alüminyum levha 6061", "a6061", "AL6061", [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50], [0, 1, 2]],
  ["Alüminyum levha 7075", "a7075", "AL7075", [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50], [0, 1, 2]],
];

const ROUND_D = [5, 6, 8, 10, 12, 14, 15, 16, 18, 20, 22, 25, 28, 30, 32, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120, 130, 140, 150];
const SQUARE_A = [8, 10, 12, 14, 16, 18, 20, 25, 30, 35, 40, 50, 60, 70, 80, 100];
const FLAT_W = [10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 120, 150];
const FLAT_T = [3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
const HEX_S = [8, 10, 12, 13, 14, 17, 19, 22, 24, 27, 30, 32, 36, 41, 46, 50];

// Metrik bağlantı elemanı ölçüleri (mm): hatve; DIN 912 kafa çapı, anahtar, yuva derinliği; DIN 933 anahtar ağzı, kafa;
// DIN 934 / DIN 985 yükseklik; DIN 125 ve DIN 9021 iç çap, dış çap, kalınlık
const M: { d: number; p: number; dk: number; hs: number; ht: number; s: number; k: number; m: number; m985: number; w: [number, number, number]; W: [number, number, number] }[] = [
  { d: 3, p: 0.5, dk: 5.5, hs: 2.5, ht: 1.3, s: 5.5, k: 2, m: 2.4, m985: 4, w: [3.2, 7, 0.5], W: [3.2, 9, 0.8] },
  { d: 4, p: 0.7, dk: 7, hs: 3, ht: 2, s: 7, k: 2.8, m: 3.2, m985: 5, w: [4.3, 9, 0.8], W: [4.3, 12, 1] },
  { d: 5, p: 0.8, dk: 8.5, hs: 4, ht: 2.5, s: 8, k: 3.5, m: 4, m985: 5, w: [5.3, 10, 1], W: [5.3, 15, 1.2] },
  { d: 6, p: 1, dk: 10, hs: 5, ht: 3, s: 10, k: 4, m: 5, m985: 6, w: [6.4, 12, 1.6], W: [6.4, 18, 1.6] },
  { d: 8, p: 1.25, dk: 13, hs: 6, ht: 4, s: 13, k: 5.3, m: 6.5, m985: 8, w: [8.4, 16, 1.6], W: [8.4, 24, 2] },
  { d: 10, p: 1.5, dk: 16, hs: 8, ht: 5, s: 17, k: 6.4, m: 8, m985: 10, w: [10.5, 20, 2], W: [10.5, 30, 2.5] },
  { d: 12, p: 1.75, dk: 18, hs: 10, ht: 6, s: 19, k: 7.5, m: 10, m985: 12, w: [13, 24, 2.5], W: [13, 37, 3] },
  { d: 16, p: 2, dk: 24, hs: 14, ht: 8, s: 24, k: 10, m: 13, m985: 16, w: [17, 30, 3], W: [17, 50, 3] },
  { d: 20, p: 2.5, dk: 30, hs: 17, ht: 10, s: 30, k: 12.5, m: 16, m985: 20, w: [21, 37, 3], W: [22, 60, 4] },
  { d: 24, p: 3, dk: 36, hs: 19, ht: 12, s: 36, k: 15, m: 19, m985: 24, w: [25, 44, 4], W: [26, 72, 5] },
];
const BOLT_L = [6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 120];

const disc = (d: number) => (Math.PI * d * d) / 4;
const hexA = (s: number) => (Math.sqrt(3) / 2) * s * s;

function build(): CatalogItem[] {
  const out: CatalogItem[] = [];
  const add = (it: Omit<CatalogItem, "size" | "thickness" | "quality" | "plate" | "length" | "density"> & Partial<CatalogItem>) =>
    out.push({ ...base, density: DENSITY[it.material] ?? 7.85, ...it });

  eachSize(BOX_SIZES, (size, t, q, code) => {
    const [w, h] = size.split("x").map(Number);
    add({
      id: `kutu:${size}:${code}`, group: "kutu", type: w === h ? "Kare" : "Dikdörtgen", material: "ST37",
      name: `Kutu profil ${size}x${n(t)}${q ? ` ${q}` : ""}`, size, thickness: t, quality: q, shape: "box", dims: { w, h, wall: t },
    });
  });
  eachSize(PIPE_SIZES, (size, t, q, code) =>
    add({
      id: `boru:${size}:${code}`, group: "boru", type: "Sanayi borusu", material: "ST37",
      name: `Boru Ø${n(+size)}x${n(t)}${q ? ` ${q}` : ""}`, size: `Ø${n(+size)}`, thickness: t, quality: q, shape: "tube", dims: { od: +size, wall: t },
    }),
  );
  for (const [kind, label, src] of [["oval", "Oval", OVAL_SIZES], ["elips", "Elips", ELLIPSE_SIZES], ["d", "D profil", D_SIZES]] as const)
    eachSize(src, (size, t, q, code) => {
      const [a, b] = size.split("x").map(Number);
      add({
        id: `${kind}:${size}:${code}`, group: "ozel", type: label, material: "ST37", approx: true,
        name: `${kind === "d" ? "D" : label} profil ${size}x${n(t)}${q ? ` ${q}` : ""}`, size, thickness: t, quality: q,
        shape: "profile", dims: { kgm: Math.round(ringKgM(kind, a, b, t) * 1000) / 1000 },
      });
    });

  for (const [type, code, material, ts, plates] of SHEETS)
    for (const t of ts)
      for (const pi of plates) {
        const [w, l] = PLATES[pi];
        add({
          id: `sac:${code}:${t}:${w}x${l}`, group: "sac", type, material, name: `${type} ${n(t)} mm ${w}x${l}`,
          thickness: t, plate: `${w}x${l}`, shape: "plate", dims: { t, w, l },
        });
      }

  const MAT_LABEL: Record<string, string> = { ST37: "ST37", "4140": "4140", Paslanmaz: "Paslanmaz", AL6061: "AL6061", AL7075: "AL7075", Kestamit: "Kestamit" };
  for (const material of ["ST37", "4140", "Paslanmaz", "AL6061", "AL7075", "Kestamit"])
    for (const d of ROUND_D)
      if (!(material === "Kestamit" && d < 10))
        add({ id: `mil:${material}:${d}`, group: "dolu", type: "Mil (yuvarlak)", material, name: `${MAT_LABEL[material]} mil Ø${d}`, size: `Ø${d}`, shape: "round", dims: { d } });
  for (const material of ["ST37", "4140", "Paslanmaz", "AL6061", "AL7075"])
    for (const a of SQUARE_A)
      add({ id: `kare:${material}:${a}`, group: "dolu", type: "Kare çubuk", material, name: `${MAT_LABEL[material]} kare ${a}x${a}`, size: `${a}x${a}`, shape: "block", dims: { a, c: a } });
  for (const material of ["ST37", "Paslanmaz", "AL6061"])
    for (const a of FLAT_W)
      for (const t of FLAT_T)
        if (t < a) add({ id: `lama:${material}:${a}x${t}`, group: "dolu", type: "Lama", material, name: `${MAT_LABEL[material]} lama ${a}x${t}`, size: `${a} mm`, thickness: t, shape: "block", dims: { a, c: t } });
  for (const material of ["ST37", "Paslanmaz", "AL6061"])
    for (const s of HEX_S)
      add({ id: `alti:${material}:${s}`, group: "dolu", type: "Altıköşe çubuk", material, name: `${MAT_LABEL[material]} altıköşe ${s}`, size: `AA ${s}`, shape: "hex", dims: { s } });

  for (const [s, kgm] of ANGLES) {
    const [a, , t] = s.split("x").map(Number);
    add({ id: `kosebent:${s}`, group: "hadde", type: "Köşebent", material: "ST37", name: `Köşebent ${s}`, size: `${a}x${a}`, thickness: t, shape: "profile", dims: { kgm } });
  }
  for (const [type, src] of [["NPU", NPU], ["NPI", NPI], ["IPE", IPE], ["HEA", sectionTable(HEA, 4)], ["HEB", sectionTable(HEB, 4)], ["UPE", sectionTable(UPE, 2)]] as const)
    for (const [h, kgm] of src)
      add({ id: `${type.toLowerCase()}:${h}`, group: "hadde", type, material: "ST37", name: `${type} ${h}`, size: String(h), shape: "profile", dims: { kgm } });

  const fast = (id: string, type: string, name: string, m: number, mm3: number, q: string, extra: Partial<CatalogItem> = {}) => {
    const material = q === "A2" ? "Paslanmaz" : "Çelik";
    const density = material === "Paslanmaz" ? 7.93 : 7.85;
    add({
      id: `${id}:${q}`, group: "baglanti", type, material, density, approx: true, name: `${name} ${q}`, size: `M${m}`, quality: q,
      shape: "piece", dims: { kg: Number(((mm3 * density) / 1e6).toPrecision(3)) }, ...extra,
    });
  };
  for (const f of M) {
    const shank = disc(f.d - 0.6495 * f.p); // dişli gövde: ortalama (bölüm) çapı
    for (const L of BOLT_L) {
      if (L < f.d * 1.5 || L > f.d * 12) continue;
      for (const q of ["8.8", "10.9", "A2"]) {
        fast(`din912:${f.d}x${L}`, "İmbus cıvata DIN 912", `DIN 912 M${f.d}x${L}`, f.d, disc(f.dk) * f.d - hexA(f.hs) * f.ht + shank * L, q, { length: L });
        fast(`din933:${f.d}x${L}`, "Altıköşe cıvata DIN 933", `DIN 933 M${f.d}x${L}`, f.d, hexA(f.s) * f.k * 0.97 + shank * L, q, { length: L });
      }
    }
    for (const q of ["8", "10", "A2"]) fast(`din934:${f.d}`, "Somun DIN 934", `Somun DIN 934 M${f.d}`, f.d, (hexA(f.s) * 0.97 - shank) * f.m, q);
    for (const q of ["8", "A2"]) fast(`din985:${f.d}`, "Fiberli somun DIN 985", `Fiberli somun DIN 985 M${f.d}`, f.d, (hexA(f.s) * 0.97 - shank) * f.m985 * 0.85, q);
    for (const q of ["Çelik", "A2"]) {
      fast(`din125:${f.d}`, "Pul DIN 125", `Pul DIN 125 M${f.d}`, f.d, (disc(f.w[1]) - disc(f.w[0])) * f.w[2], q);
      fast(`din9021:${f.d}`, "Geniş pul DIN 9021", `Geniş pul DIN 9021 M${f.d}`, f.d, (disc(f.W[1]) - disc(f.W[0])) * f.W[2], q);
    }
  }
  return out;
}

export const CATALOG = build();
export const CATALOG_BY_ID = new Map(CATALOG.map((i) => [i.id, i]));

/** Ürünün grup bazında olağan fiyat birimi (1 adet, 2 metre, 3 kg) */
export const defaultUnit = (it: CatalogItem) =>
  it.group === "baglanti" ? 1 : it.group === "kutu" || it.group === "boru" || it.group === "ozel" ? 2 : 3;

export const itemMaterial = (it: CatalogItem, materials: Material[]) => matchMaterial(it.material, materials);

/* ---------- Filtreler: aynı filtrede VEYA, farklı filtreler arasında VE ---------- */

export const FACETS = [
  { key: "type", label: "Tür" },
  { key: "material", label: "Malzeme" },
  { key: "size", label: "Ebat" },
  { key: "thickness", label: "Kalınlık (mm)" },
  { key: "plate", label: "Plaka ölçüsü" },
  { key: "length", label: "Boy (mm)" },
  { key: "quality", label: "Kalite" },
] as const;
export type FacetKey = (typeof FACETS)[number]["key"];
export type Filters = Partial<Record<FacetKey, string[]>>;

const val = (it: CatalogItem, k: FacetKey) => (it[k] === null ? null : String(it[k]));

export function matches(it: CatalogItem, f: Filters, skip?: FacetKey) {
  return FACETS.every(({ key }) => {
    const want = f[key];
    if (key === skip || !want?.length) return true;
    const v = val(it, key);
    return v !== null && want.includes(v);
  });
}

/** Serbest arama: her kelime adda geçmeli. "10/10", "10 x 10" ve "10x10", "DIN" ve "din" aynı sayılır. */
export function matchesText(it: CatalogItem, q: string) {
  const norm = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/(\d)\s*[x/*×]\s*(?=\d)/g, "$1x").replace(/(\d)\.(\d)/g, "$1,$2");
  const name = norm(`${it.name} ${it.type} ${it.material}`);
  return norm(q).split(/\s+/).filter(Boolean).every((w) => name.includes(w));
}

/** Her filtre için seçenekler ve diğer filtrelere uyan ürün sayısı */
export function facetOptions(items: CatalogItem[], f: Filters): { key: FacetKey; label: string; options: { value: string; count: number }[] }[] {
  const first = (s: string) => s.match(/[\d,.]+/g)?.map((x) => parseNum(x) ?? 0) ?? [];
  return FACETS.map(({ key, label }) => {
    const counts = new Map<string, number>();
    for (const it of items) {
      const v = val(it, key);
      if (v === null) continue;
      counts.set(v, (counts.get(v) ?? 0) + (matches(it, f, key) ? 1 : 0));
    }
    const options = [...counts].map(([value, count]) => ({ value, count }));
    if (key !== "type" && key !== "material" && key !== "quality")
      options.sort((a, b) => {
        const [x, y] = [first(a.value), first(b.value)];
        return (x[0] ?? 0) - (y[0] ?? 0) || (x[1] ?? 0) - (y[1] ?? 0);
      });
    return { key, label, options };
  }).filter((x) => x.options.length > 1);
}

/* ---------- Fiyat listesi ---------- */

/** ürün id → [fiyat ₺, birim kodu] */
export type PriceMap = Record<string, [number, number]>;
export type PriceList = { source: string; prices: PriceMap };

const UNIT_CODE: Record<string, number> = { adet: 1, metre: 2, m: 2, kg: 3 };

/** CSV (; ayrılmış): tur;ebat;et;kalite;fiyat;birim;kaynak — katalogda olmayan satırlar atlanır */
export function parsePriceCsv(text: string): { list: PriceList; loaded: number; skipped: string[] } {
  const rows = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((r) => r.trim()).map((r) => r.split(";").map((c) => c.trim()));
  const head = (rows.shift() ?? []).map((h) => h.toLowerCase());
  const col = (k: string) => head.indexOf(k);
  for (const k of ["tur", "ebat", "et", "fiyat"]) if (col(k) < 0) throw new Error(`Dosyada "${k}" sütunu yok.`);
  const prices: PriceMap = {};
  const skipped: string[] = [];
  let source = "";
  for (const r of rows) {
    const g = (k: string) => (col(k) < 0 ? "" : (r[col(k)] ?? ""));
    const et = parseNum(g("et"));
    const price = parseNum(g("fiyat"));
    const id = `${g("tur").toLowerCase()}:${g("ebat").toLowerCase().replace(",", ".")}:${et}${g("kalite").toUpperCase()}`;
    const unit = g("birim") ? UNIT_CODE[g("birim").toLowerCase()] : 2;
    if (!CATALOG_BY_ID.has(id) || !price || price <= 0 || !unit) {
      skipped.push(r.join(";"));
      continue;
    }
    prices[id] = [price, unit];
    source ||= g("kaynak");
  }
  return { list: { source, prices }, loaded: Object.keys(prices).length, skipped };
}

/** Kesilen boydan kaç standart boy (6 m) gerekir? Testere payı dahil değildir. */
export function barsNeeded(lengthMm: number | null | undefined, qty: number, bar = BAR_LENGTH): number | null {
  if (!lengthMm || lengthMm <= 0 || qty <= 0) return null;
  if (lengthMm > bar) return null;
  return Math.ceil(qty / Math.floor(bar / lengthMm + 1e-9));
}
