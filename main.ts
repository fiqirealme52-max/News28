// News28 — "Saturday 28 November 2026" — one-image world news broadsheet.
// Node 22, stdlib only. Deterministic: no Date, no Math.random.
// Renders at 2x supersampling, box-downsamples to 1024x1024, writes PNG.
// Usage: node main.ts [output-path]   (default /output/entry.png)
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const OUT_W = 1024;
const OUT_H = 1024;
const SS = 2; // supersample factor
const RW = OUT_W * SS;
const RH = OUT_H * SS;

type RGB = [number, number, number];

// ---------- palette ----------
const PAPER: RGB = [246, 241, 227];
const PAPER2: RGB = [240, 233, 214];
const INK: RGB = [26, 26, 26];
const INK_SOFT: RGB = [74, 74, 66];
const NAVY: RGB = [22, 35, 63];
const NAVY2: RGB = [38, 56, 94];
const RED: RGB = [178, 38, 30];
const RED_DARK: RGB = [140, 28, 22];
const CREAM: RGB = [246, 241, 227];
const RULE: RGB = [120, 110, 88];
const WATER: RGB = [205, 224, 231];
const LAND: RGB = [233, 222, 196];
const LAND_LINE: RGB = [150, 136, 104];
const TEAL: RGB = [46, 125, 107];
const OCHRE: RGB = [201, 138, 43];
const BRICK: RGB = [166, 61, 47];
const SLATE: RGB = [61, 90, 128];
const GREEN: RGB = [91, 122, 58];
const GOLD: RGB = [212, 175, 55];
const SKY: RGB = [168, 205, 222];
const SKY_DARK: RGB = [120, 160, 190];

// ---------- canvas ----------
const buf = new Uint8Array(RW * RH * 4);
function fillPaper() {
  for (let i = 0; i < RW * RH; i++) {
    buf[i * 4] = PAPER[0];
    buf[i * 4 + 1] = PAPER[1];
    buf[i * 4 + 2] = PAPER[2];
    buf[i * 4 + 3] = 255;
  }
}
function setPx(rx: number, ry: number, c: RGB) {
  if (rx < 0 || ry < 0 || rx >= RW || ry >= RH) return;
  const i = (ry * RW + rx) * 4;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
  buf[i + 3] = 255;
}
// coordinates in OUTPUT pixels; converted to render pixels internally
function R(v: number): number {
  return Math.round(v * SS);
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB) {
  const x0 = Math.max(0, R(x));
  const y0 = Math.max(0, R(y));
  const x1 = Math.min(RW, R(x + w));
  const y1 = Math.min(RH, R(y + h));
  for (let ry = y0; ry < y1; ry++) {
    let i = (ry * RW + x0) * 4;
    for (let rx = x0; rx < x1; rx++) {
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
      i += 4;
    }
  }
}
function hline(x: number, y: number, w: number, t: number, c: RGB) {
  fillRect(x, y, w, t, c);
}
function vline(x: number, y: number, h: number, t: number, c: RGB) {
  fillRect(x, y, t, h, c);
}
function rectStroke(x: number, y: number, w: number, h: number, t: number, c: RGB) {
  hline(x, y, w, t, c);
  hline(x, y + h - t, w, t, c);
  vline(x, y, h, t, c);
  vline(x + w - t, y, h, t, c);
}
function circle(cx: number, cy: number, r: number, c: RGB) {
  const r0 = R(r);
  const cx0 = R(cx);
  const cy0 = R(cy);
  for (let dy = -r0; dy <= r0; dy++) {
    const dx = Math.floor(Math.sqrt(r0 * r0 - dy * dy));
    for (let x = -dx; x <= dx; x++) setPx(cx0 + x, cy0 + dy, c);
  }
}
function circleStroke(cx: number, cy: number, r: number, t: number, c: RGB) {
  const r0 = R(r);
  const cx0 = R(cx);
  const cy0 = R(cy);
  const t0 = Math.max(1, R(t));
  for (let a = 0; a < 720; a++) {
    const th = (a / 720) * Math.PI * 2;
    const px = Math.round(cx0 + Math.cos(th) * r0);
    const py = Math.round(cy0 + Math.sin(th) * r0);
    for (let dy = 0; dy < t0; dy++)
      for (let dx = 0; dx < t0; dx++) setPx(px + dx, py + dy, c);
  }
}
// thick line by stamping squares along the segment
function line(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(len * SS * 2));
  const half = w / 2;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillRect(x1 + dx * t - half, y1 + dy * t - half, w, w, c);
  }
}
// polyline through points
function polyline(pts: [number, number][], w: number, c: RGB) {
  for (let i = 0; i + 1 < pts.length; i++) line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, c);
}
// scanline polygon fill
function polygon(pts: [number, number][], c: RGB) {
  if (pts.length < 3) return;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minY = Math.max(0, Math.floor(Math.min(...ys)));
  const maxY = Math.min(OUT_H - 1, Math.ceil(Math.max(...ys)));
  for (let y = minY; y <= maxY; y++) {
    const nodes: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        nodes.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    nodes.sort((a, b) => a - b);
    for (let i = 0; i + 1 < nodes.length; i += 2) {
      fillRect(nodes[i], y, nodes[i + 1] - nodes[i], 1, c);
    }
  }
}
function triangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, c: RGB) {
  polygon([[x1, y1], [x2, y2], [x3, y3]], c);
}

// ---------- PNG encode ----------
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(rgb: Uint8Array, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * 3;
      const di = y * (1 + w * 3) + 1 + x * 3;
      raw[di] = rgb[si];
      raw[di + 1] = rgb[si + 1];
      raw[di + 2] = rgb[si + 2];
    }
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
function downsample(): Uint8Array {
  const out = new Uint8Array(OUT_W * OUT_H * 3);
  for (let y = 0; y < OUT_H; y++) {
    for (let x = 0; x < OUT_W; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = (((y * SS + dy) * RW) + (x * SS + dx)) * 4;
          r += buf[i];
          g += buf[i + 1];
          b += buf[i + 2];
        }
      }
      const o = (y * OUT_W + x) * 3;
      const n = SS * SS;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
    }
  }
  return out;
}

