import tables from "./qrcode.tables.json";

/**
 * Générateur QR code maison (byte mode, ECC L ou M, masque 0, versions 1 à 40).
 * Pourquoi maison : la SPEC impose react/react-dom comme seules dépendances de
 * production, donc pas de lib QR. Les tables (blocs Reed-Solomon, alignements)
 * sont extraites de la spec ISO 18004 ; le test qrcode.test.ts compare la matrice
 * produite avec celle de la librairie de référence `qrcode` (Python).
 *
 * Le masque 0 est fixe : valide (les lecteurs testent les 8 masques), et il rend
 * la sortie déterministe, donc testable.
 *
 * ECC "L" = capacité max (version 40 ≈ 2950 octets, pour encoder une recette
 * entière en texte) ; ECC "M" = plus robuste (liens courts).
 */

export type Ecc = "L" | "M";

type Tables = {
  rsBlocksL: Record<string, [number, number][]>;
  rsBlocksM: Record<string, [number, number][]>;
  align: Record<string, number[]>;
};
const T = tables as unknown as Tables;

const RS_BLOCKS = { L: T.rsBlocksL, M: T.rsBlocksM } as const;

// ---- GF(256), polynôme 0x11d ----
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

/** Polynôme générateur RS de degré `deg` (coeffs, terme de tête en premier). */
function rsGenerator(deg: number): number[] {
  let poly = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]; // x
      next[j + 1] ^= gfMul(poly[j], EXP[i]); // alpha^i
    }
    poly = next;
  }
  return poly;
}

/** Reste de la division polynomiale = codewords ECC. */
function rsEncode(data: number[], gen: number[]): number[] {
  const res = new Array<number>(gen.length - 1).fill(0);
  for (const b of data) {
    const factor = b ^ res[0];
    res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let i = 0; i < res.length; i++) res[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return res;
}

// ---- Flux de bits ----
class BitBuffer {
  bits: number[] = [];
  put(v: number, n: number): void {
    for (let i = n - 1; i >= 0; i--) this.bits.push((v >> i) & 1);
  }
  toBytes(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | (this.bits[i + j] ?? 0);
      out.push(b);
    }
    return out;
  }
}

function dataCodewords(v: number, ecc: Ecc): number {
  return RS_BLOCKS[ecc][String(v)].reduce((s, [, data]) => s + data, 0);
}

function choisirVersion(octets: number, ecc: Ecc): number | null {
  for (let v = 1; v <= 40; v++) {
    const countBits = v <= 9 ? 8 : 16; // byte mode : 8 bits (v1-9), 16 bits (v10-40)
    if (4 + countBits + 8 * octets <= dataCodewords(v, ecc) * 8) return v;
  }
  return null;
}

function construireFlux(texte: string, v: number, ecc: Ecc): number[] {
  const octets = new TextEncoder().encode(texte);
  const buf = new BitBuffer();
  buf.put(0b0100, 4); // mode byte
  buf.put(octets.length, v <= 9 ? 8 : 16);
  for (const b of octets) buf.put(b, 8);
  // terminateur (max 4 zéros), puis padding jusqu'à la capacité
  const capacite = dataCodewords(v, ecc) * 8;
  buf.put(0, Math.min(4, capacite - buf.bits.length));
  while (buf.bits.length % 8 !== 0) buf.put(0, 1);
  const bytes = buf.toBytes();
  const pads = [0xec, 0x11];
  let i = 0;
  while (bytes.length < dataCodewords(v, ecc)) bytes.push(pads[i++ % 2]);
  return bytes;
}

/** Entrelace data + ECC bloc par bloc. */
function entrelacer(data: number[], v: number, ecc: Ecc): number[] {
  const blocks = RS_BLOCKS[ecc][String(v)];
  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let offset = 0;
  for (const [total, dataCount] of blocks) {
    const slice = data.slice(offset, offset + dataCount);
    offset += dataCount;
    dataBlocks.push(slice);
    const gen = rsGenerator(total - dataCount);
    eccBlocks.push(rsEncode(slice, gen));
  }
  const out: number[] = [];
  const maxData = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxData; i++) {
    for (const b of dataBlocks) if (i < b.length) out.push(b[i]);
  }
  const maxEcc = Math.max(...eccBlocks.map((b) => b.length));
  for (let i = 0; i < maxEcc; i++) {
    for (const b of eccBlocks) if (i < b.length) out.push(b[i]);
  }
  return out;
}

// ---- Infos format / version (BCH) ----
function formatInfo(ecc: Ecc, mask: number): number {
  const data = ((ecc === "L" ? 0b01 : 0b00) << 3) | mask; // L=01, M=00, Q=11, H=10
  let rem = data << 10;
  const G = 0x537;
  for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= G << (i - 10);
  return ((data << 10) | rem) ^ 0x5412;
}

