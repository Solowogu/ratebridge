import type { ProviderQuote } from "./types";
import {
  getReferenceRateDetails,
  type ReferenceRate,
} from "../exchange-rates";
import {
  getFreshnessStatus,
  REFERENCE_RATE_MAX_AGE_MS,
} from "./freshness";

export async function getLemFiQuote(
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  sharedReferenceRate?: number | ReferenceRate
): Promise<ProviderQuote> {
  if (
    !fromCurrency ||
    !toCurrency ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    throw new Error("Invalid LemFi quote request.");
  }

  const reference =
    typeof sharedReferenceRate === "number"
      ? null
      : sharedReferenceRate ??
      (await getReferenceRateDetails(
        fromCurrency.toUpperCase(),
        toCurrency.toUpperCase()
      ));

  const referenceRate =
    typeof sharedReferenceRate === "number"
      ? sharedReferenceRate
      : reference?.rate ?? NaN;

  if (!Number.isFinite(referenceRate) || referenceRate <= 0) {
    throw new Error("Invalid LemFi reference exchange rate.");
  }

  // Estimated LemFi pricing.
  // Replace with official/live provider data when available.
  const estimatedRate = referenceRate * 0.996;
  const fee = 0;

  const calculatedAt = new Date().toISOString();

  const referenceRateUpdatedAt =
    reference?.updatedAt ?? null;

  const freshnessStatus = getFreshnessStatus(
    referenceRateUpdatedAt,
    REFERENCE_RATE_MAX_AGE_MS,
    Date.parse(calculatedAt)
  );

  return {
    provider: "LemFi",
    rate: estimatedRate,
    fee,
    recipientReceives:
      Math.max(amount - fee, 0) * estimatedRate,
    deliveryTime: "Usually within minutes",
    isLive: false,
    quoteType: "estimated",
    updatedAt: calculatedAt,
    source: "PagoSync estimate",

    calculatedAt,
    referenceRateUpdatedAt,
    referenceRateRetrievedAt: reference?.retrievedAt,
    referenceRateSource: reference?.source,
    freshnessStatus,
  };
}