// ---------- bitmap font: 8x12 cell, '#' = ink ----------
// Capitals rows 1-10, lowercase x-height rows 4-10, ascenders 1-10, descenders to 11.
const FONT: Record<string, string[]> = {
  "A": ["........","...##...","..#..#..","..#..#..",".#....#.",".#....#.",".#....#.",".######.",".#....#.",".#....#.",".#....#.","........"],
  "B": ["........","#####...","#....#..","#....#..","#....#..","#####...","#....#..","#....#..","#....#..","#....#..","#####...","........"],
  "C": ["........","..####..",".#....#.","#.......","#.......","#.......","#.......","#.......","#.......",".#....#.","..####..","........"],
  "D": ["........","#####...","#....#..","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","#....#..","#####...","........"],
  "E": ["........","#######.","#.......","#.......","#.......","#####...","#.......","#.......","#.......","#.......","#######.","........"],
  "F": ["........","#######.","#.......","#.......","#.......","#####...","#.......","#.......","#.......","#.......","#.......","........"],
  "G": ["........","..####..",".#....#.","#.......","#.......","#.......","#..###..","#....#..","#....#..",".#...#..","..###...","........"],
  "H": ["........","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","#######.","#.....#.","#.....#.","#.....#.","#.....#.","........"],
  "I": ["........","..###...","...#....","...#....","...#....","...#....","...#....","...#....","...#....","...#....","..###...","........"],
  "J": ["........","....###.",".....#..",".....#..",".....#..",".....#..",".....#..",".....#..",".....#..","#....#..",".####...","........"],
  "K": ["........","#....#..","#...#...","#..#....","#.#.....","##......","#.#.....","#..#....","#...#...","#....#..","#....#..","........"],
  "L": ["........","#.......","#.......","#.......","#.......","#.......","#.......","#.......","#.......","#.......","#######.","........"],
  "M": ["........","#.....#.","##...##.","#.#.#.#.","#.#.#.#.","#..#..#.","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","........"],
  "N": ["........","#.....#.","##....#.","#.#...#.","#..#..#.","#...#.#.","#....##.","#.....#.","#.....#.","#.....#.","#.....#.","........"],
  "O": ["........","..####..",".#....#.","#......#","#......#","#......#","#......#","#......#","#......#",".#....#.","..####..","........"],
  "P": ["........","#####...","#....#..","#....#..","#....#..","#####...","#.......","#.......","#.......","#.......","#.......","........"],
  "Q": ["........","..####..",".#....#.","#......#","#......#","#......#","#......#","#...#..#","#....#.#",".#....#.","..####..",".....#.."],
  "R": ["........","#####...","#....#..","#....#..","#....#..","#####...","#..#....","#...#...","#....#..","#....#..","#....#..","........"],
  "S": ["........","..####..",".#....#.","#.......","#.......","..###...","......#.","......#.","......#.",".#....#.","..####..","........"],
  "T": ["........","#######.","...#....","...#....","...#....","...#....","...#....","...#....","...#....","...#....","...#....","........"],
  "U": ["........","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.",".#...#..","..###...","........"],
  "V": ["........","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.",".#...#..",".#...#..","..###...","........"],
  "W": ["........","#.....#.","#.....#.","#.....#.","#.....#.","#..#..#.","#..#..#.","#..#..#.","#.#.#.#.",".#...#..",".#...#..","........"],
  "X": ["........","#.....#.","#.....#.",".#...#..","..#.#...","...#....","...#....","..#.#...",".#...#..","#.....#.","#.....#.","........"],
  "Y": ["........","#.....#.","#.....#.","#.....#.",".#...#..","..#.#...","...#....","...#....","...#....","...#....","...#....","........"],
  "Z": ["........","#######.","......#.",".....#..","....#...","...#....","..#.....",".#......","#.......","#.......","#######.","........"],
  "a": ["........","........","........","........","..####..","#.....#.","......#.","..#####.",".#....#.",".#....#.",".######.","........"],
  "b": ["........","#.......","#.......","#.......","#.####..","##....#.","#.....#.","#.....#.","#.....#.","#.....#.",".#####..","........"],
  "c": ["........","........","........","........","..####..",".#....#.","#.......","#.......","#.......",".#....#.","..####..","........"],
  "d": ["........","......#.","......#.","......#.","..####.#",".#....##","#.....#.","#.....#.","#.....#.",".#....#.","..#####.","........"],
  "e": ["........","........","........","........","..####..",".#....#.","#.....#.","#######.","#.......",".#....#.","..####..","........"],
  "f": ["........","...###..","..#.....","..#.....",".#####..","..#.....","..#.....","..#.....","..#.....","..#.....","..#.....","........"],
  "g": ["........","........","........","........","..####..",".#....#.","#.....#.","#.....#.",".#####..","......#.","..####..","..#....."],
  "h": ["........","#.......","#.......","#.......","#.####..","##....#.","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.","........"],
  "i": ["........","........","...#....","........","..##....","...#....","...#....","...#....","...#....","...#....","..###...","........"],
  "j": ["........","........","....#...","........","...##...","....#...","....#...","....#...","....#...","....#...","...#....","..#....."],
  "k": ["........","#.......","#.......","#.......","#....#..","#...#...","#..#....","#.#.....","#..#....","#...#...","#....#..","........"],
  "l": ["........","..#.....","..#.....","..#.....","..#.....","..#.....","..#.....","..#.....","..#.....","..#.....",".###....","........"],
  "m": ["........","........","........","........","........","##.##...","#.#.#...","#.#.#...","#.#.#...","#.#.#...","#.#.#...","........"],
  "n": ["........","........","........","........","........","#.####..","##....#.","#.....#.","#.....#.","#.....#.","#.....#.","........"],
  "o": ["........","........","........","........","..####..",".#....#.","#.....#.","#.....#.","#.....#.",".#....#.","..####..","........"],
  "p": ["........","........","........","........","#.####..","##....#.","#.....#.","#.....#.","#.....#.","#.####..","#.......","#......."],
  "q": ["........","........","........","........","..####.#",".#....##","#.....#.","#.....#.","#.....#.",".#####..","......#.","......#."],
  "r": ["........","........","........","........","........","#.###...","##...#..","#.......","#.......","#.......","#.......","........"],
  "s": ["........","........","........","........","..####..",".#....#.","#.......","..###...","......#.",".#....#.","..####..","........"],
  "t": ["........","...#....","...#....","...#....",".#####..","...#....","...#....","...#....","...#....","...#.#..","....#...","........"],
  "u": ["........","........","........","........","........","#.....#.","#.....#.","#.....#.","#.....#.","#.....#.",".#####..","........"],
  "v": ["........","........","........","........","........","#.....#.","#.....#.","#.....#.","#.....#.",".#...#..","..###...","........"],
  "w": ["........","........","........","........","........","#.....#.","#.....#.","#..#..#.","#..#..#.",".#.#.#..","..#.#...","........"],
  "x": ["........","........","........","........","........","#.....#.",".#...#..","..#.#...","...#....","..#.#...",".#...#..","........"],
  "y": ["........","........","........","........","........","#.....#.","#.....#.","#.....#.",".#...#..","..#.#...","...#....","..#....."],
  "z": ["........","........","........","........","........","#######.",".....#..","....#...","...#....","..#.....","#######.","........"],
  "0": ["........","..####..",".#....#.","#......#","#......#","#......#","#......#","#......#","#......#",".#....#.","..####..","........"],
  "1": ["........","...#....","..##....",".#.#....","...#....","...#....","...#....","...#....","...#....","...#....","..###...","........"],
  "2": ["........","..####..",".#....#.","......#.","......#.",".....#..","...##...","..#.....",".#......","#.......","#######.","........"],
  "3": ["........","..####..",".#....#.","......#.","......#.","..####..","......#.","......#.","......#.",".#....#.","..####..","........"],
  "4": ["........",".....#..","....##..","...#.#..","..#..#..",".#...#..","#######.",".....#..",".....#..",".....#..",".....#..","........"],
  "5": ["........","#######.","#.......","#.......","#.####..","#.....#.","......#.","......#.","#.....#.",".#...#..","..###...","........"],
  "6": ["........","...###..","..#.....",".#......","#.......","#.####..","#.....#.","#.....#.","#.....#.",".#...#..","..###...","........"],
  "7": ["........","#######.","......#.",".....#..","....#...","...#....","..#.....","..#.....","..#.....","..#.....","..#.....","........"],
  "8": ["........","..###...",".#...#..","#.....#.",".#...#..","..###...",".#...#..","#.....#.","#.....#.",".#...#..","..###...","........"],
  "9": ["........","..###...",".#...#..","#.....#.","#.....#.","#.....#.",".####.#.","......#.",".....#..","....#...","..##....","........"],
  " ": ["........","........","........","........","........","........","........","........","........","........","........","........"],
  ".": ["........","........","........","........","........","........","........","........","........","........",".##.....","........"],
  ",": ["........","........","........","........","........","........","........","........","........","........",".##.....",".#......"],
  ":": ["........","........","........","........","..#.....","..#.....","........","........","..#.....","..#.....","........","........"],
  ";": ["........","........","........","........","..#.....","..#.....","........","........","..#.....","..#.....",".#......","........"],
  "!": ["........","..#.....","..#.....","..#.....","..#.....","..#.....","..#.....","..#.....","........","..#.....","........","........"],
  "?": ["........","..####..",".#....#.","......#.",".....#..","....#...","...#....","........","...#....","...#....","........","........"],
  "'": ["........","..#.....","..#.....",".#......","........","........","........","........","........","........","........","........"],
  "’": ["........","..#.....","..#.....",".#......","........","........","........","........","........","........","........","........"],
  "\"": ["........",".#..#...",".#..#...",".#..#...","........","........","........","........","........","........","........","........"],
  "-": ["........","........","........","........","........","........",".#####..","........","........","........","........","........"],
  "|": ["........","...#....","...#....","...#....","...#....","...#....","...#....","...#....","...#....","...#....","...#....","........"],
  "–": ["........","........","........","........","........","........",".######.","........","........","........","........","........"],
  "—": ["........","........","........","........","........","........","#######.","........","........","........","........","........"],
  "(": ["........","....#...","...#....","..#.....","..#.....","..#.....","..#.....","..#.....","..#.....","...#....","....#...","........"],
  ")": ["........","...#....","....#...",".....#..",".....#..",".....#..",".....#..",".....#..",".....#..","....#...","...#....","........"],
  "/": ["........","......#.",".....#..","....#...","...#....","..#.....","..#.....",".#......",".#......","#.......","#.......","........"],
  "%": ["........","##...#..","##..#...","...#....","..#.....",".#...##.","....##..","........","........","........","........","........"],
  "$": ["........","...#....","..####..",".#.#.#..",".#.#....","..###...","...#.#..","....#.#.","..#.#.#.","..####..","...#....","........"],
  "#": ["........",".#..#...",".#..#...","######..",".#..#...",".#..#...","######..",".#..#...",".#..#...","........","........","........"],
  "*": ["........","........","........","........",".#...#..","..###...","#######.","..###...",".#...#..","........","........","........"],
  "+": ["........","........","........","........","...#....","...#....",".#####..","...#....","...#....","........","........","........"],
  "=": ["........","........","........","........","........",".######.","........",".######.","........","........","........","........"],
  "·": ["........","........","........","........","........","........","...##...","........","........","........","........","........"],
  "~": ["........","........","........","........","........","..#.#...",".#.#.#..","........","........","........","........","........"],
  "_": ["........","........","........","........","........","........","........","........","........","........","........","#######."],
};
const FONT_FALLBACK = FONT["?"] ?? FONT["X"];

