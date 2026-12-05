// `kaizen compare <a> <b>`: how far apart two screenshots are, pixel by pixel. Built for the
// concept-conformance check in skills/kaizen/spec-review.md: the concept's screens/ against the
// built product's screenshots, at the same widths. Two PNG files, or two folders compared file by
// file by name. Zero dependencies: PNGs are decoded and encoded here with node:zlib.
//   kaizen compare <a.png|dir> <b.png|dir> [--threshold 0.01] [--tolerance 2] [--out diff.png|dir] [--json]
// Exit 0 when every pair is within the threshold, 1 when one is over it, differs in size or is
// missing on one side, 2 on a usage or read error.
import { deflateSync, inflateSync } from "node:zlib";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export type Image = { width: number; height: number; data: Uint8Array }; // RGBA, 8 bits per channel

export const SIGNATURE = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Decodes a non-interlaced PNG of any colour type and bit depth into RGBA, 8 bits per channel. */
export function decodePng(buf: Uint8Array): Image {
  if (buf.length < 8 || SIGNATURE.some((b, i) => buf[i] !== b)) throw new Error("not a PNG file");
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let width = 0, height = 0, depth = 0, type = -1, interlace = 0;
  let palette: Uint8Array | null = null, trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  for (let p = 8; p + 8 <= buf.length; ) {
    const len = view.getUint32(p);
    const name = String.fromCharCode(buf[p + 4]!, buf[p + 5]!, buf[p + 6]!, buf[p + 7]!);
    if (p + 12 + len > buf.length) throw new Error(`PNG chunk ${name} runs past the end of the file`);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (name === "IHDR") {
      width = view.getUint32(p + 8); height = view.getUint32(p + 12);
      depth = body[8]!; type = body[9]!; interlace = body[12]!;
    } else if (name === "PLTE") palette = body;
    else if (name === "tRNS") trns = body;
    else if (name === "IDAT") idat.push(body);
    else if (name === "IEND") break;
    p += 12 + len;
  }
  if (!width || !height || !(type in CHANNELS)) throw new Error("PNG has no valid header");
  if (![1, 2, 4, 8, 16].includes(depth)) throw new Error(`PNG bit depth ${depth} is not supported`);
  if (interlace) throw new Error("interlaced PNGs are not supported; save the screenshot without interlacing");
  if (type === 3 && !palette) throw new Error("palette PNG has no palette");

  const raw = inflateSync(Buffer.concat(idat));
  const bitsPerPixel = CHANNELS[type]! * depth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const bpp = Math.max(1, bitsPerPixel >> 3); // bytes per complete pixel, for the filters
  if (raw.length < height * (stride + 1)) throw new Error("PNG image data is shorter than its size says");

  const lines = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = lines.subarray(y * stride, (y + 1) * stride);
    const up = y ? lines.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[x - bpp]! : 0, b = up ? up[x]! : 0, c = up && x >= bpp ? up[x - bpp]! : 0;
      let v = src[x]!;
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`PNG row ${y} has unknown filter ${filter}`);
      out[x] = v & 0xff;
    }
  }

  // One sample: the value at sample index i of row y, scaled to 0..255.
  const sample = (row: Uint8Array, i: number): number => {
    if (depth === 8) return row[i]!;
    if (depth === 16) return row[i * 2]!; // the high byte is enough for a visual comparison
    const perByte = 8 / depth, shift = 8 - depth * ((i % perByte) + 1);
    const v = (row[Math.floor(i / perByte)]! >> shift) & ((1 << depth) - 1);
    return type === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1));
  };
  const trnsGray = trns && type === 0 && trns.length >= 2 ? (trns[0]! << 8) | trns[1]! : -1;
  const trnsRgb = trns && type === 2 && trns.length >= 6 ? [0, 2, 4].map((o) => (trns![o]! << 8) | trns![o + 1]!) : null;
  // tRNS holds the raw sample value; compare against the unscaled value for gray and RGB.
  const rawSample = (row: Uint8Array, i: number): number =>
    depth === 16 ? (row[i * 2]! << 8) | row[i * 2 + 1]! : depth === 8 ? row[i]! : (row[Math.floor(i / (8 / depth))]! >> (8 - depth * ((i % (8 / depth)) + 1))) & ((1 << depth) - 1);

  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = lines.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (type === 0) {
        const g = sample(row, x);
        data[o] = data[o + 1] = data[o + 2] = g;
        data[o + 3] = trnsGray >= 0 && rawSample(row, x) === trnsGray ? 0 : 255;
      } else if (type === 2) {
        for (let k = 0; k < 3; k++) data[o + k] = sample(row, x * 3 + k);
        data[o + 3] = trnsRgb && [0, 1, 2].every((k) => rawSample(row, x * 3 + k) === trnsRgb[k]) ? 0 : 255;
      } else if (type === 3) {
        const idx = sample(row, x);
        if (idx * 3 + 2 >= palette!.length) throw new Error(`palette index ${idx} is outside the palette`);
        data[o] = palette![idx * 3]!; data[o + 1] = palette![idx * 3 + 1]!; data[o + 2] = palette![idx * 3 + 2]!;
        data[o + 3] = trns && idx < trns.length ? trns[idx]! : 255;
      } else if (type === 4) {
        const g = sample(row, x * 2);
        data[o] = data[o + 1] = data[o + 2] = g; data[o + 3] = sample(row, x * 2 + 1);
      } else {
        for (let k = 0; k < 4; k++) data[o + k] = sample(row, x * 4 + k);
      }
    }
  }
  return { width, height, data };
}

