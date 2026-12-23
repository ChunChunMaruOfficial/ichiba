"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useLayoutEffect, useState } from "react";
import useSWR from "swr";
import { FeedShell } from "@/components/feed-shell";
import { ModeSwap } from "@/components/mode-swap";
import { Masonry, MasonrySkeleton } from "@/components/masonry";
import { fullCollage, SectionHeader, SellBand, WardrobeCards } from "@/components/sections";
import { useSession } from "@/components/session";
import { DragRow } from "@/components/drag-row";
import { PhotoResults, SearchResults, SwipeDeck } from "@/components/search-results-lazy";
import { DEFAULT_SORT, FeedToolbar, MySizeChip, useSearching } from "@/components/search-view";
import { ButtonLink, Chip, EmptyState, ErrorState } from "@/components/ui";
import { useInfiniteCards, useSentinel } from "@/lib/hooks";
import { RESALE_PAGE, RESALE_SIDE_CHIPS, RESALE_WARDROBES, resaleChip, resaleFeedKey } from "@/lib/resale-feed";
import type { Card, Cover, SellerSummary } from "@/lib/types";

type Wardrobe = SellerSummary & { collage: (Cover | null)[] };

// «Новое» and «Популярное» are orders, not filters: the sort menu beside «Фильтры» now does that job. The chips
// themselves live in the control row: «До 50 BYN» right of «Мой размер» (RESALE_SIDE_CHIPS).
const PAGE = RESALE_PAGE;

/**
 * «Вторичка» 古着: the second-hand market, everything from private sellers (brands have the home page to themselves).
 * The phone tab bar leads here instead of «Гардеробы».
 */