// ---------- text rendering ----------
interface TextOpts {
  scale?: number;      // glyph cell = 8*scale wide, 12*scale tall (output px)
  color?: RGB;
  bold?: boolean;      // extra 1-output-px horizontal pass
  italic?: boolean;    // shear rows
  align?: "left" | "center" | "right";
  tracking?: number;   // extra output px between glyphs
}
function glyphAdvance(scale: number, tracking: number): number {
  return 8 * scale + tracking;
}
function textWidth(s: string, scale = 1, tracking = 0): number {
  let w = 0;
  for (const ch of s) w += glyphAdvance(scale, tracking);
  return w - tracking; // no trailing tracking
}
function drawGlyph(ch: string, x: number, y: number, scale: number, c: RGB, bold: boolean, italic: boolean) {
  const g = FONT[ch] ?? FONT_FALLBACK;
  const s = scale * SS;
  const x0 = R(x);
  const y0 = R(y);
  const shear = italic ? 0.22 : 0;
  for (let row = 0; row < 12; row++) {
    const line = g[row];
    const shift = Math.round(row * shear * s);
    for (let col = 0; col < 8; col++) {
      if (line[col] !== "#") continue;
      const px = x0 + col * s + shift;
      const py = y0 + row * s;
      for (let dy = 0; dy < s; dy++) {
        for (let dx = 0; dx < s; dx++) {
          setPx(px + dx, py + dy, c);
          if (bold) setPx(px + dx + SS, py + dy, c);
        }
      }
    }
  }
}
function drawText(x: number, y: number, s: string, o: TextOpts = {}): number {
  const scale = o.scale ?? 1;
  const color = o.color ?? INK;
  const bold = o.bold ?? false;
  const italic = o.italic ?? false;
  const tracking = o.tracking ?? 0;
  const adv = glyphAdvance(scale, tracking);
  let startX = x;
  if (o.align === "center") startX = x - textWidth(s, scale, tracking) / 2;
  else if (o.align === "right") startX = x - textWidth(s, scale, tracking);
  // quantize to even render px so 1px strokes stay crisp after downsample
  let cx = Math.round(startX * SS) / SS;
  for (const ch of s) {
    drawGlyph(ch, cx, y, scale, color, bold, italic);
    cx += adv;
  }
  return textWidth(s, scale, tracking);
}
// greedy word wrap; returns lines that fit maxWidth
function wrapText(s: string, maxWidth: number, scale = 1, tracking = 0): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? cur + " " + w : w;
    if (textWidth(test, scale, tracking) <= maxWidth || !cur) cur = test;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}
// draw wrapped text, returns height used
function drawWrapped(x: number, y: number, s: string, maxWidth: number, o: TextOpts & { lineHeight?: number; maxLines?: number } = {}): number {
  const scale = o.scale ?? 1;
  const lh = o.lineHeight ?? 12 * scale;
  const lines = wrapText(s, maxWidth, scale, o.tracking ?? 0);
  const n = o.maxLines ? Math.min(lines.length, o.maxLines) : lines.length;
  for (let i = 0; i < n; i++) drawText(x, y + i * lh, lines[i], o);
  return n * lh;
}

// ---------- content (all verified Sat 28 Nov 2026; see SPEC.md) ----------
interface Card {
  n: number;
  kicker: string;   // REGION · CITY
  headline: string; // <= 60 chars
  body: string;     // <= ~92 chars
  meta: string;     // time + sources
  status: "OFFICIAL" | "CONFIRMED" | "REPORTED" | "CLAIM";
  lat: number;
  lon: number;
}

const HERO: Card = {
  n: 1,
  kicker: "LOCAL VOTE · TAIWAN",
  headline: "KMT keeps Taipei; DPP doubles to 10",
  body: "Chiang (KMT) 781,312 votes, 53.7%, beat Shen (DPP) 664,586, 45.7%. Nuclear referendum passed, 61.99% for. 33 Chinese aircraft + 8 warships circled the island.",
  meta: "08:00 UTC polls close · Focus Taiwan/CNA · AP · Reuters",
  status: "CONFIRMED",
  lat: 25.03,
  lon: 121.56,
};
const HERO_SEATS: [string, number, RGB][] = [
  ["KMT 11", 11, [43, 94, 167]],
  ["1", 1, [120, 120, 110]],
  ["DPP 10", 10, [46, 125, 107]],
];

