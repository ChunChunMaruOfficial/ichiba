"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useState } from "react";
import useSWR from "swr";
import { FeedShell } from "@/components/feed-shell";
import { Masonry, MasonrySkeleton } from "@/components/masonry";
import { CategoryTiles, SectionHeader, WardrobeCards } from "@/components/sections";
import { useSession } from "@/components/session";
import { Noren } from "@/components/shop/noren";
import { DragRow } from "@/components/drag-row";
import { PhotoResults, SearchResults, SwipeDeck } from "@/components/search-results-lazy";
import { SearchChips, SearchSort, useSearching } from "@/components/search-view";
import { ButtonLink, Chip, EmptyState, ErrorState, Spinner } from "@/components/ui";
import { useInfiniteCards, useSentinel } from "@/lib/hooks";
import { HOME_REFRESH } from "@/lib/glide";
import { FIRST_SCREEN, homeChip, homeFeedKey } from "@/lib/home-feed";
import type { Card, Cover, SellerSummary } from "@/lib/types";

interface HomeData {
  totalVisible: number;
  brandsVisible: number;
  /** The brands with the most on sale, as wardrobe cards. */
  brands: Array<SellerSummary & { collage: (Cover | null)[] }>;
  categories: Array<{ slug: string; label: string; count: number; cover: Cover | null }>;
  forYouAvailable: boolean;
}

// The home feed is the brands' showcase; auctions and «До 50 BYN» belong to the second-hand market (/resale).
const CHIPS = [
  ["for_you", "Для вас"],
  ["new", "Новое"],
  ["popular", "Популярное"],
] as const;

