import clsx from "clsx";
import type { ThreadSummary } from "@/lib/types";
import { IconHanger } from "../ui";

export function threadTitle(t: ThreadSummary) {
  return t.request?.items?.map((item) => item.title).join(", ") || t.listing.title;
}

export function ThreadCover({ thread, small = false }: { thread: ThreadSummary; small?: boolean }) {
  const items = thread.request?.items;
  const multi = items && items.length > 1;
  const tiles = multi ? items.slice(0, 4) : [{ title: thread.listing.title, thumbnail: thread.listing.cover?.urls.s }];
  return (
    <span aria-hidden className={clsx("grid aspect-[4/5] shrink-0 self-center overflow-hidden bg-surface ring-1 ring-line/60",
      small ? "w-10 rounded-lg" : "w-14 rounded-xl", multi && "gap-px", tiles.length === 2 && "grid-rows-2", tiles.length >= 3 && "grid-cols-2 grid-rows-2")}>
      {tiles.map((item, i) => (
        <span key={i} className={clsx("relative grid min-h-0 min-w-0 place-items-center overflow-hidden bg-skeleton", tiles.length === 3 && i === 0 && "col-span-2")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {item.thumbnail ? <img src={item.thumbnail} alt="" className={clsx("absolute inset-0 size-full", multi ? "object-cover" : "object-contain")} /> : <IconHanger className="size-4 text-muted" />}
          {i === 3 && items && items.length > 4 && <span className="absolute inset-0 grid place-items-center bg-black/55 text-xs font-semibold text-white">+{items.length - 4}</span>}
        </span>
      ))}
    </span>
  );
}