const CARDS: Card[] = [
  {
    n: 2, kicker: "STATE VOTE · VICTORIA",
    headline: "Coalition wins; Wilson, 36, first woman premier",
    body: "Ends 12 years of Labor. Carroll conceded by 20:30 AEDT, losing his own seat Niddrie.",
    meta: "09:30 UTC · ABC · Guardian", status: "CONFIRMED",
    lat: -37.81, lon: 144.96,
  },
  {
    n: 3, kicker: "BLAST · KUNAR",
    headline: "School blast kills 10, hurts 110, most children",
    body: "School in Andar Ser, Asadabad, ~10:00 local. Depot blast; ministry blames negligence.",
    meta: "05:30 UTC · AP · Reuters", status: "CONFIRMED",
    lat: 34.9, lon: 71.1,
  },
  {
    n: 4, kicker: "WAR · RUSSIA",
    headline: "Moscow claims 1,246 drones downed in a day",
    body: "400+ aimed at Moscow, 123 downed near the city. Ukraine: 162 launched, 141 downed.",
    meta: "Sat morning · Reuters", status: "CLAIM",
    lat: 55.75, lon: 37.61,
  },
  {
    n: 5, kicker: "AIR STRIKE · MYANMAR",
    headline: "Wedding strike kills 21, incl. 5 children",
    body: "Moe Bye, Sat afternoon; army bombs; 30-40+ wounded. Mrauk-U: ~28 killed.",
    meta: "Sat afternoon · AFP · BBC", status: "REPORTED",
    lat: 19.7, lon: 97.1,
  },
  {
    n: 6, kicker: "POLITICS · ISRAEL",
    headline: "Netanyahu offers Eisenkot first turn as PM",
    body: "Eisenkot PM first, Netanyahu alternate. Likud largest but short; mandate to 6 Dec.",
    meta: "Sat evening · CNN · Reuters", status: "OFFICIAL",
    lat: 31.77, lon: 35.21,
  },
  {
    n: 7, kicker: "QUAKE · LOS ANGELES",
    headline: "M5.0 quake rattles LA; 40+ aftershocks",
    body: "09:30 PT, 3.7 mi off Manhattan Beach. No major damage; LAX glass shattered.",
    meta: "17:30 UTC · USGS · CNN", status: "CONFIRMED",
    lat: 34.05, lon: -118.24,
  },
  {
    n: 8, kicker: "PARADE · NEW YORK",
    headline: "Macy's 100th parade marches — a day late",
    body: "First-ever postponement after Thu nor'easter. Marched Sat 08:30-noon; 1,000 clowns.",
    meta: "13:30 UTC · AP · NBC", status: "CONFIRMED",
    lat: 40.71, lon: -74.0,
  },
  {
    n: 9, kicker: "COURT · FALKLANDS",
    headline: "ITLOS rejects Argentina bid, 18-3; Sea Lion oil goes ahead",
    body: "Sea Lion ~1.7bn barrels, 130 mi off Port Stanley. Drilling not before Mar 2027.",
    meta: "Sat · UN News · Reuters", status: "OFFICIAL",
    lat: -51.69, lon: -57.85,
  },
  {
    n: 10, kicker: "FOOTBALL · MONTEVIDEO",
    headline: "Palmeiras beat Estudiantes 1-0 for 4th Libertadores",
    body: "Estadio Centenario. Ramon Sosa 52' (Arias flick, Arthur cross). Kick-off 20:00 UTC.",
    meta: "20:00 UTC · FIFA · Reuters", status: "CONFIRMED",
    lat: -34.9, lon: -56.16,
  },
  {
    n: 11, kicker: "FUNERAL · EASTERN CAPE",
    headline: "South Africa buries Mlambo-Ngcuka",
    body: "State funeral, eXesi Village, 09:00. Ramaphosa eulogised her; died 20 Nov, aged 71.",
    meta: "07:00 UTC · SAnews", status: "OFFICIAL",
    lat: -32.7, lon: 26.9,
  },
  {
    n: 12, kicker: "SPACE · TIANGONG",
    headline: "China hands over space station crew; first foreigner aboard",
    body: "Shenzhou-23/24 handover. Pakistani Zeeshan Ali, first foreigner aboard, returns.",
    meta: "Sat · CMSA via Xinhua", status: "OFFICIAL",
    lat: 40.96, lon: 100.29,
  },
  {
    n: 13, kicker: "MIGRANTS · CRETE",
    headline: "~1,000 reach Crete in a day; 2 dead off Gavdos",
    body: "2 dead, 41 rescued off Gavdos; 12+ rescue operations. AP: 1,200+ over Fri+Sat.",
    meta: "Sat · Reuters · AP", status: "CONFIRMED",
    lat: 35.24, lon: 24.81,
  },
];

const ALSO_ON: string[] = [
  "14. Black Friday: US online sales hit $13.1bn — Adobe",
  "15. Kamchatka M6.7, 13:15 UTC; no damage — USGS",
  "16. Albania: thousands march in Tirana against Rama — AP",
  "17. Kyiv marks Holodomor Remembrance Day — AP",
  "18. Kyiv drone attack kills 1 woman, 47; 5 hurt — police",
  "19. Bryansk: drone hits a company bus; 9 wounded — AP",
  "20. Saudi downs Houthi missile aimed at Riyadh — Reuters",
  "21. West Bank: settlers beat power workers; 9 held — WAFA",
  "22. 8 nations urge Palestinian vote in Q1 2027 — Reuters",
  "23. Beach soccer AFCON: Senegal beat Ghana 4-2 — CAF",
  "24. WHO: measles surging in SE Asia, 4.6m cases in 2025",
  "25. Virginia measles: 230 cases, most since 1988 — VDH",
  "26. Wyoming: 12-20 in of snow; gusts 65 mph — NWS",
  "27. Kazakhstan storm warning: all 17 regions — Kazhydromet",
  "28. Peru/Ecuador floods: Piura 143mm; 400 rescued — AP",
  "29. Honduras bus crash kills 9, hurts 28 — Reuters",
  "30. ~175,000 flee clashes in South Kivu — Actualite.cd",
  "31. Algeria votes in local elections; turnout 34.5% — APS",
  "32. Nigeria tests voting machines in 17,676 units — INEC",
  "33. Sarawak: GPS takes record 29 seats unopposed — Bernama",
  "34. Small Business Saturday: 36m US firms in focus — SBA",
  "35. Braves re-sign Mahle for $40m over 2 years — Reuters",
  "36. Qatar GP: Russell takes pole, 1:21.695 — F1",
  "37. NHK Trophy: Malinin wins in Tokyo, 305.31 — Reuters",
  "38. All Blacks sink England 26-8 at Twickenham — Reuters",
  "39. Davis Cup: Alcaraz powers Spain past Britain 2-0 — AP",
  "40. Christchurch Test: NZ 356, India 116-6 — ICC",
];

const DATE_CHECK_LINES: string[] = [
  "Spain votes — Sun 29 · United Fidelity Bank fails — Fri 27 · Uganda Ebola trial — Fri 27 · Kenya cult verdict — Fri 27",
  "Nizhyn strike — Fri 27 · Magway school strike — Thu 26 · Black Friday shopping — Fri 27",
  "Only Adobe's $13.1bn Black Friday tally, announced Sat, is in.",
];

const REGIONS_LINE =
  "REGIONS — E. Asia 3 · Oceania 2 · C. Asia 2 · Europe 10 · SE Asia 3 · M. East 3 · N. America 7 · S. America 2 · S. Atlantic 1 · Africa 5 · C. America 1 · W. Asia 1";

const TIMELINE = "05:30 KUNAR · 08:00 TAIWAN VOTE · 09:30 VICTORIA · 13:15 KAMCHATKA · 13:30 MACY'S · 17:30 LA QUAKE · 20:00 LIBERTADORES";

