import type { SupportedCurrency } from "./route-config";

export type PricingEvidenceStatus =
  | "estimated"
  | "documented"
  | "unknown"
  | "conflicting";

export type PricingComponentEvidence = {
  status: PricingEvidenceStatus;
  sourceUrl: string | null;
  verifiedAt: string | null;
  notes: string;
};

export type FeeCurrency =
  | SupportedCurrency
  | "source"
  | "target";

export type FeeRule =
  | {
      type: "fixed";
      amount: number;
      currency: FeeCurrency;
    }
  | {
      type: "percentage";
      rate: number;
      minimum?: number;
      maximum?: number;
      currency: FeeCurrency;
    }
  | {
      type: "unknown";
    };

export type PricingRule = {
  provider: string;
  fromCurrency?: SupportedCurrency;
  toCurrency?: SupportedCurrency;
  rateMultiplier: number | null;
  fee: FeeRule;
  deliveryTime: string;
  evidenceStatus: PricingEvidenceStatus;
  feeEvidence?: PricingComponentEvidence;
  exchangeRateEvidence?: PricingComponentEvidence;
  pricingType: "standard" | "promotional";
  sourceUrl: string | null;
  verifiedAt: string | null;
  notes: string;
};

function legacyEstimate(
  provider: string,
  rateMultiplier: number,
  fee: number,
  deliveryTime: string
): PricingRule {
  return {
    provider,
    rateMultiplier,
    fee: {
      type: "fixed",
      amount: fee,
      currency: "source",
    },
    deliveryTime,
    evidenceStatus: "estimated",
    feeEvidence: {
      status: "estimated",
      sourceUrl: null,
      verifiedAt: null,
      notes:
        "Legacy PagoSync fee assumption. Not verified provider pricing.",
    },
    exchangeRateEvidence: {
      status: "estimated",
      sourceUrl: null,
      verifiedAt: null,
      notes:
        "Legacy PagoSync FX multiplier assumption. Not a verified provider exchange-rate margin.",
    },
    pricingType: "standard",
    sourceUrl: null,
    verifiedAt: null,
    notes:
      "Legacy PagoSync pricing assumption. Not verified provider pricing.",
  };
}

export const providerPricingDefaults:
  readonly PricingRule[] = [
    legacyEstimate(
      "Remitly", 0.99, 3.99,
      "Minutes to 2 days"
    ),
    legacyEstimate(
      "Western Union", 0.98, 0,
      "Minutes to 3 days"
    ),
    legacyEstimate(
      "WorldRemit", 0.988, 3.49,
      "Minutes to 2 days"
    ),
    legacyEstimate(
      "Xe Money Transfer", 0.991, 2.99,
      "1 to 3 business days"
    ),
    legacyEstimate(
      "MoneyGram", 0.982, 4.99,
      "Minutes to 2 days"
    ),
    legacyEstimate(
      "CurrencyFair", 0.989, 4,
      "1 to 3 business days"
    ),
    legacyEstimate(
      "LemFi", 0.996, 0,
      "Usually within minutes"
    ),
    legacyEstimate(
      "CadRemit", 0.994, 0,
      "Instant to 2 days"
    ),
  ];

