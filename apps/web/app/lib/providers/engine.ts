import { getWiseQuote } from "./wise";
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
import {
  getReferenceRateDetails,
  type ReferenceRate,
} from "../exchange-rates";

type ProviderAdapter = {
  name: string;
  requiresReferenceRate?: boolean;
  getQuote: (
    fromCurrency: string,
    toCurrency: string,
    amount: number,
    sharedReferenceRate?: ReferenceRate
  ) => Promise<ProviderQuote>;
};

const providerAdapters: ProviderAdapter[] = [
  { name: "Wise", getQuote: getWiseQuote },

  // OFX temporarily disabled pending production API approval.
  // { name: "OFX", getQuote: getOFXQuote },

  {
    name: "Xe Money Transfer",
    getQuote: getXEQuote,
    requiresReferenceRate: true,
  },
  {
    name: "Remitly",
    getQuote: getRemitlyQuote,
    requiresReferenceRate: true,
  },
  {
    name: "WorldRemit",
    getQuote: getWorldRemitQuote,
    requiresReferenceRate: true,
  },
  {
    name: "LemFi",
    getQuote: getLemFiQuote,
    requiresReferenceRate: true,
  },
  {
    name: "CadRemit",
    getQuote: getCadRemitQuote,
    requiresReferenceRate: true,
  },
  {
    name: "CurrencyFair",
    getQuote: getCurrencyFairQuote,
    requiresReferenceRate: true,
  },
  {
    name: "MoneyGram",
    getQuote: getMoneyGramQuote,
    requiresReferenceRate: true,
  },
  {
    name: "Western Union",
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
}> {
  // Retrieve one shared reference rate, including its metadata.
  const sharedReferenceRate = getReferenceRateDetails(
    fromCurrency,
    toCurrency
  );

  // Run provider requests concurrently and isolate failures.
  const results = await Promise.allSettled(
    providerAdapters.map(async (adapter) => {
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

      return validateProviderQuote(quote, adapter.name);
    })
  );

  const quotes: ProviderQuote[] = [];
  const unavailableProviders: string[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      quotes.push(result.value);
    } else {
      const providerName = providerAdapters[index].name;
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
  };
}