// ---------- scenes (flat illustration, drawn into a box) ----------
function sceneBase(x: number, y: number, w: number, h: number, sky: RGB, ground: RGB) {
  fillRect(x, y, w, h, sky);
  fillRect(x, y + h - 10, w, 10, ground);
}
function drawScene(n: number, x: number, y: number, w: number, h: number) {
  const cx = x + w / 2;
  switch (n) {
    case 1: { // Taipei 101
      sceneBase(x, y, w, h, SKY, [214, 200, 170]);
      const bw = w * 0.34;
      const tiers = 7;
      const th = (h - 34) / tiers;
      for (let i = 0; i < tiers; i++) {
        const topW = bw * (0.45 + 0.55 * (i / tiers));
        const botW = bw * (0.55 + 0.45 * (i / tiers));
        const ty = y + 8 + i * th;
        polygon(
          [[cx - topW / 2, ty], [cx + topW / 2, ty], [cx + botW / 2, ty + th], [cx - botW / 2, ty + th]],
          i % 2 ? NAVY2 : NAVY
        );
        fillRect(cx - topW / 2, ty, topW, 1.5, GOLD);
      }
      fillRect(cx - 3, y + 2, 6, 6, GOLD); // spire tip
      // ballot box + flag at base
      fillRect(x + 8, y + h - 26, 22, 16, CREAM);
      rectStroke(x + 8, y + h - 26, 22, 16, 1, INK);
      fillRect(x + 14, y + h - 30, 10, 4, RED);
      fillRect(x + w - 34, y + h - 30, 24, 16, RED);
      fillRect(x + w - 34, y + h - 30, 10, 8, NAVY);
      circle(x + w - 29, y + h - 26, 2.5, CREAM);
      break;
    }
    case 2: { // Victoria parliament
      sceneBase(x, y, w, h, SKY, GREEN);
      triangle(cx - 52, y + 26, cx + 52, y + 26, cx, y + 8, NAVY);
      fillRect(cx - 56, y + 26, 112, 4, NAVY);
      for (let i = 0; i < 5; i++) fillRect(cx - 48 + i * 22, y + 30, 7, h - 42, NAVY2);
      fillRect(cx - 56, y + h - 14, 112, 4, NAVY);
      fillRect(x + 8, y + h - 24, 20, 14, CREAM);
      rectStroke(x + 8, y + h - 24, 20, 14, 1, INK);
      fillRect(x + 13, y + h - 28, 10, 4, RED);
      break;
    }
    case 3: { // Kunar school + mountains
      sceneBase(x, y, w, h, SKY, [190, 180, 150]);
      triangle(x, y + h - 10, x + w * 0.3, y + 12, x + w * 0.55, y + h - 10, [140, 155, 175]);
      triangle(x + w * 0.4, y + h - 10, x + w * 0.72, y + 18, x + w, y + h - 10, [120, 138, 162]);
      fillRect(cx - 34, y + h - 34, 68, 24, CREAM);
      triangle(cx - 40, y + h - 34, cx + 40, y + h - 34, cx, y + h - 52, BRICK);
      fillRect(cx - 5, y + h - 22, 10, 12, NAVY);
      fillRect(cx - 26, y + h - 30, 10, 8, SKY_DARK);
      fillRect(cx + 16, y + h - 30, 10, 8, SKY_DARK);
      circle(x + w - 16, y + 10, 6, GOLD);
      break;
    }
    case 4: { // drones in night sky
      fillRect(x, y, w, h, [24, 32, 54]);
      for (let i = 0; i < 14; i++) {
        const sx = x + 8 + ((i * 37) % (w - 16));
        const sy = y + 6 + ((i * 23) % 26);
        fillRect(sx, sy, 1.5, 1.5, CREAM);
      }
      // radar arcs (small, bottom-anchored)
      circleStroke(cx, y + h - 8, 22, 1.5, TEAL);
      circleStroke(cx, y + h - 8, 14, 1.5, TEAL);
      circleStroke(cx, y + h - 8, 7, 1.5, TEAL);
      // drones: small X with rotor dots
      const drones: [number, number][] = [[0.25, 0.3], [0.6, 0.22], [0.8, 0.45]];
      for (const [fx, fy] of drones) {
        const dx = x + w * fx;
        const dy = y + h * fy;
        line(dx - 7, dy - 3, dx + 7, dy + 3, 1.5, CREAM);
        line(dx - 7, dy + 3, dx + 7, dy - 3, 1.5, CREAM);
        circle(dx - 8, dy - 4, 2, GOLD);
        circle(dx + 8, dy - 4, 2, GOLD);
        circle(dx, dy, 2.5, RED);
      }
      fillRect(x, y + h - 6, w, 6, [30, 40, 60]);
      break;
    }
    case 5: { // Myanmar village hall
      sceneBase(x, y, w, h, SKY, GREEN);
      triangle(x, y + h - 10, x + w * 0.35, y + 16, x + w * 0.6, y + h - 10, [110, 140, 90]);
      fillRect(cx - 38, y + h - 32, 76, 22, [196, 170, 120]);
      triangle(cx - 44, y + h - 32, cx + 44, y + h - 32, cx, y + h - 50, BRICK);
      fillRect(cx - 6, y + h - 20, 12, 10, NAVY);
      for (let i = 0; i < 3; i++) {
        fillRect(x + 10 + i * 12, y + h - 22, 3, 12, CREAM);
        circle(x + 11.5 + i * 12, y + h - 24, 2, GOLD);
      }
      circle(x + w - 14, y + 10, 6, GOLD);
      break;
    }
    case 6: { // two podiums
      sceneBase(x, y, w, h, SKY, [214, 200, 170]);
      fillRect(cx - 58, y + 14, 116, h - 28, [210, 198, 168]);
      rectStroke(cx - 58, y + 14, 116, h - 28, 1, RULE);
      fillRect(cx - 50, y + 18, 100, 3, NAVY);
      // podiums
      fillRect(cx - 44, y + h - 30, 30, 20, NAVY);
      fillRect(cx + 14, y + h - 30, 30, 20, TEAL);
      fillRect(cx - 44, y + h - 34, 30, 4, CREAM);
      fillRect(cx + 14, y + h - 34, 30, 4, CREAM);
      line(cx - 30, y + h - 34, cx - 26, y + h - 44, 1.5, INK);
      line(cx + 28, y + h - 34, cx + 32, y + h - 44, 1.5, INK);
      circle(cx - 26, y + h - 45, 2, INK);
      circle(cx + 32, y + h - 45, 2, INK);
      break;
    }
    case 7: { // LA quake
      sceneBase(x, y, w, h, SKY, [200, 190, 165]);
      fillRect(x + 10, y + 8, 26, h - 26, SLATE);
      fillRect(x + 42, y + 16, 22, h - 34, NAVY2);
      fillRect(x + 70, y + 4, 30, h - 22, SLATE);
      // leaning building (quake damage)
      polygon([[x + w - 50, y + 14], [x + w - 24, y + 8], [x + w - 20, y + h - 18], [x + w - 46, y + h - 18]], NAVY2);
      for (let i = 0; i < 4; i++) fillRect(x + 14 + i * 5, y + 14, 3, 4, GOLD);
      // crack
      polyline([[x + 8, y + h - 10], [x + w * 0.3, y + h - 18], [x + w * 0.5, y + h - 8], [x + w * 0.75, y + h - 16], [x + w - 6, y + h - 10]], 2, INK);
      break;
    }
    case 8: { // Macy's balloon
      sceneBase(x, y, w, h, SKY, [214, 200, 170]);
      fillRect(x + 6, y + h - 22, 16, 12, SLATE);
      fillRect(x + w - 26, y + h - 26, 20, 16, NAVY2);
      // balloon
      circle(cx, y + 22, 16, RED);
      circle(cx - 5, y + 18, 5, CREAM);
      triangle(cx - 4, y + 36, cx + 4, y + 36, cx, y + 44, RED);
      fillRect(cx - 7, y + 46, 14, 6, OCHRE);
      // confetti
      const conf: [number, number, RGB][] = [[0.15, 0.3, GOLD], [0.3, 0.55, TEAL], [0.7, 0.3, BRICK], [0.85, 0.6, GOLD], [0.5, 0.7, SLATE]];
      for (const [fx, fy, c] of conf) fillRect(x + w * fx, y + h * fy, 3, 3, c);
      break;
    }
    case 9: { // oil rig at sea
      fillRect(x, y, w, h, SKY);
      fillRect(x, y + h * 0.55, w, h * 0.45, [90, 140, 175]);
      fillRect(x, y + h * 0.55, w, 2, CREAM);
      // rig
      fillRect(cx - 34, y + 18, 68, 8, NAVY);
      fillRect(cx - 28, y + 26, 6, h * 0.4, NAVY);
      fillRect(cx + 22, y + 26, 6, h * 0.4, NAVY);
      triangle(cx - 6, y + 18, cx + 6, y + 18, cx, y + 2, BRICK);
      fillRect(cx + 10, y + 8, 18, 10, OCHRE);
      // waves
      polyline([[x + 6, y + h - 14], [x + 26, y + h - 18], [x + 46, y + h - 14], [x + 66, y + h - 18], [x + 86, y + h - 14]], 1.5, CREAM);
      circle(x + w - 14, y + 10, 6, GOLD);
      break;
    }
    case 10: { // stadium + trophy
      sceneBase(x, y, w, h, SKY, GREEN);
      // stands
      fillRect(x + 8, y + 10, w - 16, 22, NAVY);
      for (let i = 0; i < 8; i++) fillRect(x + 12 + i * ((w - 28) / 8), y + 14, 6, 14, i % 2 ? GOLD : CREAM);
      fillRect(x + 8, y + 32, w - 16, 4, CREAM);
      // trophy
      const tx = cx;
      const ty = y + h - 34;
      polygon([[tx - 9, ty], [tx + 9, ty], [tx + 6, ty + 10], [tx - 6, ty + 10]], GOLD);
      fillRect(tx - 2, ty + 10, 4, 6, GOLD);
      fillRect(tx - 7, ty + 16, 14, 3, GOLD);
      circle(tx - 11, ty + 3, 3, GOLD);
      circle(tx + 11, ty + 3, 3, GOLD);
      // ball
      circle(x + w - 20, y + h - 20, 6, CREAM);
      circleStroke(x + w - 20, y + h - 20, 6, 1, INK);
      fillRect(x + w - 22, y + h - 22, 3, 3, INK);
      break;
    }
    case 11: { // mission church + flowers
      sceneBase(x, y, w, h, SKY, GREEN);
      fillRect(cx - 30, y + h - 32, 60, 22, CREAM);
      rectStroke(cx - 30, y + h - 32, 60, 22, 1, RULE);
      triangle(cx - 34, y + h - 32, cx + 34, y + h - 32, cx, y + h - 48, BRICK);
      fillRect(cx - 4, y + h - 46, 8, 14, CREAM);
      rectStroke(cx - 4, y + h - 46, 8, 14, 1, RULE);
      fillRect(cx - 1, y + h - 58, 2, 12, INK);
      fillRect(cx - 4, y + h - 54, 8, 2, INK);
      // flowers
      const fl: [number, RGB][] = [[0.15, RED], [0.3, GOLD], [0.7, RED], [0.85, GOLD]];
      for (const [fx, c] of fl) {
        circle(x + w * fx, y + h - 16, 3, c);
        circle(x + w * fx, y + h - 16, 1.2, CREAM);
      }
      // flag at half-mast
      line(x + w - 12, y + 6, x + w - 12, y + h - 12, 1.5, INK);
      fillRect(x + w - 12, y + 14, 14, 8, SLATE);
      break;
    }
    case 12: { // space station
      fillRect(x, y, w, h, [18, 26, 48]);
      for (let i = 0; i < 16; i++) {
        const sx = x + 6 + ((i * 41) % (w - 12));
        const sy = y + 4 + ((i * 29) % (h - 16));
        fillRect(sx, sy, 1.5, 1.5, CREAM);
      }
      // earth curve (just a sliver at the bottom)
      circle(cx, y + h + 42, 46, [70, 130, 180]);
      fillRect(cx - 46, y + h - 8, 92, 8, [70, 130, 180]);
      // station (bigger)
      fillRect(cx - 40, y + 14, 26, 8, SLATE);
      fillRect(cx + 14, y + 14, 26, 8, SLATE);
      fillRect(cx - 14, y + 10, 28, 16, CREAM);
      fillRect(cx - 14, y + 10, 28, 2, GOLD);
      circle(cx, y + 18, 3.5, TEAL);
      fillRect(cx - 2, y + 26, 4, 9, CREAM);
      break;
    }
    case 13: { // boats off Crete
      fillRect(x, y, w, h, SKY);
      fillRect(x, y + h * 0.55, w, h * 0.45, [90, 140, 175]);
      // boat 1
      polygon([[x + 12, y + h - 22], [x + 52, y + h - 22], [x + 46, y + h - 12], [x + 18, y + h - 12]], BRICK);
      triangle(x + 30, y + h - 22, x + 30, y + h - 44, x + 48, y + h - 22, CREAM);
      line(x + 30, y + h - 44, x + 30, y + h - 22, 1.5, INK);
      // boat 2
      polygon([[x + w - 56, y + h - 18], [x + w - 20, y + h - 18], [x + w - 26, y + h - 10], [x + w - 50, y + h - 10]], NAVY);
      triangle(x + w - 40, y + h - 18, x + w - 40, y + h - 36, x + w - 24, y + h - 18, OCHRE);
      // waves
      polyline([[x + 6, y + h - 8], [x + 30, y + h - 11], [x + 54, y + h - 8], [x + 78, y + h - 11], [x + w - 6, y + h - 8]], 1.5, CREAM);
      circle(x + w - 14, y + 10, 6, GOLD);
      break;
    }
  }
}