export const routePricingRules:
  readonly PricingRule[] = [
    {
      provider: "CadRemit",
      fromCurrency: "CAD",
      toCurrency: "CAD",
      rateMultiplier: 1,
      fee: {
        type: "fixed",
        amount: 3,
        currency: "CAD",
      },
      deliveryTime:
        "Instant via Interac; 24-48 business hours via EFT",
      evidenceStatus: "estimated",
      feeEvidence: {
        status: "documented",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: "2026-12-31",
        notes:
          "Published CAD-to-CAD flat transfer fee of 3 CAD, corroborated by the CAD Transactions article supplied for review.",
      },
      exchangeRateEvidence: {
        status: "estimated",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Same-currency mathematical identity of 1. No foreign exchange conversion is required. Not a live provider rate.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "Documented CAD domestic transfer fee. Account limits apply. PagoSync assumes the fee is deducted from the transfer budget. Fee application remains unverified. Not a live provider quote.",
    },
    {
      provider: "CadRemit",
      fromCurrency: "CAD",
      toCurrency: "NGN",
      rateMultiplier: 0.994,
      fee: {
        type: "fixed",
        amount: 0,
        currency: "NGN",
      },
      deliveryTime:
        "Instant, according to CadRemit",
      evidenceStatus: "estimated",
      feeEvidence: {
        status: "documented",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: "2026-12-31",
        notes:
          "Published zero transfer fee for CAD-to-NGN transfers. Fees are determined by the outgoing currency. Account limits apply.",
      },
      exchangeRateEvidence: {
        status: "estimated",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Legacy PagoSync FX multiplier assumption of 0.994. Not a verified provider exchange-rate margin.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "Documented zero transfer fee with estimated exchange rate. Instant naira delivery is provider-reported and not guaranteed. Account limits and funding restrictions apply. Not a live provider quote.",
    },
    {
      provider: "CadRemit",
      fromCurrency: "CAD",
      toCurrency: "USD",
      rateMultiplier: 0.994,
      fee: {
        type: "unknown",
      },
      deliveryTime:
        "Depends on the transfer method",
      evidenceStatus: "unknown",
      feeEvidence: {
        status: "unknown",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: null,
        notes:
          "Published standard zero transfer fee with a 20 USD domestic wire transfer exception. Applicable fee depends on the transfer method and cannot yet be determined by PagoSync.",
      },
      exchangeRateEvidence: {
        status: "estimated",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Legacy PagoSync FX multiplier assumption of 0.994. Not a verified provider exchange-rate margin.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "Conditional transfer fees remain unresolved. Numerical pricing must be withheld until the applicable transfer method and fee can be established. Not a live provider quote.",
    },
    {
      provider: "CadRemit",
      fromCurrency: "USD",
      toCurrency: "USD",
      rateMultiplier: 1,
      fee: {
        type: "unknown",
      },
      deliveryTime:
        "Depends on the transfer method",
      evidenceStatus: "unknown",
      feeEvidence: {
        status: "unknown",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: null,
        notes:
          "Published standard USD-to-USD transfer fee of 0.9% with a minimum of 3 USD. Applicable payment-method fees and fee application remain unverified.",
      },
      exchangeRateEvidence: {
        status: "estimated",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Same-currency mathematical identity of 1. No foreign exchange conversion is required. Not a live provider rate.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "USD-wallet transfers are restricted to US-domiciled USD accounts according to the supplied USD Transactions article. Numerical pricing is withheld pending confirmation of applicable transfer fees. Not a live provider quote.",
    },
    {
      provider: "CadRemit",
      fromCurrency: "EUR",
      toCurrency: "EUR",
      rateMultiplier: 1,
      fee: {
        type: "percentage",
        rate: 0.009,
        minimum: 3,
        currency: "EUR",
      },
      deliveryTime:
        "Instant, subject to recipient bank processing",
      evidenceStatus: "estimated",
      feeEvidence: {
        status: "documented",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: "2026-12-31",
        notes:
          "Published standard EUR-to-EUR transfer fee of 0.9% with a minimum of 3 EUR. No maximum is specified for this pair.",
      },
      exchangeRateEvidence: {
        status: "estimated",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Same-currency mathematical identity of 1. No foreign exchange conversion is required. Not a live provider rate.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "Documented standard EUR transfer fee. PagoSync assumes the fee is deducted from the transfer budget. Fee application, account limits and applicable transfer conditions remain unverified. Not a live provider quote.",
    },
    {
      provider: "CadRemit",
      fromCurrency: "EUR",
      toCurrency: "USD",
      rateMultiplier: null,
      fee: {
        type: "fixed",
        amount: 0,
        currency: "USD",
      },
      deliveryTime:
        "Depends on the transfer method and recipient bank",
      evidenceStatus: "unknown",
      feeEvidence: {
        status: "documented",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: "2026-12-31",
        notes:
          "Published standard zero transfer fee for EUR-to-USD transfers. Additional payment conditions and customer limits require confirmation.",
      },
      exchangeRateEvidence: {
        status: "unknown",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Actual provider exchange rate and relationship to the PagoSync reference rate have not been established.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "External USD payouts to US-domiciled bank accounts are documented. Numerical pricing is withheld pending reliable exchange-rate evidence. Not a live provider quote.",
    },
    {
      provider: "CadRemit",
      fromCurrency: "EUR",
      toCurrency: "NGN",
      rateMultiplier: null,
      fee: {
        type: "unknown",
      },
      deliveryTime:
        "Depends on the recipient bank",
      evidenceStatus: "unknown",
      feeEvidence: {
        status: "unknown",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: null,
        notes:
          "The general cross-border fee statement suggests free transfers, but EUR-to-NGN is not individually itemized. Applicable corridor-specific fees require confirmation.",
      },
      exchangeRateEvidence: {
        status: "unknown",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Actual provider exchange rate and relationship to the PagoSync reference rate have not been established.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "External NGN payouts to Nigerian bank accounts are documented. Numerical pricing is withheld pending confirmation of applicable fees and exchange rates. Not a live provider quote.",
    },
    {
      provider: "CadRemit",
      fromCurrency: "NGN",
      toCurrency: "NGN",
      rateMultiplier: 1,
      fee: {
        type: "percentage",
        rate: 0.0005,
        minimum: 200,
        maximum: 2000,
        currency: "NGN",
      },
      deliveryTime:
        "Instant, according to CadRemit",
      evidenceStatus: "conflicting",
      feeEvidence: {
        status: "conflicting",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: null,
        notes:
          "Fees and Limits publishes a 0.05% fee with a minimum of 200 NGN and a maximum of 2000 NGN. The supplied Naira Transactions article describes a 200 NGN fee capped at 2000 NGN without specifying the percentage. The published formula is recorded but numerical pricing is withheld pending reconciliation.",
      },
      exchangeRateEvidence: {
        status: "estimated",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Same-currency mathematical identity of 1. No foreign exchange conversion is required. Not a live provider rate.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "External NGN payouts to Nigerian commercial bank accounts are documented. Conflicting fee descriptions, fee application and customer-specific limits require confirmation. Numerical pricing is withheld. Not a live provider quote.",
    },
    {
      provider: "CadRemit",
      fromCurrency: "NGN",
      toCurrency: "USD",
      rateMultiplier: null,
      fee: {
        type: "unknown",
      },
      deliveryTime:
        "Depends on the transfer method and recipient bank",
      evidenceStatus: "unknown",
      feeEvidence: {
        status: "unknown",
        sourceUrl:
          "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
        verifiedAt: null,
        notes:
          "The general cross-border fee statement suggests free transfers, but NGN-to-USD is not individually itemized. Conflicting internal wallet transfer statements do not establish applicable external USD payout fees.",
      },
      exchangeRateEvidence: {
        status: "unknown",
        sourceUrl: null,
        verifiedAt: null,
        notes:
          "Actual provider exchange rate and relationship to the PagoSync reference rate have not been established.",
      },
      pricingType: "standard",
      sourceUrl:
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits",
      verifiedAt: null,
      notes:
        "NGN-wallet currency conversion with direct USD payouts to US bank accounts is documented in the supplied Naira Transactions article. Numerical pricing is withheld pending confirmation of applicable fees and exchange rates. Not a live provider quote.",
    },
  ];

export function getProviderPricingDefault(
  provider: string
): PricingRule | undefined {
  return providerPricingDefaults.find(
    rule => rule.provider === provider
  );
}

export function getRoutePricingRule(
  provider: string,
  fromCurrency: string,
  toCurrency: string
): PricingRule | undefined {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();

  return routePricingRules.find(
    rule =>
      rule.provider === provider &&
      rule.fromCurrency === from &&
      rule.toCurrency === to &&
      rule.pricingType === "standard"
  );
}
