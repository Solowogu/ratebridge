import type { ProviderQuote } from "./types";
import type { ReferenceRate } from "../exchange-rates";
import { getEstimatedQuote } from "./estimated-quote";

export async function getWorldRemitQuote(
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  sharedReferenceRate?: number | ReferenceRate
): Promise<ProviderQuote> {
  return getEstimatedQuote(
    "WorldRemit",
    fromCurrency,
    toCurrency,
    amount,
    sharedReferenceRate
  );
}
