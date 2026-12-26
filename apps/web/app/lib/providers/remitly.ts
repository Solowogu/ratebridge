import type { ProviderQuote } from "./types";
import { getReferenceRate } from "../exchange-rates";

export async function getRemitlyQuote(
  fromCurrency: string,
  toCurrency: string,
  amount: number,
  sharedReferenceRate?: number
): Promise<ProviderQuote> {
  if (
    !fromCurrency ||
    !toCurrency ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    throw new Error("Invalid Remitly quote request.");
  }

  const referenceRate =
    sharedReferenceRate ??
    (await getReferenceRate(
      fromCurrency.toUpperCase(),
      toCurrency.toUpperCase()
    ));

  if (!Number.isFinite(referenceRate) || referenceRate <= 0) {
    throw new Error("Invalid Remitly reference exchange rate.");
  }

  const estimatedRate = referenceRate * 0.99;
  const fee = 3.99;

  return {
  provider: "Remitly",
  rate: estimatedRate,
  fee,
  recipientReceives:
    Math.max(amount - fee, 0) * estimatedRate,
  deliveryTime: "Minutes to 2 days",
  isLive: false,
  quoteType: "estimated",
  updatedAt: new Date().toISOString(),
  source: "PagoSync estimate",
};
}