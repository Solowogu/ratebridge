import type {
  FeeRule,
  PricingRule,
  PricingComponentEvidence
} from "./pricing-config";

import {
  isSupportedCurrency
} from "./route-config";

function isNonNegativeNumber(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0
  );
}

export function isValidVerificationDate(
  value: unknown,
  now: number = Date.now()
): boolean {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(now)
  ) {
    return false;
  }

  const timestamp = Date.parse(
    value + "T00:00:00.000Z"
  );

  return (
    Number.isFinite(timestamp) &&
    timestamp <= now &&
    new Date(timestamp)
      .toISOString()
      .slice(0, 10) === value
  );
}

export function isValidSourceUrl(
  value: unknown
): boolean {
  if (typeof value !== "string") {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname.length > 0 &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function isValidFeeRule(
  fee: FeeRule
): boolean {
  if (!fee || typeof fee !== "object") {
    return false;
  }

  if (fee.type === "unknown") {
    return true;
  }

  if (
    fee.currency !== "source" &&
    fee.currency !== "target" &&
    !isSupportedCurrency(fee.currency)
  ) {
    return false;
  }

  if (fee.type === "fixed") {
    return isNonNegativeNumber(fee.amount);
  }

  if (fee.type === "percentage") {
    if (
      !isNonNegativeNumber(fee.rate) ||
      fee.rate > 1
    ) {
      return false;
    }

    if (
      fee.minimum !== undefined &&
      !isNonNegativeNumber(fee.minimum)
    ) {
      return false;
    }

    if (
      fee.maximum !== undefined &&
      !isNonNegativeNumber(fee.maximum)
    ) {
      return false;
    }

    if (
      fee.minimum !== undefined &&
      fee.maximum !== undefined &&
      fee.minimum > fee.maximum
    ) {
      return false;
    }

    return true;
  }

  return false;
}

export function isValidPricingComponentEvidence(
  evidence: PricingComponentEvidence,
  now: number = Date.now()
): boolean {
  if (
    !evidence ||
    typeof evidence !== "object" ||
    Array.isArray(evidence) ||
    !Number.isFinite(now)
  ) {
    return false;
  }

  if (
    !["estimated", "documented", "unknown", "conflicting"]
      .includes(evidence.status)
  ) {
    return false;
  }

  if (
    typeof evidence.notes !== "string" ||
    !evidence.notes.trim()
  ) {
    return false;
  }

  if (
    evidence.sourceUrl !== null &&
    !isValidSourceUrl(evidence.sourceUrl)
  ) {
    return false;
  }

  if (evidence.status === "documented") {
    return (
      isValidSourceUrl(evidence.sourceUrl) &&
      isValidVerificationDate(evidence.verifiedAt, now)
    );
  }

  return evidence.verifiedAt === null;
}

export function isValidPricingRule(
  rule: PricingRule,
  now: number = Date.now()
): boolean {
  if (!rule || typeof rule !== "object") {
    return false;
  }

  if (
    typeof rule.provider !== "string" ||
    !rule.provider.trim() ||
    typeof rule.deliveryTime !== "string" ||
    !rule.deliveryTime.trim() ||
    typeof rule.notes !== "string" ||
    !rule.notes.trim()
  ) {
    return false;
  }

  if (
    !["estimated", "documented",
      "unknown", "conflicting"]
      .includes(rule.evidenceStatus)
  ) {
    return false;
  }

  if (
    rule.pricingType !== "standard" &&
    rule.pricingType !== "promotional"
  ) {
    return false;
  }

  const hasFrom = rule.fromCurrency !== undefined;
  const hasTo = rule.toCurrency !== undefined;

  if (hasFrom !== hasTo) {
    return false;
  }

  if (
    rule.fromCurrency !== undefined &&
    !isSupportedCurrency(rule.fromCurrency)
  ) {
    return false;
  }

  if (
    rule.toCurrency !== undefined &&
    !isSupportedCurrency(rule.toCurrency)
  ) {
    return false;
  }

  if (
    rule.rateMultiplier !== null &&
    (
      !Number.isFinite(rule.rateMultiplier) ||
      rule.rateMultiplier <= 0 ||
      rule.rateMultiplier > 1
    )
  ) {
    return false;
  }

  if (!isValidFeeRule(rule.fee)) {
    return false;
  }

  const hasFeeEvidence =
    rule.feeEvidence !== undefined;

  const hasExchangeRateEvidence =
    rule.exchangeRateEvidence !== undefined;

  // Component evidence must be supplied as a complete pair.
  if (hasFeeEvidence !== hasExchangeRateEvidence) {
    return false;
  }

  if (
    rule.feeEvidence !== undefined &&
    !isValidPricingComponentEvidence(rule.feeEvidence, now)
  ) {
    return false;
  }

  if (
    rule.exchangeRateEvidence !== undefined &&
    !isValidPricingComponentEvidence(
      rule.exchangeRateEvidence,
      now
    )
  ) {
    return false;
  }

  if (
    rule.feeEvidence?.status === "documented" &&
    (
      !hasFrom ||
      !hasTo ||
      rule.fee.type === "unknown"
    )
  ) {
    return false;
  }

  if (
    rule.exchangeRateEvidence?.status === "documented" &&
    (
      !hasFrom ||
      !hasTo ||
      rule.rateMultiplier === null
    )
  ) {
    return false;
  }

  if (rule.evidenceStatus === "documented") {
    if (
      hasFeeEvidence &&
      (
        rule.feeEvidence?.status !== "documented" ||
        rule.exchangeRateEvidence?.status !== "documented"
      )
    ) {
      return false;
    }

    return (
      hasFrom &&
      hasTo &&
      rule.fee.type !== "unknown" &&
      isValidSourceUrl(rule.sourceUrl) &&
      isValidVerificationDate(rule.verifiedAt, now)
    );
  }

  if (rule.verifiedAt !== null) {
    return false;
  }

  return true;
}