function versionInfo(v: number): number {
  let rem = v << 12;
  const G = 0x1f25;
  for (let i = 17; i >= 12; i--) if ((rem >> i) & 1) rem ^= G << (i - 12);
  return (v << 12) | rem;
}

// ---- Matrice ----
function masque0(x: number, y: number): boolean {
  return (x + y) % 2 === 0;
}

/**
 * Matrice QR (true = module noir) du texte, ou null s'il dépasse la capacité
 * (version 40 : ≈ 2330 octets en ECC M, ≈ 2950 en ECC L).
 */
export function qrMatrice(texte: string, ecc: Ecc = "M"): boolean[][] | null {
  const octets = new TextEncoder().encode(texte).length;
  const v = choisirVersion(octets, ecc);
  if (v === null) return null;
  const n = 17 + 4 * v;

  const modules: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const reserved: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));

  function set(x: number, y: number, val: boolean, reserve = true): void {
    modules[y][x] = val;
    if (reserve) reserved[y][x] = true;
  }

  function finder(cx: number, cy: number): void {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        // noir : centre 3x3 (d<=1) et bord 7x7 (d=3) ; blanc : anneau (d=2) et séparateur (d=4)
        set(x, y, d !== 2 && d !== 4, false);
        reserved[y][x] = true;
      }
    }
  }

  finder(3, 3);
  finder(n - 4, 3);
  finder(3, n - 4);

  // Timing
  for (let i = 8; i < n - 8; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }

  // Alignements
  const positions = T.align[String(v)];
  for (const cy of positions) {
    for (const cx of positions) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          set(cx + dx, cy + dy, d !== 1);
        }
      }
    }
  }

  // Module sombre
  set(8, 4 * v + 9, true);

  // Zones réservées format (15 bits) et version (18 bits)
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) reserved[8][i] = true;
    if (i !== 6) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }
  if (v >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        reserved[n - 11 + j][i] = true;
        reserved[i][n - 11 + j] = true;
      }
    }
  }

  // Données en zigzag + masque 0
  const flux = entrelacer(construireFlux(texte, v, ecc), v, ecc);
  const bits: number[] = [];
  for (const b of flux) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  let bitIndex = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? n - 1 - vert : vert;
        if (!reserved[y][x]) {
          let bit = bitIndex < bits.length ? bits[bitIndex++] : 0;
          if (masque0(x, y)) bit ^= 1;
          modules[y][x] = bit === 1;
        }
      }
    }
  }

  // Format info (deux copies)
  const fi = formatInfo(ecc, 0);
  const fbits: boolean[] = [];
  for (let i = 14; i >= 0; i--) fbits.push(((fi >> i) & 1) === 1);
  // Positions en (x, y) : la spec les donne en (row, col) — bit 14 en row 8, col 0.
  const fpos: [number, number][] = [
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8],
    [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  ];
  fpos.forEach(([x, y], i) => set(x, y, fbits[i]));
  // seconde copie : colonne 8 (x=8, rows n-1..n-7) = bits 14..8, ligne 8 (y=8, cols n-8..n-1) = bits 7..0
  for (let i = 0; i < 7; i++) set(8, n - 1 - i, fbits[i]);
  for (let i = 0; i < 8; i++) set(n - 8 + i, 8, fbits[7 + i]);

  // Version info (v >= 7)
  if (v >= 7) {
    const vi = versionInfo(v);
    for (let i = 0; i < 18; i++) {
      const bit = ((vi >> i) & 1) === 1;
      modules[n - 11 + (i % 3)][Math.floor(i / 3)] = bit;
      modules[Math.floor(i / 3)][n - 11 + (i % 3)] = bit;
    }
  }

  return modules;
}

/**
 * Chemin SVG des modules noirs, avec quiet zone de 4 modules.
 * Essaie d'abord ECC M (robuste), puis ECC L (capacité) si `ecc` vaut "auto".
 * Retourne null si le texte dépasse la capacité même en L.
 */
export function qrCheminSvg(
  texte: string,
  ecc: Ecc | "auto" = "auto",
): { taille: number; d: string } | null {
  const m = ecc === "auto" ? (qrMatrice(texte, "M") ?? qrMatrice(texte, "L")) : qrMatrice(texte, ecc);
  if (!m) return null;
  const n = m.length;
  const q = 4; // quiet zone
  let d = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (m[y][x]) d += `M${x + q} ${y + q}h1v1h-1z`;
    }
  }
  return { taille: n + 2 * q, d };
}