// ---------- world map ----------
const CONTINENTS: [number, number][][] = [
  // North America
  [[-168,65],[-150,70],[-130,70],[-120,70],[-105,68],[-95,69],[-85,66],[-80,62],[-75,62],[-65,60],[-55,52],[-60,47],[-70,44],[-75,38],[-80,32],[-81,26],[-85,29],[-90,21],[-95,18],[-90,14],[-83,9],[-79,9],[-85,15],[-92,15],[-97,16],[-105,20],[-110,23],[-115,29],[-120,34],[-125,40],[-124,48],[-130,56],[-145,60],[-158,58],[-165,60],[-168,65]],
  // South America
  [[-79,9],[-77,4],[-80,-3],[-81,-6],[-77,-12],[-72,-18],[-70,-23],[-70,-30],[-72,-37],[-73,-44],[-70,-52],[-66,-55],[-65,-45],[-62,-39],[-57,-34],[-52,-32],[-48,-28],[-41,-23],[-35,-9],[-35,-6],[-43,-3],[-50,0],[-52,4],[-58,6],[-62,9],[-70,11],[-77,8],[-79,9]],
  // Africa
  [[-6,35],[0,36],[10,37],[11,34],[20,32],[30,31],[32,31],[35,28],[38,22],[40,15],[43,12],[48,11],[51,12],[46,5],[41,-2],[40,-10],[38,-18],[35,-24],[32,-29],[28,-33],[20,-35],[16,-29],[12,-18],[9,-1],[9,4],[4,6],[-8,4],[-13,8],[-17,15],[-17,20],[-15,27],[-10,31],[-6,35]],
  // Eurasia
  [[-10,36],[-9,43],[-2,48],[0,51],[3,53],[8,57],[10,59],[18,56],[21,55],[24,59],[30,62],[32,68],[40,68],[50,69],[60,69],[68,73],[75,72],[85,75],[100,77],[110,74],[120,73],[130,72],[140,72],[150,70],[160,70],[170,67],[178,66],[178,64],[170,60],[162,56],[158,52],[150,59],[142,54],[140,46],[135,43],[130,42],[127,40],[122,38],[120,32],[115,28],[110,21],[108,18],[105,10],[103,8],[100,8],[98,12],[94,17],[91,22],[88,22],[85,19],[80,15],[77,8],[75,12],[72,20],[68,23],[66,25],[62,25],[58,26],[56,27],[52,28],[50,29],[48,30],[44,30],[42,29],[39,28],[36,30],[36,36],[33,36],[30,36],[27,37],[23,36],[22,37],[19,40],[15,44],[12,44],[8,44],[3,43],[0,38],[-2,37],[-6,36],[-10,36]],
  // Australia
  [[113,-22],[114,-30],[115,-33],[118,-35],[124,-33],[129,-32],[132,-32],[135,-35],[138,-35],[140,-38],[145,-38],[150,-37],[153,-32],[153,-27],[150,-22],[146,-19],[142,-15],[142,-11],[137,-12],[135,-15],[132,-12],[130,-13],[126,-14],[122,-17],[118,-20],[113,-22]],
  // UK
  [[-5,50],[-3,53],[-5,56],[-3,58],[-1,57],[0,53],[1,51],[-3,50],[-5,50]],
  // Greenland
  [[-45,60],[-40,64],[-32,68],[-22,70],[-20,74],[-30,76],[-45,76],[-55,74],[-58,70],[-55,64],[-50,60],[-45,60]],
  // Japan
  [[130,31],[132,33],[135,34],[137,35],[139,37],[141,39],[141,42],[143,44],[145,44],[143,42],[141,39],[139,36],[137,34],[134,34],[131,33],[130,31]],
  // New Zealand
  [[167,-45],[170,-42],[173,-40],[175,-38],[177,-38],[178,-38],[176,-40],[174,-42],[171,-44],[168,-46],[167,-45]],
];
function drawMap(mx: number, my: number, mw: number, mh: number) {
  fillRect(mx, my, mw, mh, WATER);
  const px = (lon: number) => mx + ((lon + 180) / 360) * mw;
  const py = (lat: number) => my + ((78 - lat) / 136) * mh;
  for (const cont of CONTINENTS) {
    const pts: [number, number][] = cont.map(([lo, la]) => [px(lo), py(la)]);
    polygon(pts, LAND);
    polyline([...pts, pts[0]], 0.75, LAND_LINE);
  }
  // pins for all 13 heroes
  const all: Card[] = [HERO, ...CARDS];
  const offsets: Record<number, [number, number]> = {
    1: [2, -13], 3: [0, -13], 4: [0, -13], 5: [0, -13], 6: [8, 8],
    12: [-2, -13], 13: [-14, -11],
  };
  for (const c of all) {
    const [dx, dy] = offsets[c.n] ?? [0, -13];
    const cxp = px(c.lon);
    const cyp = py(c.lat);
    circle(cxp, cyp, 2.5, RED);
    const bx = cxp + dx - 9;
    const by = cyp + dy - 6;
    fillRect(bx, by, 18, 12, NAVY);
    rectStroke(bx, by, 18, 12, 1, CREAM);
    const label = String(c.n);
    drawText(bx + 9, by + 0.5, label, { scale: 1, color: CREAM, align: "center", bold: true });
  }
}

