import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { preconnect, preload } from "react-dom";
import { FeedShell } from "@/components/feed-shell";
import { SwrFallback } from "@/components/swr-fallback";
import { serverFetch } from "@/lib/server";
import { homeChip, homeFeedKey } from "@/lib/home-feed";
import { og } from "@/lib/og";
import type { Card } from "@/lib/types";
import { HOME_DESCRIPTION, HOME_OG_DESCRIPTION, HOME_OG_TITLE } from "@/lib/site-copy";
import HomeClient from "./home-client";

// A server page to carry metadata (a client page can't export it) and the first screen of the feed. The title is
// exactly the app name: Google's OAuth verification looks for the consent screen's app name («ichiba») on the
// homepage's raw HTML, without running scripts.
export const metadata: Metadata = {
  title: { absolute: "ichiba" },
  description: HOME_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: og("/", { title: HOME_OG_TITLE, description: HOME_OG_DESCRIPTION }),
};

/**
 * Guests and search engines get the first screen of the feed in the HTML: the client used to fetch /home, then /feed,
 * only once its scripts ran, so the first photo appeared seconds late on a phone (Lighthouse LCP 8.7 s). A signed-in
 * visitor's feed is their own («Для вас», from the session cookie the server fetch doesn't send), so it stays on the
 * client as before.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, jar] = await Promise.all([searchParams, cookies()]);
  const guest = !jar.has("ichiba_token");
  // The sort menu orders the feed itself, so it is not a search: the guest still gets the first screen in the HTML.
  const sort = typeof params.sort === "string" && params.sort !== "for_you" ? params.sort : null;
  const key = homeFeedKey(homeChip(typeof params.chip === "string" ? params.chip : null, false), 0, sort);
  // Campaign tags leave the same guest feed visible, including its preloaded cover.
  const searching = Object.keys(params).some((k) => k !== "chip" && k !== "sort" && !k.startsWith("utm_"));
  // The brand rail starts after the first 24 items and must not block the cover.
  const feed = guest && !searching ? await serverFetch<{ items?: Card[] }>(key) : null;
  // The first card's photo is the page's largest paint: the connection to the photo host (another origin) and the
  // photo itself start from <head>, before the browser reaches the card. Same srcset and sizes as the card, so the
  // browser takes the preloaded file for it.
  const cover = feed?.items?.find((i) => i.cover)?.cover;
  if (cover) {
    preconnect(new URL(cover.urls.m).origin);
    preload(cover.urls.m, {
      as: "image",
      fetchPriority: "high",
      imageSrcSet: `${cover.urls.s} 320w, ${cover.urls.m} 640w, ${cover.urls.l} 1280w`,
      imageSizes: "(min-width: 1024px) 25vw, 50vw",
    });
  }
  const content = (
    <Suspense fallback={<FeedShell />}>
      <HomeClient signedIn={!guest} />
    </Suspense>
  );
  return (
    <>
      {/* The h1 in the raw HTML must carry the app name itself: the OAuth reviewer and search bots read the page
          without scripts, and the consent screen's app name has to match the homepage. The descriptive words live in
          the meta description and the footer's paragraphs. */}
      <h1 className="sr-only">ichiba</h1>
      {feed ? (
        <SwrFallback pages={{ [key]: feed }}>
          {content}
        </SwrFallback>
      ) : (
        content
      )}
    </>
  );
}
