import { MasonrySkeleton } from "./masonry";
import { Skeleton } from "./ui";

export function SearchLoading() {
  return <MasonrySkeleton />;
}

export function SwipeLoading() {
  return (
    <div role="status" aria-label="Загружаем вещи" className="mx-auto flex h-full max-w-[520px] flex-col items-center gap-5">
      <div className="item-placeholder relative min-h-0 w-full flex-1 overflow-hidden rounded-[28px]">
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-surface/80 p-5">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-5 w-1/5" />
        </div>
      </div>
      <div className="flex items-center gap-5">
        <Skeleton className="size-11 rounded-full" />
        <Skeleton className="size-16 rounded-full" />
        <Skeleton className="size-16 rounded-full" />
      </div>
    </div>
  );
}
