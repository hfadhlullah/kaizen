import { expect, test } from "bun:test";
import { attachmentPath } from "./web.ts";

test("/file serves attachments, in subfolders too, and nothing outside them", () => {
  for (const ok of ["attachments/a.png", "runs/x/attachments/a.png", "runs/2026-11-16-ux/attachments/inc1/03-looks-good.png", "runs/x/attachments/a/b/c.png"])
    expect(attachmentPath(ok)).toBe(true);
  for (const no of [
    "attachments", "attachments/", "runs/x/attachments", "runs/x/attachments/",
    "runs/x/attachments/../state.json", "runs/x/attachments/inc1/../../01-plan.md", "runs/x/attachments/./a.png",
    "runs/../attachments/a.png", "runs/x/attachments/...", "runs/x/01-plan.md", "state.json",
    "/etc/passwd", "runs/x/attachments//a.png", "runs/x/attachments/a\\b.png", "runs/x/attachments/a b.png",
  ])
    expect(attachmentPath(no)).toBe(false);
});
