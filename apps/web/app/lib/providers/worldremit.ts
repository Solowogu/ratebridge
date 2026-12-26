import type { ProviderQuote } from "./types";
import { getReferenceRate } from "../exchange-rates";

export async function getWorldRemitQuote(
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
    throw new Error("Invalid WorldRemit quote request.");
  }

  const referenceRate =
    sharedReferenceRate ??
    (await getReferenceRate(
      fromCurrency.toUpperCase(),
      toCurrency.toUpperCase()
    ));

  if (!Number.isFinite(referenceRate) || referenceRate <= 0) {
    throw new Error("Invalid WorldRemit reference exchange rate.");
  }

  // Estimated WorldRemit pricing.
  // Replace with official/live provider data when available.
  const estimatedRate = referenceRate * 0.988;
  const fee = 3.49;

  return {
  provider: "WorldRemit",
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