/** One PNG chunk with its length and CRC. Exported for the tests, which build PNGs of every kind. */
export function chunk(name: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(body, 8);
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

/** Encodes RGBA pixels as an 8-bit RGBA PNG, filter 0 on every row. */
export function encodePng(img: Image): Uint8Array {
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, img.width); hv.setUint32(4, img.height);
  header[8] = 8; header[9] = 6; // 8 bits, RGBA; compression, filter and interlace stay 0
  const stride = img.width * 4;
  const raw = new Uint8Array(img.height * (stride + 1));
  for (let y = 0; y < img.height; y++) raw.set(img.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return Buffer.concat([SIGNATURE, chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array(0))]);
}

export type Result = { ratio: number; differing: number; total: number; maxDrift: number; diff: Image } | { sizeA: string; sizeB: string };

/**
 * Compares two images. A pixel differs when any channel, after compositing both over white,
 * is more than `tolerance` (0..255) apart. `maxDrift` is the largest channel difference anywhere,
 * so a flat shift under the tolerance still shows. The diff image shows `b` faded to grey,
 * with differing pixels in red.
 */
export function compare(a: Image, b: Image, tolerance = 2): Result {
  if (a.width !== b.width || a.height !== b.height) return { sizeA: `${a.width}x${a.height}`, sizeB: `${b.width}x${b.height}` };
  const total = a.width * a.height, out = new Uint8Array(total * 4);
  const over = (d: Uint8Array, o: number, k: number) => Math.round((d[o + k]! * d[o + 3]!) / 255 + 255 - d[o + 3]!);
  let differing = 0, maxDrift = 0;
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    let worst = 0;
    for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(over(a.data, o, k) - over(b.data, o, k)));
    if (worst > maxDrift) maxDrift = worst;
    if (worst > tolerance) {
      differing++;
      out[o] = 230; out[o + 1] = 30; out[o + 2] = 40;
    } else {
      const g = Math.round(0.3 * over(b.data, o, 0) + 0.59 * over(b.data, o, 1) + 0.11 * over(b.data, o, 2));
      out[o] = out[o + 1] = out[o + 2] = Math.round(255 - (255 - g) * 0.3);
    }
    out[o + 3] = 255;
  }
  return { ratio: differing / total, differing, total, maxDrift, diff: { width: a.width, height: a.height, data: out } };
}

type Pair = { name: string; a: string | null; b: string | null };

