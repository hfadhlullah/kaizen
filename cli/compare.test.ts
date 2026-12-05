// kaizen compare (cli/compare.ts): PNG decoding of every colour type, the comparison, and the CLI.
import { test, expect, afterAll } from "bun:test";
import { deflateSync } from "node:zlib";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { SIGNATURE, chunk, cli, compare, decodePng, encodePng, type Image } from "./compare.ts";

const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const scratch = () => { const d = mkdtempSync(join(tmpdir(), "kz-compare-")); roots.push(d); return d; };

// Builds a PNG from unfiltered rows, filtering each row with the given filter type (0..4).
function png(width: number, height: number, type: number, depth: number, rows: number[][], filters: number[], extra: [string, number[]][] = []): Uint8Array {
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]!;
  const bpp = Math.max(1, (channels * depth) >> 3);
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, width); hv.setUint32(4, height); header[8] = depth; header[9] = type;
  const out: number[] = [];
  rows.forEach((row, y) => {
    const f = filters[y % filters.length]!, prev = y ? rows[y - 1]! : row.map(() => 0);
    out.push(f);
    row.forEach((v, x) => {
      const a = x >= bpp ? row[x - bpp]! : 0, b = prev[x]!, c = x >= bpp ? prev[x - bpp]! : 0;
      let pred = 0;
      if (f === 1) pred = a; else if (f === 2) pred = b; else if (f === 3) pred = (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out.push((v - pred) & 0xff);
    });
  });
  return Buffer.concat([SIGNATURE, chunk("IHDR", header), ...extra.map(([n, b]) => chunk(n, Uint8Array.from(b))), chunk("IDAT", deflateSync(Uint8Array.from(out))), chunk("IEND", new Uint8Array(0))]);
}

const px = (img: Image, x: number, y: number) => Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

test("decodes RGBA through every row filter", () => {
  const rows = [
    [10, 20, 30, 255, 200, 100, 50, 128, 0, 0, 0, 0],
    [11, 22, 33, 255, 201, 99, 49, 127, 255, 255, 255, 255],
    [12, 24, 36, 255, 210, 90, 40, 120, 5, 6, 7, 8],
    [13, 26, 39, 255, 220, 80, 30, 110, 9, 9, 9, 9],
    [14, 28, 42, 255, 230, 70, 20, 100, 1, 2, 3, 4],
  ];
  const img = decodePng(png(3, 5, 6, 8, rows, [0, 1, 2, 3, 4]));
  expect(img.width).toBe(3);
  expect(img.height).toBe(5);
  rows.forEach((row, y) => expect(Array.from(img.data.subarray(y * 12, y * 12 + 12))).toEqual(row));
});

test("decodes RGB, gray, gray+alpha, 16-bit, and palettes at 1, 2, 4 and 8 bits", () => {
  expect(px(decodePng(png(1, 1, 2, 8, [[1, 2, 3]], [0])), 0, 0)).toEqual([1, 2, 3, 255]);
  expect(px(decodePng(png(1, 1, 0, 8, [[77]], [0])), 0, 0)).toEqual([77, 77, 77, 255]);
  expect(px(decodePng(png(1, 1, 4, 8, [[77, 9]], [0])), 0, 0)).toEqual([77, 77, 77, 9]);
  expect(px(decodePng(png(1, 1, 2, 16, [[1, 255, 2, 0, 3, 7]], [0])), 0, 0)).toEqual([1, 2, 3, 255]);
  // 1-bit gray: 0 → 0, 1 → 255
  const g1 = decodePng(png(8, 1, 0, 1, [[0b10100000]], [0]));
  expect([0, 1, 2, 3].map((x) => px(g1, x, 0)[0])).toEqual([255, 0, 255, 0]);
  const plte: [string, number[]] = ["PLTE", [255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9]];
  for (const [depth, byte] of [[1, 0b01000000], [2, 0b01101100], [4, 0x12], [8, 2]] as const) {
    const w = depth === 8 ? 1 : depth === 4 ? 2 : depth === 2 ? 4 : 2;
    const img = decodePng(png(w, 1, 3, depth, [[byte]], [0], [plte, ["tRNS", [255, 128]]]));
    if (depth === 1) { expect(px(img, 0, 0)).toEqual([255, 0, 0, 255]); expect(px(img, 1, 0)).toEqual([0, 255, 0, 128]); }
    if (depth === 2) expect([0, 1, 2, 3].map((x) => px(img, x, 0).slice(0, 3))).toEqual([[0, 255, 0], [0, 0, 255], [9, 9, 9], [255, 0, 0]]); // indices 1, 2, 3, 0
    if (depth === 4) { expect(px(img, 0, 0).slice(0, 3)).toEqual([0, 255, 0]); expect(px(img, 1, 0).slice(0, 3)).toEqual([0, 0, 255]); }
    if (depth === 8) expect(px(img, 0, 0)).toEqual([0, 0, 255, 255]);
  }
  // tRNS on RGB marks that exact colour transparent
  expect(px(decodePng(png(1, 1, 2, 8, [[5, 6, 7]], [0], [["tRNS", [0, 5, 0, 6, 0, 7]]])), 0, 0)[3]).toBe(0);
});