// ---------- layout ----------
const M = 16; // margin
const CW = OUT_W - 2 * M; // 992 content width

const STAMP_COLORS: Record<Card["status"], RGB> = {
  CONFIRMED: NAVY,
  OFFICIAL: TEAL,
  REPORTED: OCHRE,
  CLAIM: RED,
};

function drawStamp(x: number, y: number, status: Card["status"]) {
  const w = textWidth(status, 1, 0) + 8;
  fillRect(x, y, w, 12, STAMP_COLORS[status]);
  drawText(x + 4, y + 0.5, status, { scale: 1, color: CREAM, bold: true });
  return w;
}

function drawCard(c: Card, x: number, y: number) {
  const w = 242;
  const h = 140;
  rectStroke(x, y, w, h, 1, RULE);
  // scene
  drawScene(c.n, x + 1, y + 1, w - 2, 46);
  // number badge on scene
  fillRect(x + 3, y + 3, 15, 14, NAVY);
  drawText(x + 10.5, y + 3.5, String(c.n), { scale: 1, color: CREAM, align: "center", bold: true });
  // status stamp on scene, top right
  const sw = textWidth(c.status, 1, 0) + 8;
  drawStamp(x + w - sw - 3, y + 3, c.status);
  // kicker
  drawText(x + 6, y + 51, c.kicker, { scale: 1, color: INK, bold: true });
  // headline (2 lines max)
  drawWrapped(x + 6, y + 65, c.headline, w - 12, { scale: 1, bold: true, lineHeight: 12, maxLines: 2 });
  // body (3 lines max)
  drawWrapped(x + 6, y + 92, c.body, w - 12, { scale: 1, color: INK_SOFT, lineHeight: 11, maxLines: 3 });
  // meta
  drawText(x + 6, y + 128, c.meta, { scale: 1, color: INK_SOFT });
}

function drawHero() {
  const x = M, y = 156, w = 600, h = 176;
  rectStroke(x, y, w, h, 1, RULE);
  // number badge + kicker
  fillRect(x + 8, y + 8, 16, 16, NAVY);
  drawText(x + 16, y + 9, "1", { scale: 1, color: CREAM, align: "center", bold: true });
  drawText(x + 28, y + 10, HERO.kicker, { scale: 1, color: INK, bold: true });
  drawStamp(x + w - textWidth(HERO.status, 1, 0) - 16, y + 8, HERO.status);
  // headline, scale 2, 3 lines
  drawWrapped(x + 8, y + 30, HERO.headline, 370, { scale: 2, bold: true, lineHeight: 21, maxLines: 3 });
  // seat bar
  const barX = x + 8, barY = y + 97, barW = 370, barH = 14;
  let bx = barX;
  for (const [label, seats, col] of HERO_SEATS) {
    const segW = (barW * seats) / 22;
    fillRect(bx, barY, segW, barH, col);
    drawText(bx + segW / 2, barY + 1.5, label, { scale: 1, color: CREAM, align: "center", bold: true });
    bx += segW;
  }
  rectStroke(barX, barY, barW, barH, 1, INK);
  // body
  drawWrapped(x + 8, y + 117, HERO.body, 370, { scale: 1, color: INK_SOFT, lineHeight: 11, maxLines: 4 });
  // meta
  drawText(x + 8, y + 164, "08:00 UTC · Focus Taiwan · AP · Reuters", { scale: 1, color: INK_SOFT });
  // scene
  drawScene(1, x + 388, y + 8, 204, 160);
}

function drawMapPanel() {
  const x = 624, y = 156, w = 384, h = 176;
  rectStroke(x, y, w, h, 1, RULE);
  drawText(x + 8, y + 8, "WHERE IT HAPPENED", { scale: 1, color: INK, bold: true });
  drawMap(x + 8, y + 24, 368, 108);
  drawWrapped(x + 8, y + 136, REGIONS_LINE, 368, { scale: 1, color: INK_SOFT, lineHeight: 10, maxLines: 4 });
}

