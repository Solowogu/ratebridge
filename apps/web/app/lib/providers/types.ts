import type { FreshnessStatus } from "./freshness";

export type ProviderQuote = {
  provider: string;
  rate: number;
  fee: number;
  recipientReceives: number;
  deliveryTime: string;
  paymentMethod?: string;
  isLive: boolean;
  quoteType: "live" | "estimated";
  updatedAt: string;
  source: string;

  // Live provider rate metadata
  providerRateUpdatedAt?: string | null;
  retrievedAt?: string;

  // Estimated quote metadata
  calculatedAt?: string;
  referenceRateUpdatedAt?: string | null;
  referenceRateRetrievedAt?: string;
  referenceRateSource?: string;

  // Rate freshness classification
  freshnessStatus?: FreshnessStatus;
};