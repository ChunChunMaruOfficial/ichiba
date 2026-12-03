import { IconHanger } from "./ui";

export function SearchLoading() {
  return (
    <div role="status" className="flex min-h-[48svh] flex-col items-center justify-center gap-4 text-ink-2">
      <IconHanger className="search-hanger size-12 text-shu" />
      <span className="text-sm">Ищем вещи…</span>
    </div>
  );
}