// ---------- vector stroke font (masthead title only) ----------
// Grid y 0..24 (baseline 20, cap top 2, x-top 9, descender 24). Polylines, single-stroke style.
interface VecGlyph { w: number; strokes: [number, number][][]; }
const VEC_FONT: Record<string, VecGlyph> = {
  "S": { w: 15, strokes: [[[13,2],[7,2],[3,5],[3,9],[6,12],[11,13],[14,15],[14,19],[10,21],[4,21]]] },
  "a": { w: 14, strokes: [[[13,9],[13,20],[12,20],[7,20],[3,17],[3,12],[7,9],[12,9]]] },
  "t": { w: 10, strokes: [[[5,3],[5,18],[6,20],[8,20]], [[1,8],[9,8]]] },
  "u": { w: 14, strokes: [[[2,9],[2,18],[5,20],[9,20],[10,18],[10,9]]] },
  "r": { w: 10, strokes: [[[2,9],[2,20]], [[2,10],[5,9],[8,10],[9,13]]] },
  "d": { w: 15, strokes: [[[12,2],[12,20],[11,20],[7,20],[3,17],[3,12],[7,9],[11,9]]] },
  "y": { w: 14, strokes: [[[2,9],[6,15],[10,9]], [[6,15],[5,20],[3,24]]] },
  "2": { w: 14, strokes: [[[3,5],[6,2],[11,2],[13,5],[13,8],[8,14],[3,20],[13,20]]] },
  "8": { w: 14, strokes: [[[7,3],[10,2],[12,4],[12,7],[10,9],[7,9],[4,9],[3,7],[3,4],[7,3]], [[7,9],[11,9],[13,12],[13,17],[11,20],[7,20],[3,20],[2,17],[2,12],[4,9]]] },
  "N": { w: 16, strokes: [[[2,20],[2,2],[13,20],[13,2]]] },
  "o": { w: 14, strokes: [[[7,9],[11,9],[13,12],[13,17],[11,20],[7,20],[3,20],[2,17],[2,12],[4,9],[7,9]]] },
  "v": { w: 14, strokes: [[[2,9],[7,20],[12,9]]] },
  "e": { w: 14, strokes: [[[12,14],[12,11],[10,9],[6,9],[3,12],[3,16],[6,20],[10,20],[12,18]], [[3,14],[12,14]]] },
  "m": { w: 18, strokes: [[[2,9],[2,20]], [[2,9],[6,9],[8,12],[8,20]], [[8,9],[13,9],[15,12],[15,20]]] },
  "b": { w: 14, strokes: [[[2,2],[2,20]], [[2,9],[7,9],[11,12],[11,17],[7,20],[2,20]]] },
  "0": { w: 15, strokes: [[[7,2],[11,2],[13,6],[13,16],[11,20],[7,20],[3,20],[2,16],[2,6],[4,2],[7,2]]] },
  "6": { w: 14, strokes: [[[11,2],[7,2],[4,5],[3,10],[3,16],[6,20],[10,20],[12,17],[12,13],[9,10],[5,10]]] },
  " ": { w: 8, strokes: [] },
};
function drawVecText(cx0: number, y: number, s: string, size: number, c: RGB) {
  // size = full glyph height (24 grid units) in output px; y = top of glyph cell; cx0 = centre x
  const scale = size / 24;
  const lw = Math.max(2.5, 2.2 * scale);
  const tracking = 1;
  let totalW = 0;
  for (const ch of s) totalW += ((VEC_FONT[ch] ?? VEC_FONT["S"]).w + tracking) * scale;
  totalW -= tracking * scale;
  let cx = cx0 - totalW / 2;
  for (const ch of s) {
    const g = VEC_FONT[ch] ?? VEC_FONT["S"];
    for (const stroke of g.strokes) {
      const pts: [number, number][] = stroke.map(([gx, gy]) => [cx + gx * scale, y + gy * scale]);
      polyline(pts, lw, c);
    }
    cx += (g.w + tracking) * scale;
  }
}

function main() {
  fillPaper();
  // top strip
  fillRect(0, 0, OUT_W, 26, NAVY);
  drawText(
    OUT_W / 2, 7,
    "THE WORLD IN ONE DAY  |  40 STORIES · 12 REGIONS · 13 DRAWN SCENES · ALL HAPPENED OR FIRST REPORTED ON SAT 28 NOV 2026",
    { scale: 1, color: CREAM, align: "center", bold: true }
  );
  // masthead
  drawVecText(OUT_W / 2, 30, "Saturday 28 November 2026", 64, INK);
  drawText(OUT_W / 2, 98, "Taiwan votes · Afghan blast kills 10 · Russia: 1,246 drones", { scale: 2, color: RED, align: "center", bold: true, italic: true });
  hline(M, 128, CW, 2, NAVY);
  // timeline strip
  fillRect(M, 132, CW, 20, PAPER2);
  hline(M, 132, CW, 1, RULE);
  hline(M, 151, CW, 1, RULE);
  fillRect(M, 132, 34, 20, NAVY);
  drawText(M + 17, 136, "UTC", { scale: 1, color: CREAM, align: "center", bold: true });
  drawText(M + 40, 136, TIMELINE, { scale: 1, color: INK, bold: true });
  // hero + map
  drawHero();
  drawMapPanel();
  // cards 2-13: 4 cols x 3 rows
  const colX = [16, 266, 516, 766];
  const rowY = [336, 484, 632];
  for (let i = 0; i < CARDS.length; i++) {
    drawCard(CARDS[i], colX[i % 4], rowY[Math.floor(i / 4)]);
  }
  // ALSO ON
  hline(M, 776, CW, 1, RULE);
  drawText(M, 780, "ALSO ON · SATURDAY 28 NOVEMBER — 27 MORE STORIES, EACH WITH ITS SOURCE", { scale: 1, color: INK, bold: true });
  for (let i = 0; i < ALSO_ON.length; i++) {
    const col = i < 14 ? 0 : 1;
    const row = i < 14 ? i : i - 14;
    drawText(M + col * 496, 796 + row * 10.75, ALSO_ON[i], { scale: 1, color: INK });
  }
  // DATE CHECK
  const dcY = 951;
  rectStroke(M, dcY, CW, 50, 1.5, RED);
  drawText(M + 8, dcY + 4, "DATE CHECK — LEFT OUT ON PURPOSE", { scale: 1, color: RED, bold: true });
  drawText(M + 8, dcY + 17, DATE_CHECK_LINES[0], { scale: 1, color: INK });
  drawText(M + 8, dcY + 27.5, DATE_CHECK_LINES[1], { scale: 1, color: INK });
  drawText(M + 8, dcY + 38, DATE_CHECK_LINES[2], { scale: 1, color: INK });
  // footer
  drawText(M, 1002, "OFFICIAL an authority's word · CONFIRMED 2+ outlets · REPORTED witnesses or one outlet · CLAIM one side, unverified", { scale: 1, color: INK_SOFT });
  drawText(M, 1012.5, "All art drawn · no market moves on a Saturday · press: cables read to 18:00 UTC 28 Nov 2026", { scale: 1, color: INK_SOFT });

  const outPath = process.argv[2] ?? "/output/entry.png";
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const png = encodePNG(downsample(), OUT_W, OUT_H);
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} ${png.length} bytes ${OUT_W}x${OUT_H}`);
  console.log("sections: strip 0-26 masthead 26-130 timeline 132-152 hero/map 156-332 cards 336-772 also-on 776-948 date-check 951-1001 footer 1002-1024");
}

main();
