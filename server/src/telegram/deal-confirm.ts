/** Shared rule for accepting a buy request or an offer: a big sum or below the listing price asks one more tap. */
export const CONFIRM_ACCEPT_FROM = 50;

export const requestNeedsConfirm = (priceTotal: number, listingPrices: ReadonlyArray<number | null>): boolean =>
  priceTotal >= CONFIRM_ACCEPT_FROM || priceTotal < listingPrices.reduce<number>((s, p) => s + (p ?? 0), 0);

export const offerNeedsConfirm = (amount: number, listingPrice: number | null): boolean =>
  amount >= CONFIRM_ACCEPT_FROM || amount < (listingPrice ?? 0);