function pairs(a: string, b: string): Pair[] {
  const aDir = statSync(a).isDirectory(), bDir = statSync(b).isDirectory();
  if (aDir !== bDir) throw new Error("give two PNG files or two folders, not one of each");
  if (!aDir) return [{ name: basename(b), a, b }];
  const pngs = (d: string) => readdirSync(d).filter((f) => f.toLowerCase().endsWith(".png")).sort();
  const names = [...new Set([...pngs(a), ...pngs(b)])].sort();
  return names.map((n) => ({ name: n, a: existsSync(join(a, n)) ? join(a, n) : null, b: existsSync(join(b, n)) ? join(b, n) : null }));
}

const USAGE = "kaizen compare <a.png|dir> <b.png|dir> [--threshold 0.01] [--tolerance 2] [--out diff.png|dir] [--json]";

export function cli(argv: string[], log: (s: string) => void = console.log): number {
  const pos: string[] = [];
  let threshold = 0.01, tolerance = 2, out = "", json = false;
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i]!;
    if (v === "--threshold") threshold = Number(argv[++i]);
    else if (v === "--tolerance") tolerance = Number(argv[++i]);
    else if (v === "--out") out = argv[++i] ?? "";
    else if (v === "--json") json = true;
    else if (v === "-h" || v === "--help") { log(`\n  ${USAGE}\n`); return 0; }
    else pos.push(v);
  }
  if (pos.length !== 2 || !(threshold >= 0 && threshold <= 1) || !(tolerance >= 0 && tolerance <= 255)) { log(`\n  ${USAGE}\n`); return 2; }
  const [a, b] = pos as [string, string];
  for (const p of [a, b]) if (!existsSync(p)) { log(`\n  no such file or folder: ${p}\n`); return 2; }

  let list: Pair[];
  try { list = pairs(a, b); } catch (e: any) { log(`\n  ${e.message}\n`); return 2; }
  const folders = list.length !== 1 || statSync(a).isDirectory();
  if (!list.length) { log(`\n  no PNG files in ${a} or ${b}\n`); return 1; }
  const outIsDir = !!out && (folders || (existsSync(out) && statSync(out).isDirectory()));
  const rows: Record<string, unknown>[] = [];
  let worst = 0;
  for (const p of list) {
    if (!p.a || !p.b) {
      rows.push({ name: p.name, result: "missing", side: p.a ? "b" : "a" });
      worst = Math.max(worst, 1);
      continue;
    }
    let r: Result;
    try { r = compare(decodePng(readFileSync(p.a)), decodePng(readFileSync(p.b)), tolerance); }
    catch (e: any) { rows.push({ name: p.name, result: "error", error: e.message }); worst = 2; continue; }
    if ("sizeA" in r) { rows.push({ name: p.name, result: "size", a: r.sizeA, b: r.sizeB }); worst = Math.max(worst, 1); continue; }
    const over = r.ratio > threshold;
    if (over) worst = Math.max(worst, 1);
    let diffPath: string | null = null;
    if (out) {
      diffPath = outIsDir ? join(out, p.name.replace(/\.png$/i, "") + "-diff.png") : out;
      try {
        mkdirSync(dirname(diffPath), { recursive: true });
        writeFileSync(diffPath, encodePng(r.diff));
      } catch (e: any) { log(`\n  could not write ${diffPath}: ${e.message}\n`); return 2; }
    }
    rows.push({ name: p.name, result: over ? "over" : "ok", ratio: r.ratio, differing: r.differing, total: r.total, maxDrift: r.maxDrift, diff: diffPath });
  }

  if (json) log(JSON.stringify({ threshold, tolerance, pairs: rows }, null, 2));
  else {
    log("");
    for (const r of rows) {
      const name = String(r.name).padEnd(28);
      if (r.result === "missing") log(`  ${name} missing in ${r.side === "a" ? a : b}`);
      else if (r.result === "size") log(`  ${name} size differs: ${r.a} vs ${r.b}`);
      else if (r.result === "error") log(`  ${name} could not read: ${r.error}`);
      else log(`  ${name} ${((r.ratio as number) * 100).toFixed(2)}% of pixels differ, largest colour drift ${r.maxDrift}/255 ${r.result === "over" ? `(over ${(threshold * 100).toFixed(2)}%)` : ""}${r.diff ? `  diff: ${r.diff}` : ""}`);
    }
    log("");
  }
  return worst;
}
