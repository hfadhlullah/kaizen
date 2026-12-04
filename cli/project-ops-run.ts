// Child process for a regex search or replace (see runOps in project-ops.ts): one JSON job on stdin, one result on stdout.
import { listFiles } from "./project-files.ts";
import { replaceSync, searchSync } from "./project-ops.ts";

const job = JSON.parse(await Bun.stdin.text());
const out = job.kind === "replace" ? replaceSync(job.root, job.opts) : searchSync(job.root, await listFiles(job.root), job.opts);
process.stdout.write(JSON.stringify(out));
