import type { ProviderQuote } from "./types";

import {
  verifyReferenceRateToken,
} from "./reference-rate-token";

import {
  createRecommendationToken,
} from "./recommendation-token";

import {
  getQuoteRecommendations,
} from "./recommendations";

import {
  isSupportedCurrency,
} from "./route-config";

type AuthorizedRecommendationInput = {
  userId: string | null;
  amount: number;
  fromCurrency: string;
  toCurrency: string;
  referenceRateToken: unknown;
  quotes: readonly ProviderQuote[];
};

export type AuthorizedRecommendationStatus =
  | "authorized"
  | "authentication_required"
  | "reference_rate_required"
  | "invalid_reference_rate"
  | "no_eligible_live_quote"
  | "invalid_request"
  | "authorization_unavailable";

export type AuthorizedRecommendationResult = {
  recommendationToken: string | null;
  recommendationStatus: AuthorizedRecommendationStatus;
};

function unavailable(
  status: Exclude<
    AuthorizedRecommendationStatus,
    "authorized"
  >
): AuthorizedRecommendationResult {
  return {
    recommendationToken: null,
    recommendationStatus: status,
  };
}

export function authorizeRecommendation(
  input: AuthorizedRecommendationInput,
  now: number = Date.now()
): AuthorizedRecommendationResult {
  if (
    !Number.isSafeInteger(now) ||
    now < 0 ||
    typeof input.amount !== "number" ||
    !Number.isFinite(input.amount) ||
    input.amount <= 0 ||
    !isSupportedCurrency(input.fromCurrency) ||
    !isSupportedCurrency(input.toCurrency) ||
    !Array.isArray(input.quotes)
  ) {
    return unavailable("invalid_request");
  }

  if (
    typeof input.userId !== "string" ||
    input.userId.trim().length === 0
  ) {
    return unavailable(
      "authentication_required"
    );
  }

  if (
    input.referenceRateToken === undefined ||
    input.referenceRateToken === null ||
    input.referenceRateToken === ""
  ) {
    return unavailable(
      "reference_rate_required"
    );
  }

  try {
    const snapshot = verifyReferenceRateToken(
      input.referenceRateToken,
      input.fromCurrency,
      input.toCurrency,
      now
    );

    if (!snapshot) {
      return unavailable(
        "invalid_reference_rate"
      );
    }

    const { bestProvider } =
      getQuoteRecommendations(
        input.quotes,
        now
      );

    if (!bestProvider) {
      return unavailable(
        "no_eligible_live_quote"
      );
    }

    const recommendationToken =
      createRecommendationToken(
        {
          userId: input.userId,
          amount: input.amount,
          fromCurrency: input.fromCurrency,
          toCurrency: input.toCurrency,
          referenceRate: snapshot.rate,
          quote: bestProvider,
        },
        now
      );

    return {
      recommendationToken,
      recommendationStatus: "authorized",
    };
  } catch {
    console.error(
      "Recommendation authorization failed."
    );

    return unavailable(
      "authorization_unavailable"
    );
  }
}
