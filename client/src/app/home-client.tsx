"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useState } from "react";
import useSWR from "swr";
import { FeedShell } from "@/components/feed-shell";
import { ModeSwap } from "@/components/mode-swap";
import { Masonry, MasonrySkeleton } from "@/components/masonry";
import { SectionHeader, WardrobeCards } from "@/components/sections";
import { useSession } from "@/components/session";
import { Noren } from "@/components/shop/noren";
import Link from "next/link";
import { CartButton, cartItems } from "@/components/cart-button";
import { LookCollage } from "@/components/looks";
import { useMoney } from "@/lib/money";
import { DragRow } from "@/components/drag-row";
import { PhotoResults, SearchResults, SwipeDeck } from "@/components/search-results-lazy";
import { DEFAULT_SORT, FeedToolbar, MySizeChip, useSearching } from "@/components/search-view";
import { ButtonLink, EmptyState, ErrorState } from "@/components/ui";
import { useInfiniteCards, useSentinel } from "@/lib/hooks";
import { HOME_REFRESH } from "@/lib/glide";
import { FIRST_SCREEN, homeChip, homeFeedKey, previewBrands } from "@/lib/home-feed";
import type { Card, Cover, Look, SellerSummary } from "@/lib/types";

interface HomeData {
  totalVisible: number;
  brandsVisible: number;
  /** The brands with the most on sale, as wardrobe cards. */
  brands: Array<SellerSummary & { collage: (Cover | null)[] }>;
}

// The home feed is the brands' showcase; ordering lives in the search's sort menu («Для вас» first).
// The old chips (Для вас / Новое / Популярное) are gone: the feed itself starts with «Для вас» for
// whoever it can personalize (lib/home-feed.ts), and categories live in the catalog menu.
const CHIPS = [
  ["for_you", "Для вас"],
  ["new", "Новое"],
  ["popular", "Популярное"],
] as const;

function HomeFeed({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const { me, loading: sessionLoading } = useSession();
  // Choose the first feed immediately, then follow login and logout in this tab.
  const forYou = sessionLoading ? signedIn : !!me;
  // Default order: «Для вас» for returning users, «Новое» for new ones (frame 06).
  const chip = homeChip(params.get("chip"), forYou);
  // A search in the address (components/search-view.tsx) takes the feed's place; a search by photo the whole page.
  const searching = useSearching();
  const photo = params.get("photo");
  // The sort menu beside «Фильтры» orders the feed itself; the default order is the chip's own.
  const sort = params.get("sort") ?? DEFAULT_SORT;
  const feed = useInfiniteCards<{ items: Card[]; total: number; chip: string }>((offset) => (searching || photo ? null : homeFeedKey(chip, offset, sort === DEFAULT_SORT ? null : sort)));
  const home = useSWR<HomeData>(feed.data && !searching && !photo && params.get("mode") !== "swipe" ? "/home?compact=1" : null);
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

  const isDefaultChip = !CHIPS.some(([key]) => key === params.get("chip"));
  const smallCatalog = previewBrands ? feed.items.length < 8 : !!home.data && home.data.totalVisible < 8;
  const money = useMoney();
  const looks = useSWR<{ items: Look[] }>(isDefaultChip && feed.items.length > FIRST_SCREEN ? "/looks/featured" : null);
  const featured = looks.data?.items ?? [];
  const [first, rest] = [feed.items.slice(0, FIRST_SCREEN), feed.items.slice(FIRST_SCREEN)];

  // «Свайп» mode (decision D2): one item at a time, right = ♡, left = не моё.
  const setMode = (mode: "feed" | "swipe") => router.replace(mode === "swipe" ? "/?mode=swipe" : "/", { scroll: false });
  // Nothing left to swipe: the switch disappears and only the feed stays.
  const swipeProbe = useSWR<{ items: Card[] }>(sessionLoading || !feed.data || searching || photo || params.get("mode") === "swipe" ? null : "/swipe/deck?context=swipe_mode&market=brands&limit=1", { revalidateOnFocus: false });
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
      <FeedToolbar swipeMode={swipeMode}>
        <DragRow viewportClassName="-my-2 -ml-4 min-w-0 flex-1 md:-ml-6" className="items-center gap-3 px-4 py-2 md:px-6">
          {!noSwipe && (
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
          )}
          {!swipeMode && <MySizeChip />}
        </DragRow>
      </FeedToolbar>

      {swipeMode ? (
        <ModeSwap mode="swipe">
          <div className="py-6">
            <SwipeDeck context="swipe_mode" market="brands" limit={30} onEmpty={onSwipeEmpty} />
          </div>
        </ModeSwap>
      ) : searching ? (
        <SearchResults key={params.toString()} />
      ) : feed.error && !feed.data ? (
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
          <EmptyState title="Здесь пока ничего нет" hint="Посмотрите каталог или уберите часть фильтров">
            <ButtonLink href="/c" variant="secondary">Открыть каталог</ButtonLink>
          </EmptyState>
        )
      ) : (
        <ModeSwap mode="feed">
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
              {/* Плитки категорий убраны: краткие пути к категориям живут в «Каталоге» (шапка). */}
            </div>
          )}

          {(rest.length > 0 || feed.loadingMore) && (
            <div className={isDefaultChip && home.data && !smallCatalog ? "pt-16 md:pt-24" : "pt-4"}>
              {/* The heading sits right on its grid; the gap above separates it from the sections. */}
              {isDefaultChip && home.data && !smallCatalog && <SectionHeader kanji="品々" title="Ещё вещи" />}
              <Masonry items={featured.length ? rest.slice(0, FIRST_SCREEN) : rest} source="feed" eager={false} pending={!featured.length && feed.loadingMore ? "row" : 0} />
              {featured.length > 0 && (
                <>
                  <section className="reveal my-16 md:my-24">
                    <SectionHeader kanji="装い" title="Образы" />
                    <DragRow snap viewportClassName="-mx-4 md:-mx-6" className="gap-4 px-4 pb-2 md:px-6">
                      {featured.map((look) => (
                        <div key={look.id} className="w-64 rounded-[22px] bg-surface p-2.5 shadow-[inset_0_0_0_1px_var(--line)] transition-shadow hover:shadow-[var(--shadow-paper)]">
                          <Link href={"/looks/" + look.id} className="block">
                            <LookCollage covers={look.items.map((item) => item.cover)} className="aspect-square w-full" />
                            <span className="mt-3 block truncate px-1 font-semibold">{look.title}</span>
                            <span className="flex justify-between px-1 py-1 text-sm text-ink-2">
                              <span>Вещей в образе — {look.available}</span>
                              <b className="tabular">{money.format(look.total)}</b>
                            </span>
                          </Link>
                          {cartItems(look.items, me?.id).length === look.items.length && (
                            <CartButton items={look.items} className="btn-wa btn-wa-ink mt-2 w-full rounded-xl py-2 text-sm font-semibold" />
                          )}
                        </div>
                      ))}
                    </DragRow>
                  </section>
                  <Masonry items={rest.slice(FIRST_SCREEN)} source="feed" eager={false} pending={feed.loadingMore ? "row" : 0} />
                </>
              )}
            </div>
          )}
          <div ref={sentinel} className="h-24" />
        </>
        </ModeSwap>
      )}
    </div>
  );
}

export default function HomePage({ signedIn }: { signedIn: boolean }) {
  return (
    <Suspense fallback={<FeedShell />}>
      <HomeFeed signedIn={signedIn} />
    </Suspense>
  );
}
