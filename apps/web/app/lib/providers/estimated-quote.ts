import type { ProviderQuote } from "./types";

import {
  getReferenceRateDetails,
  type ReferenceRate
} from "../exchange-rates";

import {
  getProviderPricingDefault,
  getRoutePricingRule
} from "./pricing-config";

import {
  calculatePricing
} from "./pricing-calculator";

import {
  isSupportedCurrency
} from "./route-config";

import {
  getFreshnessStatus,
  REFERENCE_RATE_MAX_AGE_MS
} from "./freshness";

export async function getEstimatedQuote(
  provider: string,
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  sharedReferenceRate?: number | ReferenceRate
): Promise<ProviderQuote> {
  const from =
    typeof fromCurrency === "string"
      ? fromCurrency.trim().toUpperCase()
      : "";

  const to =
    typeof toCurrency === "string"
      ? toCurrency.trim().toUpperCase()
      : "";

  if (
    typeof provider !== "string" ||
    !provider.trim() ||
    !isSupportedCurrency(from) ||
    !isSupportedCurrency(to) ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    throw new Error("Invalid estimated quote request.");
  }

  const rule =
    getRoutePricingRule(provider, from, to) ??
    getProviderPricingDefault(provider);

  if (!rule) {
    throw new Error("Estimated provider pricing unavailable.");
  }

  const reference =
    typeof sharedReferenceRate === "number"
      ? null
      : sharedReferenceRate ??
        (await getReferenceRateDetails(from, to));

  const referenceRate =
    typeof sharedReferenceRate === "number"
      ? sharedReferenceRate
      : reference?.rate ?? NaN;

  if (
    !Number.isFinite(referenceRate) ||
    referenceRate <= 0
  ) {
    throw new Error("Invalid reference exchange rate.");
  }

  const pricing = calculatePricing(
    rule,
    from,
    to,
    amount,
    referenceRate
  );

  const calculatedAt = new Date().toISOString();

  const referenceRateUpdatedAt =
    reference?.updatedAt ?? null;

  const freshnessStatus = getFreshnessStatus(
    from === to
      ? calculatedAt
      : referenceRateUpdatedAt,
    REFERENCE_RATE_MAX_AGE_MS,
    Date.parse(calculatedAt)
  );

  return {
    provider,
    rate: pricing.rate,
    fee: pricing.feeInSourceCurrency,
    recipientReceives: pricing.recipientReceives,
    deliveryTime: rule.deliveryTime,
    isLive: false,
    quoteType: "estimated",
    updatedAt: calculatedAt,
    source: "PagoSync estimate",

    calculatedAt,
    referenceRateUpdatedAt,
    referenceRateRetrievedAt: reference?.retrievedAt,
    referenceRateSource: reference?.source,
    freshnessStatus
  };
}
