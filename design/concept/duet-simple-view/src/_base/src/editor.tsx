// Today's Editor in Simple: the project's files, one file, Save. Find and replace in the file or the whole project, new,
// rename and delete a file, compare with the last commit, and vim keys (not on a phone).
import { useRef, useState } from "react";
import { cn } from "@lib/core";
import { IconButton, Segmented } from "@components/shared";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Icon, Input, NativeSelect } from "@web/ui";
import { PhoneMenu, usePhone } from "./bits.tsx";
import { Lines } from "./run.tsx";
import { scene, toast, type Open } from "./data.ts";

const CODE: Record<string, string> = {
  "src/invoice/page.tsx": 'import { downloadPdf } from "./pdf";\n\nexport function Invoice({ order }) {\n  return (\n    <main>\n      <h1>Invoice {order.id}</h1>\n      <button onClick={() => downloadPdf(order)}>\n        Download PDF\n      </button>\n    </main>\n  );\n}\n',
  "src/invoice/pdf.ts": 'export async function downloadPdf(order) {\n  const page = await draw(order);\n  page.save(`invoice-${order.id}.pdf`);\n}\n', "src/checkout.tsx": 'export const Checkout = () => <button>Checkout</button>;\n', "package.json": '{\n  "name": "kedai-web",\n  "scripts": { "dev": "vite" }\n}\n' };
