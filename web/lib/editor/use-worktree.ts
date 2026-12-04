// Whether a workspace is a git worktree of its project (not the main checkout): then the Editor offers its folder next to
// the project's. From the server's list of every project's workspaces, `main` being the registered folder.
import { useServer } from "@lib/server";
import type { EdWs } from "./editor-rules.ts";

export const useIsWorktree = (w: EdWs | null) =>
  useServer((s) => {
    const projects: any[] = s.every?.projects ?? s.state?.projects ?? [];
    return !!w && projects.find((p) => p.dir === w.dir)?.workspaces?.find((x: any) => x.path === w.ws)?.main === false;
  });
