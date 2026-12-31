import { withoutLinks } from "./eventMap.js";

// What a card may truthfully say about an event: a price that can still be
// bought, and a venue that is a name rather than a pasted map link.
const isNumber = (value) => value !== undefined && value !== null && value !== "" && !Number.isNaN(Number(value));
const lowest = (prices) => {
  const known = prices.filter(isNumber).map(Number);
  return known.length ? Math.min(...known) : null;
};
const rangePrice = (range) => range?.min ?? range?.price;

/** The ticket types that are on sale and not sold out. */
export const openTiers = (tiers) =>
  (tiers ?? []).filter(
    (tier) => tier?.isActive !== false && !(isNumber(tier?.availableQuantity) && Number(tier.availableQuantity) <= 0),
  );

export const lowestOpenPrice = (event) => {
  const onSale = openTiers(event?.tickets);
  const ranges = event?.priceRanges ?? [];
  return (
    lowest(onSale.map((tier) => tier?.price)) ??
    lowest(ranges.filter((range) => range?.isActive !== false).map(rangePrice)) ??
    lowest(ranges.map(rangePrice)) ??
    lowest([event?.price])
  );
};

export const venueNameOf = (event) =>
  [
    event?.links?.venues?.name,
    event?._embedded?.venues?.[0]?.name,
    event?.links?.venues?.address,
    event?.links?.venues?.city,
    event?.locale,
  ]
    .map(withoutLinks)
    .find(Boolean) ?? "";