function ResaleFeed() {
  const router = useRouter();
  const params = useSearchParams();
  const { me, loading: sessionLoading } = useSession();
  const chip = resaleChip(params.get("chip"));
  const setChip = (c: string) => router.replace(c === "new" ? "/resale" : `/resale?chip=${c}`, { scroll: false });
  // A search in the address (components/search-view.tsx) takes the feed's place; a search by photo the whole page.
  const searching = useSearching();
  const photo = params.get("photo");
  const sort = params.get("sort") ?? DEFAULT_SORT;
  const feed = useInfiniteCards<{ items: Card[]; total: number; chip: string }>((offset) => (searching || photo ? null : resaleFeedKey(chip, offset, sort === DEFAULT_SORT ? null : sort)));
  const sentinel = useSentinel(feed.loadMore, !feed.done);
  const showFeed = !searching && !photo && params.get("mode") !== "swipe";
  const sections = showFeed && chip === "new" && feed.items.length > 0;
  const wardrobes = useSWR<{ items: Wardrobe[] }>(sections ? RESALE_WARDROBES : null);
  const fullWardrobes = wardrobes.data?.items.filter(fullCollage).slice(0, 10) ?? [];

  // «Свайп» here deals only second-hand items, as the home page's deals only brands.
  const setMode = (mode: "feed" | "swipe") => router.replace(mode === "swipe" ? "/resale?mode=swipe" : "/resale", { scroll: false });
  const swipeProbe = useSWR<{ items: Card[] }>(sessionLoading || !showFeed || !feed.data ? null : "/swipe/deck?context=swipe_mode&market=resale&limit=1", { revalidateOnFocus: false });
  const [swipeEmpty, setSwipeEmpty] = useState(false);
  const noSwipe = swipeEmpty || swipeProbe.data?.items.length === 0;
  const swipeMode = params.get("mode") === "swipe" && !noSwipe;
  const onSwipeEmpty = useCallback(() => {
    setSwipeEmpty(true);
    router.replace("/resale", { scroll: false });
  }, [router]);
  // Swiping takes the whole screen, as on the home page (globals.css, html[data-immersive]).
  useLayoutEffect(() => {
    if (!swipeMode) return;
    const root = document.documentElement;
    root.dataset.immersive = "";
    window.scrollTo(0, 0);
    return () => {
      delete root.dataset.immersive;
    };
  }, [swipeMode]);

  const modeSwitch = !noSwipe && !searching && (
    <div role="radiogroup" aria-label="Режим просмотра" className="mode-track flex shrink-0 rounded-full bg-surface p-0.5 text-sm shadow-[inset_0_0_0_1px_var(--line-strong)]">
      {(
        [
          ["feed", "Лента"],
          ["swipe", "Свайп"],
        ] as const
      ).map(([m, label]) => (
        <button
          key={m}
          role="radio"
          aria-checked={(m === "swipe") === swipeMode}
          onClick={() => setMode(m)}
          className={`h-8 rounded-full px-3.5 font-medium transition-colors ${(m === "swipe") === swipeMode ? "text-accent-ink" : "text-ink-2 hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (photo) return <PhotoResults key={photo} id={photo} />;

  if (swipeMode) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 md:px-6">
        <div className="flex pt-4">{modeSwitch}</div>
        <ModeSwap mode="swipe">
          <div className="py-6">
            <SwipeDeck context="swipe_mode" market="resale" limit={30} onEmpty={onSwipeEmpty} />
          </div>
        </ModeSwap>
      </div>
    );
  }

  // Laid out like the home page: the chips on top, the first screen of items, then the wardrobes and «Продайте»,
  // then the rest of the feed under «Ещё вещи».
  const [first, rest] = [feed.items.slice(0, PAGE), feed.items.slice(PAGE)];
  return (
    <div className="mx-auto max-w-[1440px] px-4 md:px-6">
      <FeedToolbar>
        <DragRow viewportClassName="-my-2 -ml-4 min-w-0 flex-1 md:-ml-6" className="items-center gap-3 px-4 py-2 md:px-6">
          {modeSwitch}
          <MySizeChip />
          <div className="flex shrink-0 gap-2">
            {RESALE_SIDE_CHIPS.map(([key, label]) => (
              <Chip key={key} active={!searching && chip === key} onClick={() => setChip(key)}>
                {label}
              </Chip>
            ))}
          </div>
        </DragRow>
      </FeedToolbar>

      {searching ? (
        <SearchResults key={params.toString()} />
      ) : feed.error && !feed.data ? (
        <ErrorState message="Не удалось загрузить вещи" onRetry={() => feed.mutate()} />
      ) : !feed.data ? (
        <div className="pt-2">
          <MasonrySkeleton />
        </div>
      ) : feed.items.length === 0 ? (
        <EmptyState title={chip === "new" ? "На вторичке пока пусто" : "Здесь пока ничего нет"} hint="Выставьте свою вещь — это займёт около минуты">
          <ButtonLink href="/sell" variant="shu">
            Продать вещь
          </ButtonLink>
        </EmptyState>
      ) : (
        <ModeSwap mode="feed">
        <>
          <div className="pt-2">
            <Masonry items={first} source="feed" />
          </div>

          {sections && (
            <div className="flex flex-col gap-16 pt-12 md:gap-24 md:pt-16">
              {fullWardrobes.length > 0 && (
                <section className="reveal">
                  <SectionHeader kanji="箪笥" title="Гардеробы" href="/wardrobes" />
                  <WardrobeCards wardrobes={fullWardrobes} onFollowChange={() => void wardrobes.mutate()} />
                </section>
              )}
              {/* «Продайте то, что не носите» belongs here, not among the brands on the home page. */}
              {!sessionLoading && !me?.isSeller && <SellBand />}
            </div>
          )}

          {(rest.length > 0 || feed.loadingMore) && (
            <div className={sections ? "pt-16 md:pt-24" : "pt-4"}>
              {sections && <SectionHeader kanji="品々" title="Ещё вещи" />}
              <Masonry items={rest} source="feed" eager={false} pending={feed.loadingMore ? "row" : 0} />
            </div>
          )}
          <div ref={sentinel} className="h-24" />
        </>
        </ModeSwap>
      )}
    </div>
  );
}

export default function ResalePage() {
  return (
    <Suspense fallback={<FeedShell />}>
      <ResaleFeed />
    </Suspense>
  );
}