test("refuses what it cannot read, with a reason", () => {
  expect(() => decodePng(Uint8Array.from([1, 2, 3]))).toThrow("not a PNG");
  const inter = png(1, 1, 2, 8, [[1, 2, 3]], [0]);
  const copy = Uint8Array.from(inter);
  copy[8 + 8 + 12] = 1; // IHDR interlace byte; its CRC is not checked
  expect(() => decodePng(copy)).toThrow("interlaced");
  expect(() => decodePng(png(1, 1, 3, 8, [[0]], [0]))).toThrow("no palette");
});

test("encode then decode returns the same pixels, and a real screenshot decodes", () => {
  const img: Image = { width: 4, height: 3, data: Uint8Array.from({ length: 48 }, (_, i) => (i * 37) & 0xff) };
  const back = decodePng(encodePng(img));
  expect(back.width).toBe(4);
  expect(Array.from(back.data)).toEqual(Array.from(img.data));
  const real = join(dirname(import.meta.path), "..", "assets", "banner.png");
  if (existsSync(real)) {
    const buf = readFileSync(real);
    const d = decodePng(buf);
    expect(d.width).toBe(new DataView(buf.buffer, buf.byteOffset).getUint32(16));
    expect(d.data.length).toBe(d.width * d.height * 4);
  }
});

const solid = (w: number, h: number, rgba: number[]): Image => ({ width: w, height: h, data: Uint8Array.from({ length: w * h * 4 }, (_, i) => rgba[i % 4]!) });

test("compare: identical is 0, one changed pixel is counted, tolerance absorbs small shifts, size mismatch is reported", () => {
  const a = solid(10, 10, [200, 200, 200, 255]);
  const same = compare(a, solid(10, 10, [200, 200, 200, 255]));
  expect("ratio" in same && same.ratio).toBe(0);
  const b = solid(10, 10, [200, 200, 200, 255]);
  b.data.set([0, 0, 0, 255], (3 * 10 + 4) * 4);
  const one = compare(a, b);
  expect("ratio" in one && one.differing).toBe(1);
  expect("ratio" in one && one.ratio).toBe(0.01);
  if ("diff" in one) expect(px(one.diff, 4, 3)).toEqual([230, 30, 40, 255]);
  // the default tolerance (2) absorbs rounding, not a real shift of grey
  const round = compare(a, solid(10, 10, [202, 199, 200, 255]));
  expect("ratio" in round && round.ratio).toBe(0);
  const grey = compare(solid(10, 10, [255, 255, 255, 255]), solid(10, 10, [242, 242, 242, 255]));
  expect("ratio" in grey && grey.ratio).toBe(1);
  expect("ratio" in grey && grey.maxDrift).toBe(13);
  const near = compare(a, solid(10, 10, [210, 195, 200, 255]), 16);
  expect("ratio" in near && near.ratio).toBe(0);
  expect("ratio" in near && near.maxDrift).toBe(10);
  const far = compare(a, solid(10, 10, [210, 195, 200, 255]), 5);
  expect("ratio" in far && far.ratio).toBe(1);
  expect(compare(a, solid(10, 9, [0, 0, 0, 255]))).toEqual({ sizeA: "10x10", sizeB: "10x9" });
  // fully transparent compares as white
  const t = compare(solid(2, 2, [255, 255, 255, 255]), solid(2, 2, [0, 0, 0, 0]));
  expect("ratio" in t && t.ratio).toBe(0);
});

