
import type { ProviderQuote } from "./types";

import {
  getFreshnessStatus,
  LIVE_QUOTE_MAX_AGE_MS,
  REFERENCE_RATE_MAX_AGE_MS,
} from "./freshness";

export function isQuoteEligibleForRecommendation(
  quote: ProviderQuote,
  now: number
): boolean {
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(quote.recipientReceives) ||
    quote.recipientReceives <= 0
  ) {
    return false;
  }

  if (quote.quoteType === "live") {
    return (
      getFreshnessStatus(
        quote.providerRateUpdatedAt,
        LIVE_QUOTE_MAX_AGE_MS,
        now
      ) === "fresh"
    );
  }

  if (quote.quoteType !== "estimated") {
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

  const estimatedProviders = eligibleProviders.filter(
    (quote) => quote.quoteType === "estimated"
  );

  const bestLiveProvider = findBestQuote(
    liveProviders
  );

  const bestEstimatedProvider = findBestQuote(
    estimatedProviders
  );

  const bestProvider =
    bestLiveProvider ?? bestEstimatedProvider;

  const comparableProviders = bestProvider
    ? bestProvider.quoteType === "live"
      ? liveProviders
      : estimatedProviders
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
  };
}