function HomeFeed() {
  const router = useRouter();
  const params = useSearchParams();
  const { me, loading: sessionLoading } = useSession();
  // The cookie goes with the request, so /home needn't wait for /auth/me: one round trip less before the first photo.
  const home = useSWR<HomeData>("/home");
  const forYou = !!home.data?.forYouAvailable;
  // Default chip: «Для вас» for returning users, «Новое» for new ones (frame 06).
  const chip = homeChip(params.get("chip"), forYou);
  // A search in the address (components/search-view.tsx) takes the feed's place; a search by photo the whole page.
  const searching = useSearching();
  const photo = params.get("photo");
  const feed = useInfiniteCards<{ items: Card[]; total: number; chip: string }>((offset) => (!home.data || searching || photo ? null : homeFeedKey(chip, offset)));
  const sentinel = useSentinel(feed.loadMore, !feed.done);
  // A second tap on «Главная» (BottomNav): the page is at its top by now; the feed starts again from its first
  // page with whatever is new, and fades a little while it loads so the tap visibly did something.
  const [refreshing, setRefreshing] = useState(false);
  const { mutate: reloadHome } = home;
  const { setSize } = feed;
  useEffect(() => {
    const onRefresh = () => {
      setRefreshing(true);
      // setSize revalidates by itself: back to one page, and that page fetched anew.
      void Promise.all([reloadHome(), setSize(1)]).finally(() => setRefreshing(false));
    };
    window.addEventListener(HOME_REFRESH, onRefresh);
    return () => window.removeEventListener(HOME_REFRESH, onRefresh);
  }, [reloadHome, setSize]);

  const setChip = (c: string) => router.replace(c === (forYou ? "for_you" : "new") ? "/" : `/?chip=${c}`, { scroll: false });
  const isDefaultChip = !CHIPS.some(([key]) => key === params.get("chip"));
  const smallCatalog = (home.data?.totalVisible ?? 0) < 8;
  const [first, rest] = [feed.items.slice(0, FIRST_SCREEN), feed.items.slice(FIRST_SCREEN)];

  const chips = CHIPS.filter(([key]) => key !== "for_you" || (me && forYou));
  // «Свайп» mode (decision D2): one item at a time, right = ♡, left = не моё.
  const setMode = (mode: "feed" | "swipe") => router.replace(mode === "swipe" ? "/?mode=swipe" : "/", { scroll: false });
  // Nothing left to swipe: the switch disappears and only the feed stays.
  const swipeProbe = useSWR<{ items: Card[] }>(sessionLoading ? null : "/swipe/deck?context=swipe_mode&market=brands&limit=1", { revalidateOnFocus: false });
  const [swipeEmpty, setSwipeEmpty] = useState(false);
  const noSwipe = swipeEmpty || swipeProbe.data?.items.length === 0;
  const swipeMode = params.get("mode") === "swipe" && !noSwipe;
  const onSwipeEmpty = useCallback(() => {
    setSwipeEmpty(true);
    router.replace("/", { scroll: false });
  }, [router]);
  // Swiping takes the whole screen: no bottom tabs, footer or search row (globals.css, html[data-immersive]).
  useLayoutEffect(() => {
    if (!swipeMode) return;
    const root = document.documentElement;
    root.dataset.immersive = "";
    window.scrollTo(0, 0);
    return () => {
      delete root.dataset.immersive;
    };
  }, [swipeMode]);

  if (photo) return <PhotoResults key={photo} id={photo} />;

  return (
    <div className="mx-auto max-w-[1440px] px-4 md:px-6">
      {/* Discovery bar */}
      <div className="under-header z-30 -mx-4 px-4 pb-3 pt-4 md:-mx-6 md:px-6">
        {/* One row that scrolls as a whole on phones: the mode switch travels with the chips. */}
        <div className="flex items-center gap-3">
        <DragRow viewportClassName="-my-2 -ml-4 min-w-0 flex-1 md:-ml-6" className="items-center gap-3 px-4 py-2 md:px-6">
          {!noSwipe && !searching && (
          <div role="radiogroup" aria-label="Режим просмотра" className="flex shrink-0 rounded-full bg-surface p-0.5 text-sm shadow-[inset_0_0_0_1px_var(--line-strong)]">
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
                className={`h-8 rounded-full px-3.5 font-medium transition-colors ${(m === "swipe") === swipeMode ? "bg-ink text-accent-ink" : "text-ink-2 hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
          )}
          {!swipeMode && (
            <div className="flex shrink-0 gap-2">
              {chips.map(([key, label]) => (
                <Chip key={key} active={!searching && chip === key} onClick={() => setChip(key)}>
                  {label}
                </Chip>
              ))}
              <SearchChips />
            </div>
          )}
        </DragRow>
        {/* The sorting of a search, pinned at the right end of the row. */}
        {searching && (
          <div className="shrink-0">
            <SearchSort />
          </div>
        )}
        </div>
      </div>

      {swipeMode ? (
        <div className="py-6">
          <SwipeDeck context="swipe_mode" market="brands" limit={30} onEmpty={onSwipeEmpty} />
        </div>
      ) : searching ? (
        <SearchResults key={params.toString()} />
      ) : home.error || feed.error ? (
        <ErrorState message="Не удалось загрузить вещи" onRetry={() => (home.mutate(), feed.mutate())} />
      ) : !feed.data ? (
        <div className="pt-2">
          <MasonrySkeleton />
        </div>
      ) : feed.items.length === 0 ? (
        home.data && !home.data.brandsVisible ? (
          <EmptyState title="Бренды скоро здесь" hint="Белорусские бренды готовят свои витрины. А пока — вещи с историей на вторичке">
            <ButtonLink href="/resale" variant="primary">Открыть вторичку</ButtonLink>
          </EmptyState>
        ) : smallCatalog ? (
          <EmptyState art={<Noren className="mb-2 w-64" />} title="Вещей пока мало" hint="Загляните скоро или выставьте свою — это займёт около минуты">
            <ButtonLink href="/sell" variant="shu">Продать вещь</ButtonLink>
          </EmptyState>
        ) : (
          <EmptyState title="В этой категории пока ничего нет" hint="Посмотрите другие разделы">
            {CHIPS.filter(([k]) => k !== chip && k !== "for_you")
              .slice(0, 3)
              .map(([k, l]) => (
                <Chip key={k} onClick={() => setChip(k)}>
                  {l}
                </Chip>
              ))}
          </EmptyState>
        )
      ) : (
        <>
          {smallCatalog && <p className="mb-4 text-sm text-muted">Вещей пока мало — загляните скоро или выставьте свою.</p>}
          <div className={`pt-2 transition-opacity duration-300 ${refreshing ? "opacity-40" : ""}`} aria-busy={refreshing}>
            <Masonry items={first} source="feed" />
          </div>

          {isDefaultChip && home.data && !smallCatalog && (
            <div className="flex flex-col gap-16 pt-12 md:gap-24 md:pt-16">
              {home.data.brands.length > 0 && (
                <section className="reveal">
                  <SectionHeader kanji="銘柄" title="Бренды" />
                  <WardrobeCards
                    wardrobes={home.data.brands}
                    onFollowChange={(username, v) =>
                      home.mutate((d) => d && { ...d, brands: d.brands.map((w) => (w.username === username ? { ...w, isFollowing: v, followers: w.followers + (v ? 1 : -1) } : w)) }, { revalidate: false })
                    }
                  />
                </section>
              )}
              {home.data.categories.length > 0 && (
                <section className="reveal">
                  <SectionHeader kanji="市場" title="Категории" />
                  <CategoryTiles categories={home.data.categories} />
                </section>
              )}
            </div>
          )}

          {rest.length > 0 && (
            <div className={isDefaultChip && home.data && !smallCatalog ? "pt-16 md:pt-24" : "pt-4"}>
              {/* The heading sits right on its grid; the gap above separates it from the sections. */}
              {isDefaultChip && home.data && !smallCatalog && <SectionHeader kanji="品々" title="Ещё вещи" />}
              <Masonry items={rest} source="feed" eager={false} />
            </div>
          )}
          <div ref={sentinel} className="flex h-24 items-center justify-center">
            {feed.loadingMore && <Spinner className="text-muted" />}
          </div>
        </>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<FeedShell />}>
      <HomeFeed />
    </Suspense>
  );
}