test("cli: files and folders, threshold, missing files, diff images, exit codes", () => {
  const d = scratch(), A = join(d, "concept"), B = join(d, "built"), out = join(d, "diff");
  mkdirSync(A); mkdirSync(B);
  const base = solid(20, 10, [240, 240, 240, 255]);
  writeFileSync(join(A, "home-1280.png"), encodePng(base));
  writeFileSync(join(B, "home-1280.png"), encodePng(base));
  const changed = solid(20, 10, [240, 240, 240, 255]);
  for (let x = 0; x < 20; x++) changed.data.set([20, 20, 20, 255], x * 4); // one row of 10: 10%
  writeFileSync(join(A, "result-1280.png"), encodePng(base));
  writeFileSync(join(B, "result-1280.png"), encodePng(changed));
  writeFileSync(join(A, "only-in-concept.png"), encodePng(base));
  const lines: string[] = [];
  const log = (s: string) => lines.push(s);

  expect(cli([join(A, "home-1280.png"), join(B, "home-1280.png")], log)).toBe(0);
  expect(cli([join(A, "result-1280.png"), join(B, "result-1280.png")], log)).toBe(1);
  expect(cli([join(A, "result-1280.png"), join(B, "result-1280.png"), "--threshold", "0.2"], log)).toBe(0);

  lines.length = 0;
  expect(cli([A, B, "--out", out, "--json"], log)).toBe(1);
  const j = JSON.parse(lines.join("\n"));
  const by = Object.fromEntries(j.pairs.map((p: any) => [p.name, p]));
  expect(by["home-1280.png"].result).toBe("ok");
  expect(by["result-1280.png"].result).toBe("over");
  expect(by["result-1280.png"].ratio).toBeCloseTo(0.1);
  expect(by["only-in-concept.png"]).toEqual({ name: "only-in-concept.png", result: "missing", side: "b" });
  expect(readdirSync(out).sort()).toEqual(["home-1280-diff.png", "result-1280-diff.png"]);
  expect(decodePng(readFileSync(join(out, "result-1280-diff.png"))).width).toBe(20);

  expect(cli([A], log)).toBe(2);
  expect(cli([A, join(B, "home-1280.png")], log)).toBe(2);
  expect(cli([join(d, "nope.png"), join(B, "home-1280.png")], log)).toBe(2);
  writeFileSync(join(d, "bad.png"), "not a png");
  expect(cli([join(d, "bad.png"), join(B, "home-1280.png")], log)).toBe(2);

  // --out an existing folder with two files writes <name>-diff.png inside it
  const outDir = join(d, "one"); mkdirSync(outDir);
  expect(cli([join(A, "home-1280.png"), join(B, "home-1280.png"), "--out", outDir], log)).toBe(0);
  expect(readdirSync(outDir)).toEqual(["home-1280-diff.png"]);
  // an --out that cannot be written exits 2 with a message, not a stack trace
  writeFileSync(join(d, "afile"), "x");
  lines.length = 0;
  expect(cli([join(A, "home-1280.png"), join(B, "home-1280.png"), "--out", join(d, "afile", "x.png")], log)).toBe(2);
  expect(lines.join(" ")).toContain("could not write");
  // two folders with no PNG at all is not a pass
  const e1 = join(d, "e1"), e2 = join(d, "e2"); mkdirSync(e1); mkdirSync(e2);
  expect(cli([e1, e2], log)).toBe(1);
});
