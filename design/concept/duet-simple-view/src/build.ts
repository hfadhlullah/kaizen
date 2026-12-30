// bun build.ts [concept...]: bundles each concept with kaizen's own components (../../web) and compiles its Tailwind.
import { join } from "node:path";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const here = import.meta.dir, root = join(here, "../../../.."), which = process.argv.slice(2).length ? process.argv.slice(2) : ["duet"];
const css = join(here, "_base", "ui.css");
const tw = Bun.spawnSync([process.execPath, join(root, "node_modules/@tailwindcss/cli/dist/index.mjs"), "-i", join(here, "_base/app.css"), "-o", css], { cwd: root, stderr: "pipe" });
if (tw.exitCode) { console.error(tw.stderr.toString()); process.exit(1); }
const sheet = readFileSync(css, "utf8").replace(/@media not all and \(min-width:\s*640px\)/g, "@media (max-width:640px)") + "\n" + readFileSync(join(root, "web/ui/legacy/board.css"), "utf8") + "\n" + readFileSync(join(here, "_base/extra.css"), "utf8");
writeFileSync(join(here, "_base/annotate.js"), readFileSync(join(root, "web/dist/annotate.js"))); // the annotator kaizen ships today
for (const c of which) {
  const r = await Bun.build({ entrypoints: [join(here, c, "src/main.tsx")], target: "browser", minify: true, format: "iife", define: { "process.env.NODE_ENV": '"production"' } });
  if (!r.success) { r.logs.forEach((l) => console.error(l)); process.exit(1); }
  const d = join(here, c, "dist"); mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "app.js"), await r.outputs[0]!.text()); writeFileSync(join(d, "app.css"), sheet);
  writeFileSync(join(d, "index.html"), `<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>kaizen</title><script>{const t=new URLSearchParams(location.search).get("theme");if(t)document.documentElement.dataset.theme=t}</script><link rel="stylesheet" href="app.css"></head><body><div id="root"></div><script src="app.js"></script></body></html>`);
  console.log(c, "ok");
}
