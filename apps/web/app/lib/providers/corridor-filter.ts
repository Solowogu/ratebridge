import {
  evaluateProviderEligibility,
  type EligibilityResult,
} from "./eligibility";

export type CorridorDecision = EligibilityResult & {
  allowEstimate: boolean;
};

export function canGenerateEstimatedQuote(
  status: EligibilityResult["status"]
): boolean {
  return (
    status === "eligible" ||
    status === "provisional"
  );
}

export function evaluateEstimatedCorridor(
  provider: string,
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  now: number = Date.now()
): CorridorDecision {
  const eligibility = evaluateProviderEligibility(
    provider,
    fromCurrency,
    toCurrency,
    amount,
    now
  );

  return {
    ...eligibility,
    allowEstimate: canGenerateEstimatedQuote(
      eligibility.status
    ),
  };
}
