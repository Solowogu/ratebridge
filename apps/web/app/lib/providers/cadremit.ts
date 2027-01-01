import type { ProviderQuote } from "./types";
import type { ReferenceRate } from "../exchange-rates";
import { getEstimatedQuote } from "./estimated-quote";

export async function getCadRemitQuote(
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  sharedReferenceRate?: number | ReferenceRate
): Promise<ProviderQuote> {
  return getEstimatedQuote(
    "CadRemit",
    fromCurrency,
    toCurrency,
    amount,
    sharedReferenceRate
  );
}
