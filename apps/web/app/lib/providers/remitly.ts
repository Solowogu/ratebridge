import type { ProviderQuote } from "./types";
import type { ReferenceRate } from "../exchange-rates";
import { getEstimatedQuote } from "./estimated-quote";

export async function getRemitlyQuote(
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  sharedReferenceRate?: number | ReferenceRate
): Promise<ProviderQuote> {
  return getEstimatedQuote(
    "Remitly",
    fromCurrency,
    toCurrency,
    amount,
    sharedReferenceRate
  );
}
