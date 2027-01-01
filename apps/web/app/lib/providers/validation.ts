import type { ProviderQuote } from "./types";

export function validateProviderQuote(
  quote: ProviderQuote,
  expectedProvider: string,
  expectedQuoteType: ProviderQuote["quoteType"]
): ProviderQuote {
  if (!quote || typeof quote !== "object") {
    throw new Error("Invalid provider quote.");
  }

  if (quote.provider !== expectedProvider) {
    throw new Error("Provider identity mismatch.");
  }

  if (
    typeof quote.rate !== "number" ||
    !Number.isFinite(quote.rate) ||
    quote.rate <= 0
  ) {
    throw new Error("Invalid provider exchange rate.");
  }

  if (
    typeof quote.fee !== "number" ||
    !Number.isFinite(quote.fee) ||
    quote.fee < 0
  ) {
    throw new Error("Invalid provider transfer fee.");
  }

  if (
    typeof quote.recipientReceives !== "number" ||
    !Number.isFinite(quote.recipientReceives) ||
    quote.recipientReceives <= 0
  ) {
    throw new Error("Invalid recipient amount.");
  }

  if (
    quote.quoteType !== "live" &&
    quote.quoteType !== "estimated"
  ) {
    throw new Error("Invalid provider quote classification.");
  }

  if (quote.isLive !== (quote.quoteType === "live")) {
    throw new Error("Inconsistent provider quote classification.");
  }

  if (
    expectedQuoteType !== "live" &&
    expectedQuoteType !== "estimated"
  ) {
    throw new Error("Invalid expected quote classification.");
  }

  if (quote.quoteType !== expectedQuoteType) {
    throw new Error("Unauthorized provider quote classification.");
  }

  if (
    typeof quote.updatedAt !== "string" ||
    quote.updatedAt.trim() === ""
  ) {
    throw new Error("Missing provider quote timestamp.");
  }

  const timestamp = Date.parse(quote.updatedAt);

  if (!Number.isFinite(timestamp)) {
    throw new Error("Invalid provider quote timestamp.");
  }

  if (timestamp > Date.now()) {
    throw new Error("Provider quote timestamp is in the future.");
  }

  if (
    typeof quote.deliveryTime !== "string" ||
    quote.deliveryTime.trim() === ""
  ) {
    throw new Error("Invalid provider delivery information.");
  }

  if (
    typeof quote.source !== "string" ||
    quote.source.trim() === ""
  ) {
    throw new Error("Invalid provider quote source.");
  }

  return quote;
}