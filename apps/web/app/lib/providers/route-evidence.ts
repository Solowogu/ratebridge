import {
  isValidVerificationDate,
  isValidSourceUrl
} from "./pricing-validation";

import type { ProviderRoute } from "./route-config";

export type EvidenceStatus =
  | "confirmed"
  | "provisional"
  | "unverified";

export type TransactionType =
  | "external_transfer"
  | "wallet_conversion"
  | "internal_transfer"
  | "unknown";

export type PricingStatus =
  | "documented"
  | "unknown"
  | "conflicting";

export type RouteEvidence = {
  provider: string;
  fromCurrency: string;
  toCurrency: string;
  evidenceStatus: EvidenceStatus;
  transactionType: TransactionType;
  pricingStatus: PricingStatus;
  sourceUrl: string;
  verifiedAt: string | null;
  reviewRequired: boolean;
};

const confirmedRouteEvidence: readonly RouteEvidence[] = [
  {
    provider: "CadRemit",
    fromCurrency: "CAD",
    toCurrency: "CAD",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "documented",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/cad-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
  {
    provider: "CadRemit",
    fromCurrency: "CAD",
    toCurrency: "USD",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "unknown",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/cad-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
  {
    provider: "CadRemit",
    fromCurrency: "CAD",
    toCurrency: "NGN",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "unknown",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/cad-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
  {
    provider: "CadRemit",
    fromCurrency: "USD",
    toCurrency: "USD",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "unknown",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/usd-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
  {
    provider: "CadRemit",
    fromCurrency: "EUR",
    toCurrency: "EUR",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "documented",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/eur-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
  {
    provider: "CadRemit",
    fromCurrency: "EUR",
    toCurrency: "USD",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "unknown",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/eur-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
  {
    provider: "CadRemit",
    fromCurrency: "EUR",
    toCurrency: "NGN",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "unknown",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/eur-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
  {
    provider: "CadRemit",
    fromCurrency: "NGN",
    toCurrency: "NGN",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "conflicting",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/naira-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
  {
    provider: "CadRemit",
    fromCurrency: "NGN",
    toCurrency: "USD",
    evidenceStatus: "confirmed",
    transactionType: "external_transfer",
    pricingStatus: "unknown",
    sourceUrl:
      "https://support.cadremit.com/portal/en/kb/articles/naira-transactions",
    verifiedAt: "2026-12-31",
    reviewRequired: false,
  },
];

export function getRouteEvidence(
  route: ProviderRoute
): RouteEvidence {
  const confirmed = confirmedRouteEvidence.find(
    (evidence) =>
      route.status === "supported" &&
      evidence.provider === route.provider &&
      evidence.fromCurrency === route.fromCurrency &&
      evidence.toCurrency === route.toCurrency
  );

  if (confirmed) {
    return { ...confirmed };
  }

  const conflictingPricing =
    route.provider === "CadRemit" &&
    route.fromCurrency === "NGN" &&
    route.toCurrency === "NGN";

  return {
    provider: route.provider,
    fromCurrency: route.fromCurrency,
    toCurrency: route.toCurrency,
    evidenceStatus:
      route.status === "supported"
        ? "provisional"
        : "unverified",
    transactionType: "unknown",
    pricingStatus: conflictingPricing
      ? "conflicting"
      : "unknown",
    sourceUrl: route.sourceUrl,
    verifiedAt: null,
    reviewRequired: true,
  };
}

export const EVIDENCE_MAX_AGE_MS =
  90 * 24 * 60 * 60 * 1000;

export function hasConfirmedExternalTransfer(
  evidence: RouteEvidence,
  now: number = Date.now()
): boolean {
  if (
    !evidence ||
    evidence.evidenceStatus !== "confirmed" ||
    evidence.transactionType !== "external_transfer" ||
    evidence.reviewRequired !== false ||
    !isValidSourceUrl(evidence.sourceUrl) ||
    !isValidVerificationDate(evidence.verifiedAt, now)
  ) {
    return false;
  }

  const verifiedAt = Date.parse(
    evidence.verifiedAt + "T00:00:00.000Z"
  );

  return now - verifiedAt <= EVIDENCE_MAX_AGE_MS;
}

export function hasDocumentedPricing(
  evidence: RouteEvidence,
  now: number = Date.now()
): boolean {
  return (
    hasConfirmedExternalTransfer(evidence, now) &&
    evidence.pricingStatus === "documented"
  );
}
