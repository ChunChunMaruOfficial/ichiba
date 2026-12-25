import { api } from "./api";
import type { ListingDetail, ListingResponse } from "./types";

// One handoff from the availability check to the destination's first SWR fetch.
// Never reuse it for another account, a later visit or a background refresh.
let incoming: { listing: ListingDetail; viewer?: string; expires: number } | undefined;

export function prepareItem(listing: ListingDetail, viewer?: string) {
  incoming = { listing, viewer, expires: Date.now() + 10000 };
}

export function fetchItem(id: string, viewer?: string): Promise<ListingResponse> {
  const entry = incoming;
  if (entry?.listing.id === id) {
    incoming = undefined;
    if (entry.viewer === viewer && Date.now() < entry.expires) return Promise.resolve(entry.listing);
  }
  return api<ListingResponse>("/listings/" + encodeURIComponent(id));
}
