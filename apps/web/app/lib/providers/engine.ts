import {
  getWiseQuote,
  WiseUnsupportedCorridorError,
} from "./wise";
// import { getOFXQuote } from "./ofx";
import { getXEQuote } from "./xe";
import { getRemitlyQuote } from "./remitly";
import { getWorldRemitQuote } from "./worldremit";
import { getLemFiQuote } from "./lemfi";
import { getCadRemitQuote } from "./cadremit";
import { getCurrencyFairQuote } from "./currencyfair";
import { getMoneyGramQuote } from "./moneygram";
import { getWesternUnionQuote } from "./westernunion";

import type { ProviderQuote } from "./types";
import { validateProviderQuote } from "./validation";
import { isSupportedCurrency } from "./route-config";
import {
  evaluateEstimatedCorridor,
  type CorridorDecision,
} from "./corridor-filter";
import {
  getReferenceRateDetails,
  type ReferenceRate,
} from "../exchange-rates";

type ProviderAdapter = {
  name: string;
  quoteType: ProviderQuote["quoteType"];
  requiresReferenceRate?: boolean;
  getQuote: (
    fromCurrency: string,
    toCurrency: string,
    amount: number,
    sharedReferenceRate?: ReferenceRate
  ) => Promise<ProviderQuote>;
};

const providerAdapters: ProviderAdapter[] = [
  {
    name: "Wise",
    quoteType: "live",
    getQuote: getWiseQuote,
  },

  // OFX temporarily disabled pending production API approval.
  // { name: "OFX", getQuote: getOFXQuote },

  {
    name: "Xe Money Transfer",
    quoteType: "estimated",
    getQuote: getXEQuote,
    requiresReferenceRate: true,
  },
  {
    name: "Remitly",
    quoteType: "estimated",
    getQuote: getRemitlyQuote,
    requiresReferenceRate: true,
  },
  {
    name: "WorldRemit",
    quoteType: "estimated",
    getQuote: getWorldRemitQuote,
    requiresReferenceRate: true,
  },
  {
    name: "LemFi",
    quoteType: "estimated",
    getQuote: getLemFiQuote,
    requiresReferenceRate: true,
  },
  {
    name: "CadRemit",
    quoteType: "estimated",
    getQuote: getCadRemitQuote,
    requiresReferenceRate: true,
  },
  {
    name: "CurrencyFair",
    quoteType: "estimated",
    getQuote: getCurrencyFairQuote,
    requiresReferenceRate: true,
  },
  {
    name: "MoneyGram",
    quoteType: "estimated",
    getQuote: getMoneyGramQuote,
    requiresReferenceRate: true,
  },
  {
    name: "Western Union",
    quoteType: "estimated",
    getQuote: getWesternUnionQuote,
    requiresReferenceRate: true,
  },
];

export async function getProviderQuotes(
  fromCurrency: string,
  toCurrency: string,
  amount: number
): Promise<{
  quotes: ProviderQuote[];
  unavailableProviders: string[];
  excludedProviders: CorridorDecision[];
}> {
  // Validate requests before evaluating corridors or calling providers.
  if (
    typeof fromCurrency !== "string" ||
    typeof toCurrency !== "string"
  ) {
    throw new Error("Invalid comparison currency.");
  }

  fromCurrency = fromCurrency.trim().toUpperCase();
  toCurrency = toCurrency.trim().toUpperCase();

  if (
    !isSupportedCurrency(fromCurrency) ||
    !isSupportedCurrency(toCurrency)
  ) {
    throw new Error("Unsupported comparison currency.");
  }

  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    throw new Error("Invalid comparison amount.");
  }

  const checkedAt = Date.now();
  const eligibilityCheckedAt =
    new Date(checkedAt).toISOString();

  const corridorDecisions =
    new Map<string, CorridorDecision>();

  const excludedProviders: CorridorDecision[] = [];

  const activeAdapters = providerAdapters.filter(
    (adapter) => {
      // Independent live providers bypass estimated filtering.
      if (adapter.quoteType === "live") {
        return true;
      }

      const decision = evaluateEstimatedCorridor(
        adapter.name,
        fromCurrency,
        toCurrency,
        amount,
        checkedAt
      );

      corridorDecisions.set(adapter.name, decision);

      if (!decision.allowEstimate) {
        excludedProviders.push(decision);
        return false;
      }

      return true;
    }
  );

  // Retrieve a shared reference rate only when required.
  const sharedReferenceRate = activeAdapters.some(
    (adapter) => adapter.requiresReferenceRate
  )
    ? getReferenceRateDetails(fromCurrency, toCurrency)
    : undefined;

  // Run provider requests concurrently and isolate failures.
  const results = await Promise.allSettled(
    activeAdapters.map(async (adapter) => {
      const quote = adapter.requiresReferenceRate
        ? await adapter.getQuote(
            fromCurrency,
            toCurrency,
            amount,
            await sharedReferenceRate
          )
        : await adapter.getQuote(
            fromCurrency,
            toCurrency,
            amount
          );

      const validatedQuote = validateProviderQuote(
        quote,
        adapter.name,
        adapter.quoteType
      );

      if (
        validatedQuote.quoteType === "live" &&
        validatedQuote.isLive
      ) {
        return {
          ...validatedQuote,
          eligibilityStatus: "live_quote_available" as const,
          eligibilityReason:
            "A valid live provider quote was received. Individual transfer eligibility is not guaranteed.",
          eligibilityCheckedAt,
        };
      }

      const eligibility =
        corridorDecisions.get(adapter.name);

      if (!eligibility || !eligibility.allowEstimate) {
        throw new Error(
          "Estimated quote has no permitted corridor."
        );
      }

      return {
        ...validatedQuote,
        eligibilityStatus: eligibility.status,
        eligibilityReason: eligibility.reason,
        eligibilityCheckedAt,
      };
    })
  );

  const quotes: ProviderQuote[] = [];
  const unavailableProviders: string[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      quotes.push(result.value);
    } else {
      const providerName = activeAdapters[index].name;

      if (
        providerName === "Wise" &&
        result.reason instanceof WiseUnsupportedCorridorError
      ) {
        excludedProviders.push({
          provider: providerName,
          fromCurrency,
          toCurrency,
          status: "unsupported",
          eligible: false,
          allowEstimate: false,
          reason:
            "Wise does not currently support this currency corridor.",
        });

        return;
      }

      unavailableProviders.push(providerName);

      console.error("Provider adapter failed:", {
        provider: providerName,
        sourceCurrency: fromCurrency,
        targetCurrency: toCurrency,
        reason:
          result.reason instanceof Error
            ? result.reason.name
            : "UnknownError",
      });
    }
  });

  return {
    quotes,
    unavailableProviders,
    excludedProviders,
  };
}