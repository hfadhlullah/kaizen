import type { MouseEvent, ReactNode } from "react";
import { cn } from "@lib/core";
import type { Computer as Device } from "@lib/phone";
import { Icon } from "@web/ui";

// A computer on the tailnet as a row, on a phone's Home and in the footer's popover: its name over a dot and a line of
// words. With no `href` it is the computer you are on: nothing to open.
export function DeviceRow(p: {
  name: string;
  online: boolean;
  href?: string;
  blank?: boolean;
  onClick?: (e: MouseEvent) => void;
  className?: string;
  children: ReactNode;
}) {
  const Tag = p.href ? "a" : "div";
  return (
    <Tag
      {...(p.href && { href: p.href, onClick: p.onClick })}
      {...(p.href && p.blank && { target: "_blank", rel: "noopener" })}
      className={cn("flex items-center gap-3 px-3 py-2.5", p.className)}
    >
      <span className="grid size-9 flex-none place-items-center rounded-full bg-muted text-muted-foreground">
        <Icon sprite="r" name="desk" className="size-[18px] fill-none stroke-current stroke-[1.8]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate text-[14px] font-semibold">{p.name}</b>
        <small className="flex items-center gap-1.5 truncate text-[12px] text-muted-foreground">
          <i className={cn("size-[7px] flex-none rounded-full bg-muted-foreground", p.online && "bg-success")} />
          {p.children}
        </small>
      </span>
      {p.href && (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-4 flex-none fill-none stroke-muted-foreground stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
      )}
    </Tag>
  );
}

// Another computer's kaizen board.
export const Computer = ({ d, blank, className }: { d: Device; blank?: boolean; className?: string }) => (
  <DeviceRow name={d.name} online={d.online} href={`https://${d.dns}/`} blank={blank} className={className}>
    <span className="truncate">Connected{d.os ? " · " + d.os : ""}</span>
  </DeviceRow>
);