/** What changed, line by line: the shared start and end stay, the middle is old then new. */
function diff(a: string, b: string) {
  const x = a.split("\n"), y = b.split("\n"); let i = 0, j = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  return [...x.slice(Math.max(0, i - 2), i).map((l) => " " + l), ...x.slice(i, x.length - j).map((l) => "-" + l), ...y.slice(i, y.length - j).map((l) => "+" + l), ...x.slice(x.length - j, x.length - j + 2).map((l) => " " + l)];
}
const times = (s: string, q: string) => (q ? s.split(q).length - 1 : 0);
export function Editor({ o }: { o: Open }) {
  const first = o.file ?? "src/invoice/page.tsx", phone = usePhone(), box = useRef<HTMLTextAreaElement>(null);
  const [disk, setDisk] = useState<Record<string, string>>({ ...CODE, ...(CODE[first] ? {} : { [first]: `// ${first}\n` }) }), [text, setText] = useState<Record<string, string>>({}), [file, setFile] = useState(first), [saved, setSaved] = useState("");
  const [find, setFind] = useState<string | null>(scene === "find" ? "order" : null), [to, setTo] = useState(""), [wide, setWide] = useState<"file" | "project">("file"), [name, setName] = useState<{ was?: string; v: string } | null>(null), [cmp, setCmp] = useState(false), [vim, setVim] = useState(false), [ins, setIns] = useState(false);
  const files = Object.keys(disk).sort(), now = text[file] ?? disk[file] ?? "", dirty = now !== disk[file], body = (f: string) => text[f] ?? disk[f] ?? "";
  const save = () => (setDisk({ ...disk, [file]: now }), setSaved(file)), scope = wide === "file" ? [file] : files, hits = find ? scope.reduce((n, f) => n + times(body(f), find), 0) : 0;
  const next = () => { const el = box.current; if (!el || !find) return; const at = now.indexOf(find, el.selectionEnd), i = at < 0 ? now.indexOf(find) : at; if (i >= 0) (el.focus(), el.setSelectionRange(i, i + find.length)); };
  const swap = () => { const was = text, n = hits; setText({ ...text, ...Object.fromEntries(scope.filter((f) => times(body(f), find!)).map((f) => [f, body(f).replaceAll(find!, to)])) }); toast(`Replaced ${n}. Save to keep it`, () => setText(was)); };
  const named = () => { const v = name!.v.trim(); if (!v || (disk[v] !== undefined && v !== name!.was)) return; const d = { ...disk }; if (name!.was) { d[v] = d[name!.was]!; if (v !== name!.was) delete d[name!.was]; } else d[v] = ""; setDisk(d); setFile(v); setName(null); };
  const drop = () => { const was = disk, f = file, d = { ...disk }; delete d[f]; setDisk(d); setFile(Object.keys(d).sort()[0]!); toast("File deleted", () => (setDisk(was), setFile(f))); };
  const tools = [{ id: "find", name: "Find and replace", run: () => setFind("") }, { id: "new", name: "New file", run: () => setName({ v: "src/" }) }, { id: "ren", name: "Rename file", run: () => setName({ was: file, v: file }) }, { id: "del", name: "Delete file", run: drop }, { id: "cmp", name: cmp ? "Close compare" : "Compare with last commit", run: () => setCmp(!cmp) }, ...(phone ? [] : [{ id: "vim", name: vim ? "Turn vim keys off" : "Turn vim keys on", run: () => (setVim(!vim), setIns(false)) }])];
  const more = <IconButton icon="more" label="Editor tools" className="max-[640px]:size-11" />, field = "h-9 min-w-0 flex-1 text-[13px] max-[640px]:h-11 max-[640px]:text-[16px]";
  return (
    <div className="flex min-h-0 flex-1" onKeyDown={(e) => { if (!(e.ctrlKey || e.metaKey)) return; if (e.key === "f") (e.preventDefault(), setFind(find ?? "")); if (e.key === "s") (e.preventDefault(), save()); }}>
      <div role="navigation" aria-label="Files" className="flex w-[200px] flex-none flex-col overflow-y-auto border-r border-border p-2 max-[640px]:hidden"><div className="flex h-8 items-center pl-2.5"><span className="flex-1 text-[13px] font-medium text-muted-foreground">Files</span><IconButton size="sm" icon="search" label="Find in the project" onClick={() => (setFind(find ?? ""), setWide("project"))} /><IconButton size="sm" icon="plus" label="New file" onClick={() => setName({ v: "src/" })} /></div>
        {files.map((f) => { const n = find && wide === "project" ? times(body(f), find) : 0; return <button key={f} type="button" title={f} aria-current={f === file ? "true" : undefined} onClick={() => setFile(f)} className={cn("flex h-9 w-full flex-none items-center gap-2 rounded-md px-2.5 text-left text-[13px] text-muted-foreground hover:bg-muted", f === file && "bg-muted text-foreground")}><span className="min-w-0 flex-1 truncate">{f}</span>{!!n && <span className="tabular-nums">{n}</span>}{text[f] !== undefined && text[f] !== disk[f] && <span aria-label="not saved" className="size-1.5 flex-none rounded-full bg-foreground" />}</button>; })}</div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="chrome flex h-12 flex-none items-center gap-2 border-b border-border pl-4 pr-2 text-[13px] max-[640px]:h-14 max-[640px]:text-[15px]"><span className="min-w-0 flex-1 truncate max-[640px]:hidden">{file}</span><NativeSelect aria-label="File" value={file} onChange={(e) => setFile(e.target.value)} className="hidden min-w-0 flex-1 max-[640px]:block">{files.map((f) => <option key={f}>{f}</option>)}</NativeSelect><span role="status" className="text-muted-foreground">{saved === file && !dirty ? "Saved" : ""}</span><Button variant="primary" className="press max-[640px]:h-11" disabled={!dirty} onClick={save}>Save</Button>
          <PhoneMenu title={file} trigger={more} items={tools} desk={<DropdownMenu><DropdownMenuTrigger asChild>{more}</DropdownMenuTrigger><DropdownMenuContent align="end">{tools.map((x) => <DropdownMenuItem key={x.id} onSelect={x.run}>{x.name}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>} /></div>
        {name && <form onSubmit={(e) => (e.preventDefault(), named())} className="flex flex-none items-center gap-2 border-b border-border px-3 py-2"><Input autoFocus value={name.v} onChange={(e) => setName({ ...name, v: e.target.value })} onKeyDown={(e) => e.key === "Escape" && setName(null)} aria-label={name.was ? "New name" : "File name"} className={field} /><Button className="press max-[640px]:h-11" onClick={() => setName(null)}>Cancel</Button><Button type="submit" variant="primary" className="press max-[640px]:h-11">{name.was ? "Rename" : "Create"}</Button></form>}
        {find !== null && <div role="search" className="flex flex-none flex-wrap items-center gap-2 border-b border-border px-3 py-2">
          <Input autoFocus value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.preventDefault(), next()); if (e.key === "Escape") setFind(null); }} aria-label="Find" placeholder="Find" className={cn(field, "basis-[120px]")} /><Input value={to} onChange={(e) => setTo(e.target.value)} aria-label="Replace with" placeholder="Replace with" className={cn(field, "basis-[120px]")} />
          <div className="flex w-full items-center gap-2"><Segmented label="Where" value={wide} options={[{ id: "file", label: "This file" }, { id: "project", label: "Project" }]} onChange={(v) => setWide(v as "file" | "project")} className="max-[640px]:[&>*]:min-h-11" /><span role="status" className="flex-1 whitespace-nowrap text-[13px] tabular-nums text-muted-foreground">{find ? `${hits} found` : ""}</span><Button className="press max-[640px]:h-11" disabled={!hits} onClick={swap}>Replace all</Button><IconButton size="sm" icon="x" label="Close find" className="max-[640px]:size-11" onClick={() => setFind(null)} /></div></div>}
        {cmp ? <div className="min-h-0 flex-1 overflow-auto p-4">{now === (CODE[file] ?? "") ? <p className="text-muted-foreground">Same as the last commit.</p> : <Lines of={diff(CODE[file] ?? "", now)} />}</div>
          : <textarea ref={box} aria-label={file} spellCheck={false} readOnly={vim && !ins} value={now} onChange={(e) => setText({ ...text, [file]: e.target.value })} onKeyDown={(e) => { if (vim && !ins && e.key === "i") (e.preventDefault(), setIns(true)); if (vim && e.key === "Escape") setIns(false); }} className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none max-[640px]:text-[16px]" />}
        {vim && <div role="status" className="flex-none border-t border-border px-4 py-1 font-mono text-[12px] text-muted-foreground">{ins ? "INSERT" : "NORMAL"}</div>}
      </div>
    </div>
  );
}
