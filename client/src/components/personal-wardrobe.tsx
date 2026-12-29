"use client";

import { redirect, useSearchParams } from "next/navigation";
import FavoritesPage from "@/app/favorites/page";
import { WardrobeView } from "./wardrobe-view";
import { Archive } from "./wardrobe-archive";

export function PersonalWardrobe({ username }: { username: string }) {
  const space = useSearchParams().get("space");
  if (space === "wear") redirect("/purchases#wardrobe");
  if (space !== "seek" && space !== "want" && space !== "looks")
    return <WardrobeView privateView username={username} />;
  if (space === "want") return <FavoritesPage />;
  return (
    <div className="page-wide pt-6 pb-32 md:pt-10">
      <Archive key={space} space={space} />
    </div>
  );
}
