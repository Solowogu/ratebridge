
import type { ProviderQuote } from "./types";

import {
  getFreshnessStatus,
  LIVE_QUOTE_MAX_AGE_MS,
  REFERENCE_RATE_MAX_AGE_MS,
} from "./freshness";

function hasValidQuoteValues(
  quote: ProviderQuote,
  now: number
): boolean {
  return (
    Number.isFinite(now) &&
    typeof quote.provider === "string" &&
    quote.provider.trim().length > 0 &&
    Number.isFinite(quote.rate) &&
    quote.rate > 0 &&
    Number.isFinite(quote.fee) &&
    quote.fee >= 0 &&
    Number.isFinite(quote.recipientReceives) &&
    quote.recipientReceives > 0
  );
}

function hasValidEligibilityMetadata(
  quote: ProviderQuote,
  now: number
): boolean {
  return (
    typeof quote.eligibilityReason === "string" &&
    quote.eligibilityReason.trim().length > 0 &&
    typeof quote.eligibilityCheckedAt === "string" &&
    Number.isFinite(
      Date.parse(quote.eligibilityCheckedAt)
    ) &&
    Date.parse(quote.eligibilityCheckedAt) <= now
  );
}

export function isQuoteEligibleForRecommendation(
  quote: ProviderQuote,
  now: number
): boolean {
  if (
    !hasValidQuoteValues(quote, now) ||
    !hasValidEligibilityMetadata(quote, now)
  ) {
    return false;
  }

  if (
    quote.quoteType !== "live" ||
    quote.isLive !== true ||
    quote.eligibilityStatus !== "live_quote_available"
  ) {
    return false;
  }

  return (
    getFreshnessStatus(
      quote.providerRateUpdatedAt,
      LIVE_QUOTE_MAX_AGE_MS,
      now
    ) === "fresh"
  );
}

export function isQuoteEligibleForIndicativeComparison(
  quote: ProviderQuote,
  now: number
): boolean {
  if (
    !hasValidQuoteValues(quote, now) ||
    !hasValidEligibilityMetadata(quote, now) ||
    quote.quoteType !== "estimated" ||
    quote.isLive !== false
  ) {
    return false;
  }

  if (
    quote.eligibilityStatus !== "eligible" &&
    quote.eligibilityStatus !== "provisional"
  ) {
    return false;
  }

  if (
    quote.referenceRateSource ===
    "PagoSync same-currency conversion"
  ) {
    return (
      getFreshnessStatus(
        quote.calculatedAt,
        REFERENCE_RATE_MAX_AGE_MS,
        now
      ) === "fresh"
    );
  }

  return (
    getFreshnessStatus(
      quote.referenceRateUpdatedAt,
      REFERENCE_RATE_MAX_AGE_MS,
      now
    ) === "fresh"
  );
}

function findBestQuote<T extends ProviderQuote>(
  quotes: readonly T[]
): T | null {
  return quotes.reduce<T | null>((best, quote) => {
    if (!best) {
      return quote;
    }

    if (
      quote.recipientReceives >
      best.recipientReceives
    ) {
      return quote;
    }

    if (
      quote.recipientReceives ===
      best.recipientReceives
    ) {
      if (quote.fee < best.fee) {
        return quote;
      }

      if (
        quote.fee === best.fee &&
        quote.provider < best.provider
      ) {
        return quote;
      }
    }

    return best;
  }, null);
}

export function getQuoteRecommendations<
  T extends ProviderQuote
>(
  quotes: readonly T[],
  now: number
) {
  const eligibleProviders = quotes.filter(
    (quote) =>
      isQuoteEligibleForRecommendation(quote, now)
  );

  const liveProviders = eligibleProviders.filter(
    (quote) => quote.quoteType === "live"
  );

  const estimatedProviders = quotes.filter(
    (quote) =>
      isQuoteEligibleForIndicativeComparison(
        quote,
        now
      )
  );

  const bestLiveProvider = findBestQuote(
    liveProviders
  );

  const bestEstimatedProvider = findBestQuote(
    estimatedProviders
  );

  const bestProvider = bestLiveProvider;

  const comparableProviders = bestProvider
    ? liveProviders
    : [];

  const averageRecipientAmount =
    comparableProviders.length > 0
      ? comparableProviders.reduce(
          (total, quote) =>
            total + quote.recipientReceives,
          0
        ) / comparableProviders.length
      : 0;

  return {
    eligibleProviders,
    liveProviders,
    estimatedProviders,
    bestLiveProvider,
    bestEstimatedProvider,
    bestProvider,
    comparableProviders,
    averageRecipientAmount,
    excludedProviderCount:
      quotes.length - eligibleProviders.length,
    indicativeProviderCount:
      estimatedProviders.length,
  };
}
