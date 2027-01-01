import {
  getProviderRoute,
  isSupportedCurrency,
  type ProviderRoute
} from "./route-config";

import {
  getRouteEvidence,
  hasConfirmedExternalTransfer,
  type RouteEvidence
} from "./route-evidence";

export type EligibilityStatus =
  | "eligible"
  | "provisional"
  | "unverified"
  | "unsupported"
  | "invalid_request";

export type EligibilityResult = {
  provider: string;
  fromCurrency: string;
  toCurrency: string;
  status: EligibilityStatus;
  eligible: boolean;
  reason: string;
};

export function evaluateRouteEligibility(
  provider: string,
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  route: ProviderRoute | undefined,
  evidence: RouteEvidence | undefined,
  now: number = Date.now()
): EligibilityResult {
  const from =
    typeof fromCurrency === "string"
      ? fromCurrency.trim().toUpperCase()
      : "";

  const to =
    typeof toCurrency === "string"
      ? toCurrency.trim().toUpperCase()
      : "";

  function result(
    status: EligibilityStatus,
    reason: string
  ): EligibilityResult {
    return {
      provider:
        typeof provider === "string" ? provider : "",
      fromCurrency: from,
      toCurrency: to,
      status,
      eligible: status === "eligible",
      reason
    };
  }

  if (
    typeof provider !== "string" ||
    !provider.trim() ||
    !isSupportedCurrency(from) ||
    !isSupportedCurrency(to) ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !Number.isFinite(now)
  ) {
    return result(
      "invalid_request",
      "Invalid provider, currency, amount or evaluation time."
    );
  }

  if (!route) {
    return result(
      "unverified",
      "No registered transfer corridor."
    );
  }

  if (
    route.provider !== provider ||
    route.fromCurrency !== from ||
    route.toCurrency !== to
  ) {
    return result(
      "unverified",
      "Registered corridor does not match the request."
    );
  }

  if (route.status === "unsupported") {
    return result(
      "unsupported",
      "Transfer corridor is classified as unsupported."
    );
  }

  if (route.status !== "supported") {
    return result(
      "unverified",
      "Transfer corridor availability is unverified."
    );
  }

  if (
    !evidence ||
    evidence.provider !== provider ||
    evidence.fromCurrency !== from ||
    evidence.toCurrency !== to
  ) {
    return result(
      "provisional",
      "Matching commercial evidence is unavailable."
    );
  }

  if (!hasConfirmedExternalTransfer(evidence, now)) {
    return result(
      "provisional",
      "External transfer availability requires verification."
    );
  }

  return result(
    "eligible",
    "External transfer corridor is confirmed."
  );
}

export function evaluateProviderEligibility(
  provider: string,
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  now: number = Date.now()
): EligibilityResult {
  const route =
    typeof provider === "string" &&
    typeof fromCurrency === "string" &&
    typeof toCurrency === "string"
      ? getProviderRoute(
          provider,
          fromCurrency,
          toCurrency
        )
      : undefined;

  return evaluateRouteEligibility(
    provider,
    fromCurrency,
    toCurrency,
    amount,
    route,
    route ? getRouteEvidence(route) : undefined,
    now
  );
}
