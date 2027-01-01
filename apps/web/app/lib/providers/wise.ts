import type { ProviderQuote } from "./types";

import {
  getTimestampAge,
  getFreshnessStatus,
  LIVE_QUOTE_MAX_AGE_MS,
} from "./freshness";

export class WiseUnsupportedCorridorError extends Error {
  constructor() {
    super("Wise does not currently support this currency corridor.");
    this.name = "WiseUnsupportedCorridorError";
  }
}

function isUnsupportedWiseRoute(data: unknown): boolean {
  if (
    typeof data !== "object" ||
    data === null ||
    Array.isArray(data)
  ) {
    return false;
  }

  const body = data as Record<string, unknown>;

  if (body.code === "error.route.not.supported") {
    return true;
  }

  return (
    Array.isArray(body.errors) &&
    body.errors.some(
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        !Array.isArray(error) &&
        (error as Record<string, unknown>).code ===
          "error.route.not.supported"
    )
  );
}

type WisePaymentOption = {
  disabled?: boolean;
  payIn?: string;
  payOut?: string;
  sourceAmount?: number;
  targetAmount?: number;
  sourceCurrency?: string;
  targetCurrency?: string;
  estimatedDelivery?: string;
  formattedEstimatedDelivery?: string;
  fee?: {
    total?: number;
  };
  price?: {
    total?: {
      value?: {
        amount?: number;
      };
    };
  };
};

type WiseQuoteResponse = {
  rate?: number;
  sourceAmount?: number;
  targetAmount?: number;
  sourceCurrency?: string;
  targetCurrency?: string;
  paymentOptions?: WisePaymentOption[];
  rateTimestamp?: string;
};

