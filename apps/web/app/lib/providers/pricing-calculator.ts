import type {
  PricingRule
} from "./pricing-config";

import {
  isValidPricingRule
} from "./pricing-validation";

import {
  isSupportedCurrency,
  type SupportedCurrency
} from "./route-config";

export type PricingCalculation = {
  rate: number;
  fee: number;
  feeCurrency: SupportedCurrency;
  feeInSourceCurrency: number;
  recipientReceives: number;
};

export function calculatePricing(
  rule: PricingRule,
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  referenceRate: number
): PricingCalculation {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();

  if (
    !isSupportedCurrency(from) ||
    !isSupportedCurrency(to)
  ) {
    throw new Error("Unsupported pricing currency.");
  }

  if (
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    throw new Error("Invalid transfer amount.");
  }

  if (
    !Number.isFinite(referenceRate) ||
    referenceRate <= 0
  ) {
    throw new Error("Invalid reference rate.");
  }

  if (!isValidPricingRule(rule)) {
    throw new Error("Invalid pricing rule.");
  }

  if (
    rule.fromCurrency !== undefined &&
    rule.fromCurrency !== from
  ) {
    throw new Error("Pricing source currency mismatch.");
  }

  if (
    rule.toCurrency !== undefined &&
    rule.toCurrency !== to
  ) {
    throw new Error("Pricing target currency mismatch.");
  }

  if (
    rule.evidenceStatus === "unknown" ||
    rule.evidenceStatus === "conflicting"
  ) {
    throw new Error("Unresolved pricing evidence.");
  }

  if (rule.pricingType === "promotional") {
    throw new Error("Promotional eligibility not established.");
  }

  if (rule.fee.type === "unknown") {
    throw new Error("Transfer fee is unknown.");
  }

  const sameCurrency = from === to;

  // Reject unresolved fee evidence for every transfer.
  if (
    rule.feeEvidence?.status === "unknown" ||
    rule.feeEvidence?.status === "conflicting"
  ) {
    throw new Error("Unresolved fee evidence.");
  }

  // Exchange-rate evidence is relevant only when
  // converting between different currencies.
  if (
    !sameCurrency &&
    (
      rule.exchangeRateEvidence?.status === "unknown" ||
      rule.exchangeRateEvidence?.status === "conflicting"
    )
  ) {
    throw new Error("Unresolved exchange-rate evidence.");
  }

  if (
    !sameCurrency &&
    rule.rateMultiplier === null
  ) {
    throw new Error("Exchange-rate multiplier is unknown.");
  }

  const rate = sameCurrency
    ? 1
    : referenceRate * rule.rateMultiplier!;

  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("Invalid calculated exchange rate.");
  }

  const feeCurrency =
    rule.fee.currency === "source"
      ? from
      : rule.fee.currency === "target"
        ? to
        : rule.fee.currency;

  if (
    feeCurrency !== from &&
    feeCurrency !== to
  ) {
    throw new Error(
      "Third-currency fee conversion is unavailable."
    );
  }

  const feeUsesSourceCurrency =
    feeCurrency === from;

  const feeBasis = feeUsesSourceCurrency
    ? amount
    : amount * rate;

  let fee: number;

  if (rule.fee.type === "fixed") {
    fee = rule.fee.amount;
  } else {
    fee = feeBasis * rule.fee.rate;

    if (rule.fee.minimum !== undefined) {
      fee = Math.max(fee, rule.fee.minimum);
    }

    if (rule.fee.maximum !== undefined) {
      fee = Math.min(fee, rule.fee.maximum);
    }
  }

  const feeInSourceCurrency =
    feeUsesSourceCurrency
      ? fee
      : fee / rate;

  if (
    !Number.isFinite(fee) ||
    !Number.isFinite(feeInSourceCurrency) ||
    feeInSourceCurrency >= amount
  ) {
    throw new Error("Fee exceeds available transfer amount.");
  }

  const recipientReceives =
    (amount - feeInSourceCurrency) * rate;

  if (
    !Number.isFinite(recipientReceives) ||
    recipientReceives <= 0
  ) {
    throw new Error("Invalid recipient amount.");
  }

  return {
    rate,
    fee,
    feeCurrency,
    feeInSourceCurrency,
    recipientReceives
  };
}
