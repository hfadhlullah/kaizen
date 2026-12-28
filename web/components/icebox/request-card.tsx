import {
  ago,
  hostOf,
  hue,
  iceKey,
  linkImage,
  isLive,
  short,
  srcName,
  webUrl,
  type IceItem,
  type RowCtx,
  setIce,
  openCard,
} from "@lib/icebox";
import { cn } from "@lib/core";
import { KindLabel } from "./kind-label.tsx";
import { ProjectMark } from "@components/shared";
import { RequestBadges } from "./request-badges.tsx";
import { RequestImages } from "./request-images.tsx";
import { RequestMenu } from "./request-menu.tsx";

// A card: what it is, the words, where it sits, how old. A link leads with its title and summary, coloured from the
// site's name, over the page's own preview picture when it named one (the browser loads that from the site's server,
// without a referrer). Opening it shows it in the Sort list.
export function RequestCard({ item, ctx }: { item: IceItem; ctx: RowCtx }) {
  const k = iceKey(item),
    cur = ctx.cur === k,
    lk = item.link && /^https?:\/\//i.test(item.link.url) ? item.link : null,
    site = lk ? hostOf(lk.url).replace(/^www\./, "") : "",
    img = lk ? linkImage(lk) : "";
  return (
    <article
      data-cur={cur || undefined}
      data-key={k}
      onFocusCapture={() => !cur && setIce({ cur: k })}
      className="relative mb-3 max-sm:mb-2 flex break-inside-avoid flex-col rounded-lg border border-[color:color-mix(in_srgb,var(--line)_80%,transparent)] bg-card shadow-sm hover:border-border hover:shadow-md sm:data-[cur]:border-border sm:data-[cur]:shadow-md sm:data-[cur]:outline sm:data-[cur]:outline-1 sm:data-[cur]:outline-border"
    >
      {lk && (
        <a
          href={webUrl(lk.url)}
          target="_blank"
          rel="noopener noreferrer"
          data-img={img || undefined}
          style={{ "--h": hue(site) } as React.CSSProperties}
          className="group/lk relative flex min-h-[88px] data-[img]:min-h-0 flex-col justify-end gap-[3px] overflow-hidden rounded-t-lg bg-[hsl(var(--h)_42%_30%)] px-3 pb-2.5 pt-3.5 text-white max-sm:px-2.5"
        >
          {img && (
            // The picture stands above the words, never under them: many carry a title of their own.
            <img
              src={img}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={(e) => (e.currentTarget.hidden = true)}
              className="-mx-3 -mt-3.5 mb-2 aspect-[1.91] w-[calc(100%+24px)] max-sm:-mx-2.5 max-sm:w-[calc(100%+20px)] max-w-none object-cover"
            />
          )}
          <b className="relative break-words text-base leading-[1.35] max-sm:line-clamp-4 max-sm:text-[13px] group-hover/lk:underline">
            {lk.title || site}
          </b>
          {lk.summary && <span className="relative line-clamp-2 text-sm leading-[1.4] opacity-90">{lk.summary}</span>}
          <small className="relative text-xs opacity-85">{site}</small>
        </a>
      )}
      <div className="flex flex-col gap-2 px-3 pb-2.5 pt-3 max-sm:px-2.5 max-sm:pt-1">
        <div className="flex min-h-4 items-center gap-2">
          <KindLabel kind={item.kind} />
          {item.sorted === "rules" && isLive(item) && (
            <span className="text-xs italic text-muted-foreground" title="Kind set by a rule: pick one with Kind">
              unsorted
            </span>
          )}
          <span className="ml-auto inline-flex items-center gap-2.5 text-xs text-muted-foreground">
            <RequestBadges item={item} />
            <RequestMenu item={item} boards={ctx.boards} />
          </span>
        </div>
        <button
          type="button"
          data-title
          title="Open in the Sort list"
          onClick={() => openCard(item)}
          className="line-clamp-6 cursor-pointer whitespace-pre-line break-words bg-transparent text-left text-[14px] max-sm:text-[13px] leading-[1.45] text-foreground hover:underline hover:decoration-border hover:underline-offset-[3px]"
        >
          {item.text}
        </button>
        {!img && <RequestImages item={item} card />}
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          {item.board && <span className="text-foreground">{item.board}</span>}
          {(item.tags || []).map((t) => (
            <span key={t} className="rounded-xs bg-muted px-1.5 text-xs leading-[18px]">
              #{t}
            </span>
          ))}
          {ctx.many && (
            <span className="inline-flex items-center gap-1.5" title={item.project || ""}>
              <ProjectMark dir={item.dir} label={item.project || ""} size={14} />
              {short(item.project || "")}
            </span>
          )}
          <span className="flex-1" />
          {/* A long source name (a search's words) is cut to the card; its age always shows. */}
          <span className="flex min-w-0 max-w-full items-center gap-1 tabular-nums">
            {item.source !== "manual" && (
              <span className="min-w-0 truncate" title={srcName(ctx.list, item)}>
                {srcName(ctx.list, item)} ·
              </span>
            )}
            <span className="shrink-0 whitespace-nowrap">{ago(item.at)}</span>
          </span>
        </div>
      </div>
    </article>
  );
}