export async function getWiseQuote(
  fromCurrency: string,
  toCurrency: string,
  amount: number
): Promise<ProviderQuote> {
  if (
    typeof fromCurrency !== "string" ||
    typeof toCurrency !== "string" ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    throw new Error("Invalid Wise quote request.");
  }

  const sourceCurrency =
    fromCurrency.trim().toUpperCase();

  const targetCurrency =
    toCurrency.trim().toUpperCase();

  if (
    !/^[A-Z]{3}$/.test(sourceCurrency) ||
    !/^[A-Z]{3}$/.test(targetCurrency)
  ) {
    throw new Error("Invalid Wise currency codes.");
  }

  const signal = AbortSignal.timeout(8000);

  let response: Response;

  try {
    response = await fetch(
      "https://api.wise.com/2026Q3/quotes",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sourceCurrency,
          targetCurrency,
          sourceAmount: amount,
        }),
        cache: "no-store",
        signal,
      }
    );
  } catch (error) {
    const timedOut =
      signal.aborted ||
      (error instanceof Error &&
        error.name === "TimeoutError");

    console.error("Wise API connection failed:", {
      provider: "Wise",
      reason: timedOut ? "timeout" : "network_error",
      sourceCurrency,
      targetCurrency,
    });

    throw new Error(
      timedOut
        ? "Wise quote request timed out."
        : "Unable to connect to the Wise API."
    );
  }

  if (!response.ok) {
    if (response.status === 422) {
      const errorBody: unknown = await response
        .json()
        .catch(() => null);

      if (isUnsupportedWiseRoute(errorBody)) {
        throw new WiseUnsupportedCorridorError();
      }
    }

    console.error("Wise quote request failed:", {
      provider: "Wise",
      status: response.status,
      sourceCurrency,
      targetCurrency,
    });

    throw new Error(
      `Unable to retrieve a Wise quote (HTTP ${response.status}).`
    );
  }

  let data: unknown;

  try {
    data = await response.json();
  } catch (error) {
    const timedOut =
      signal.aborted ||
      (error instanceof Error &&
        error.name === "TimeoutError");

    console.error("Wise API response failed:", {
      provider: "Wise",
      reason: timedOut
        ? "timeout"
        : error instanceof SyntaxError
          ? "invalid_json"
          : "response_read_error",
      sourceCurrency,
      targetCurrency,
    });

    throw new Error(
      timedOut
        ? "Wise quote response timed out."
        : "Unable to read the Wise quote response."
    );
  }
  if (
    typeof data !== "object" ||
    data === null ||
    Array.isArray(data)
  ) {
    throw new Error(
      "Wise returned an invalid response structure."
    );
  }

  const quote = data as WiseQuoteResponse;

  if (
    typeof quote.rate !== "number" ||
    !Number.isFinite(quote.rate) ||
    quote.rate <= 0
  ) {
    throw new Error(
      "Wise returned an invalid exchange rate."
    );
  }

  if (!Array.isArray(quote.paymentOptions)) {
    throw new Error(
      "Wise returned invalid payment options."
    );
  }

  const enabledOptions =
    quote.paymentOptions.filter(
      (option) =>
        typeof option === "object" &&
        option !== null &&
        !Array.isArray(option) &&
        (
          option.disabled === false ||
          option.disabled === undefined
        )
    );

  const preferredOption =
    enabledOptions.find(
      (option) =>
        option.payIn === "BANK_TRANSFER"
    ) ??
    enabledOptions.find(
      (option) =>
        option.payIn === "INTERAC"
    ) ??
    enabledOptions[0];

  if (!preferredOption) {
    throw new Error(
      "Wise returned no available payment options."
    );
  }

  if (
    (quote.sourceCurrency !== undefined &&
      quote.sourceCurrency !== sourceCurrency) ||
    (quote.targetCurrency !== undefined &&
      quote.targetCurrency !== targetCurrency) ||
    (preferredOption.sourceCurrency !== undefined &&
      preferredOption.sourceCurrency !== sourceCurrency) ||
    (preferredOption.targetCurrency !== undefined &&
      preferredOption.targetCurrency !== targetCurrency)
  ) {
    throw new Error(
      "Wise returned a mismatched currency pair."
    );
  }

  if (
    quote.sourceAmount !== undefined &&
    (
      typeof quote.sourceAmount !== "number" ||
      !Number.isFinite(quote.sourceAmount) ||
      quote.sourceAmount <= 0 ||
      Math.abs(quote.sourceAmount - amount) > 0.000001
    )
  ) {
    throw new Error(
      "Wise returned a mismatched source amount."
    );
  }

  const fee =
    preferredOption.fee?.total ??
    preferredOption.price?.total?.value?.amount;

  if (
    typeof fee !== "number" ||
    !Number.isFinite(fee) ||
    fee < 0
  ) {
    throw new Error("Wise returned an invalid transfer fee.");
  }

  const recipientReceives = preferredOption.targetAmount;

  if (
    typeof recipientReceives !== "number" ||
    !Number.isFinite(recipientReceives) ||
    recipientReceives <= 0
  ) {
    throw new Error(
      "Wise returned an invalid recipient amount."
    );
  }
  let deliveryTime =
    "Check Wise for delivery estimate";

  if (
    preferredOption.formattedEstimatedDelivery
  ) {
    deliveryTime =
      preferredOption.formattedEstimatedDelivery;
  } else if (
    preferredOption.estimatedDelivery
  ) {
    const deliveryDate = new Date(
      preferredOption.estimatedDelivery
    );

    if (!Number.isNaN(deliveryDate.getTime())) {
      deliveryTime = `Estimated ${deliveryDate.toLocaleDateString(
        "en-CA",
        {
          month: "short",
          day: "numeric",
        }
      )}`;
    }
  }

  const retrievedAt = new Date().toISOString();

  const retrievalTime = Date.parse(retrievedAt);

  const providerRateUpdatedAt =
    typeof quote.rateTimestamp === "string" &&
      getTimestampAge(
        quote.rateTimestamp,
        retrievalTime
      ) !== null
      ? quote.rateTimestamp
      : null;

  const freshnessStatus = getFreshnessStatus(
    providerRateUpdatedAt,
    LIVE_QUOTE_MAX_AGE_MS,
    retrievalTime
  );

  return {
    provider: "Wise",
    rate: quote.rate,
    fee,
    recipientReceives,
    deliveryTime,
    paymentMethod:
      preferredOption.payIn === "BANK_TRANSFER"
        ? "Bank Transfer"
        : preferredOption.payIn === "INTERAC"
          ? "Interac"
          : preferredOption.payIn ?? "Unknown",
    isLive: true,
    quoteType: "live",
    updatedAt:
      providerRateUpdatedAt ?? retrievedAt,
    source: "Wise display quote",
    providerRateUpdatedAt,
    retrievedAt,
    freshnessStatus,
  };
}