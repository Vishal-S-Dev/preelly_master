/**
 * A listing carries two price fields: `productPrice` (or, on some DTOs, `productPriceValue`),
 * written by the post-ad/admin flows, and the legacy `price` column, left at a placeholder (1)
 * once the real amount moves to `productPrice`. Reading `price` alone shows "AED 1" for those
 * listings; reading a real `productPrice` of 0 as a fallback trigger (rather than as "the
 * listing genuinely has no price") shows "AED 0" for a giveaway/on-request listing.
 *
 * Mirrors `getProductListingPrice`/`formatListingPrice` in
 * `front/src/shared/components/categoryBrowseShared.jsx` (web) and
 * `resolveListingPrice` in `api/utils/listingPrice.js` — keep all three in step.
 */

const LEGACY_PRICE_PLACEHOLDER = 1;

const normalizeListingPrice = (raw: unknown): number | null => {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

export interface ListingPriceFields {
  productPrice?: number | null;
  /** Some DTOs (`ProductDTO`) name the real field `productPriceValue` instead. */
  productPriceValue?: number | null;
  price?: number | null;
}

/**
 * The real listing amount, or `null` when the listing has no price (a giveaway, or
 * "price on request"). Prefers `productPrice`/`productPriceValue`; falls back to the legacy
 * `price` field only when it isn't the placeholder value the post-ad flow writes.
 */
export const resolveListingPriceAmount = (product?: ListingPriceFields | null): number | null => {
  if (!product) {
    return null;
  }
  const productPrice = normalizeListingPrice(product.productPrice ?? product.productPriceValue);
  if (productPrice != null) {
    return productPrice;
  }
  const legacyPrice = normalizeListingPrice(product.price);
  if (legacyPrice != null && legacyPrice !== LEGACY_PRICE_PLACEHOLDER) {
    return legacyPrice;
  }
  return null;
};

export const PRICE_ON_REQUEST_LABEL = 'Price on request';

/** Formats an already-resolved amount for display — 0/null/undefined means "no price". */
export const formatResolvedListingPrice = (
  amount: number | null | undefined,
  currency?: string | null,
): string => {
  if (amount == null || !(amount > 0)) {
    return PRICE_ON_REQUEST_LABEL;
  }
  const normalizedCurrency =
    typeof currency === 'string' && currency.length === 3 ? currency.toUpperCase() : 'AED';
  return `${normalizedCurrency} ${amount.toLocaleString('en-US')}`;
};

/** Resolves + formats straight from raw DTO/product fields — mirrors web's
 * `formatListingPrice` (shows "Price on request" instead of "AED 0"/"AED 1"). */
export const formatListingPrice = (
  product?: (ListingPriceFields & { currency?: string | null }) | null,
): string => formatResolvedListingPrice(resolveListingPriceAmount(product), product?.currency);
