"use client";

import type { ProviderQuote } from "../lib/providers/types";
import {
  getTimestampAge,
  getFreshnessStatus,
  LIVE_QUOTE_MAX_AGE_MS,
  REFERENCE_RATE_MAX_AGE_MS,
} from "../lib/providers/freshness";

type QuoteTimestampProps = {
  quote: ProviderQuote;
  now: number | null;
};

function formatTimestampAge(
  timestamp: unknown,
  now: number
): string {
  const age = getTimestampAge(timestamp, now);

  if (age === null) {
    return "unavailable";
  }

  const seconds = Math.floor(age / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 10) {
    return "just now";
  }

  if (seconds < 60) {
    return `${seconds} seconds ago`;
  }

  if (minutes < 60) {
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  }

  if (hours < 24) {
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }

  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

export default function QuoteTimestamp({
  quote,
  now,
}: QuoteTimestampProps) {
  if (now === null) {
    return (
      <div className="mt-2 text-xs text-gray-500">
        Checking timestamp information...
      </div>
    );
  }

  const isLive = quote.quoteType === "live";

  const sameCurrencyReference =
    !isLive &&
    quote.referenceRateSource ===
      "PagoSync same-currency conversion";

  const rateTimestamp = isLive
    ? quote.providerRateUpdatedAt
    : sameCurrencyReference
      ? quote.calculatedAt
      : quote.referenceRateUpdatedAt;

  const freshness = getFreshnessStatus(
    rateTimestamp,
    isLive
      ? LIVE_QUOTE_MAX_AGE_MS
      : REFERENCE_RATE_MAX_AGE_MS,
    now
  );

  const freshnessSubject = isLive
    ? "live rate"
    : sameCurrencyReference
      ? "estimate calculation"
      : "reference rate";

  const freshnessLabel =
    freshness === "fresh"
      ? `Fresh ${freshnessSubject}`
      : freshness === "stale"
        ? `Stale ${freshnessSubject}`
        : sameCurrencyReference
          ? "Estimate calculation freshness unknown"
          : "Rate freshness unknown";

    const freshnessClass =
    freshness === "fresh"
      ? "text-green-700"
      : freshness === "stale"
        ? "text-amber-700"
        : "text-gray-600";

  return (
    <div className="mt-2 space-y-1 text-xs leading-4 text-gray-500">
      {isLive ? (
        <>
          <div>
            Provider rate updated:{" "}
            {formatTimestampAge(
              quote.providerRateUpdatedAt,
              now
            )}
          </div>

          <div>
            Quote retrieved:{" "}
            {formatTimestampAge(
              quote.retrievedAt,
              now
            )}
          </div>
        </>
      ) : (
        <>
          <div>
            Estimate calculated:{" "}
            {formatTimestampAge(
              quote.calculatedAt,
              now
            )}
          </div>

          {sameCurrencyReference ? (
            <div>
              Reference rate: fixed same-currency conversion
            </div>
          ) : (
            <div>
              Reference rate updated:{" "}
              {formatTimestampAge(
                quote.referenceRateUpdatedAt,
                now
              )}
            </div>
          )}

          <div>
            Reference retrieved:{" "}
            {formatTimestampAge(
              quote.referenceRateRetrievedAt,
              now
            )}
          </div>

          <div>
            Reference source:{" "}
            {quote.referenceRateSource ?? "Unavailable"}
          </div>
        </>
      )}

      {sameCurrencyReference && (
        <div className="text-gray-600">
          External reference timestamp not applicable
        </div>
      )}

      <div className={`font-medium ${freshnessClass}`}>
        {freshnessLabel}
      </div>
    </div>
  );
}