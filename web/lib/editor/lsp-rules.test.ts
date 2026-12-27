import { test, expect } from "bun:test";
import { chip, fileUri, infoUrl, lspUrl, pathOfUri, rootUri } from "./lsp-rules.ts";

test("file URIs round-trip, and a URI outside the root names no path", () => {
  expect(rootUri("/home/a b/proj/")).toBe("file:///home/a%20b/proj");
  expect(fileUri("/r", "src/a b.ts")).toBe("file:///r/src/a%20b.ts");
  expect(pathOfUri("file:///r/src/a%20b.ts", "/r")).toBe("src/a b.ts");
  expect(pathOfUri("file:///elsewhere/x.ts", "/r")).toBeNull();
  expect(pathOfUri("file:///rx/a.ts", "/r")).toBeNull(); // a sibling folder with the same prefix
  expect(rootUri("C:\\work\\p")).toBe("file:///C:/work/p");
});
test("urls", () => {
  expect(lspUrl({ origin: "http://127.0.0.1:7431", dir: "/p/.kaizen", root: "project", ws: "", server: "ts" })).toBe(
    "ws://127.0.0.1:7431/lsp?dir=%2Fp%2F.kaizen&root=project&ws=&server=ts",
  );
  expect(infoUrl({ dir: "/p", root: "project", ws: "" }, "a.ts")).toContain("path=a.ts");
});
test("the chip says what is going on", () => {
  const info = { id: "ts", name: "TypeScript", found: true, install: "npm i -g x", languageId: "typescript" };
  expect(chip(null, null)).toBeNull();
  expect(chip({ ...info, found: false }, null)).toMatchObject({ text: "No TypeScript server", warn: true });
  expect(chip({ ...info, found: false }, null)!.hint).toContain("npm i -g x");
  expect(chip(info, "starting")!.text).toBe("TypeScript starting…");
  expect(chip(info, "ready")!.warn).toBe(false);
  expect(chip(info, "closed")).toMatchObject({ text: "TypeScript stopped · restart", warn: true });
});
