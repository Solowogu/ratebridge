type ExchangeRateResponse = {
  result: "success" | "error";
  base_code?: string;
  target_code?: string;
  conversion_rate?: number;
  time_last_update_unix?: number;
  time_last_update_utc?: string;
  time_next_update_unix?: number;
  time_next_update_utc?: string;
  "error-type"?: string;
};

export type ReferenceRate = {
  rate: number;
  source: string;
  updatedAt: string | null;
  retrievedAt: string;
  nextUpdateAt: string | null;
};

function normalizeReferenceTimestamp(
  unixTimestamp: unknown,
  utcTimestamp: unknown
): string | null {
  if (
    typeof unixTimestamp === "number" &&
    Number.isSafeInteger(unixTimestamp) &&
    unixTimestamp > 0
  ) {
    const date = new Date(unixTimestamp * 1000);

    if (Number.isFinite(date.getTime())) {
      return date.toISOString();
    }
  }

  if (
    typeof utcTimestamp === "string" &&
    utcTimestamp.trim() !== ""
  ) {
    const parsedTimestamp = Date.parse(utcTimestamp);

    if (Number.isFinite(parsedTimestamp)) {
      return new Date(parsedTimestamp).toISOString();
    }
  }

  return null;
}
export async function getReferenceRate(
  fromCurrency: string,
  toCurrency: string
): Promise<number> {
  const reference = await getReferenceRateDetails(
    fromCurrency,
    toCurrency
  );

  return reference.rate;
}

export async function getReferenceRateDetails(
  fromCurrency: string,
  toCurrency: string
): Promise<ReferenceRate> {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
    throw new Error("Invalid reference exchange-rate currency codes.");
  }

  if (from === to) {
    return {
      rate: 1,
      source: "PagoSync same-currency conversion",
      updatedAt: null,
      retrievedAt: new Date().toISOString(),
      nextUpdateAt: null,
    };
  }

  const apiKey = process.env.EXCHANGE_RATE_API_KEY;

  if (!apiKey) {
    throw new Error("The exchange-rate API key is not configured.");
  }

  const apiUrl =
    `https://v6.exchangerate-api.com/v6/${apiKey}` +
    `/pair/${from}/${to}`;

  const response = await fetch(apiUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });

  const data = (await response.json()) as ExchangeRateResponse;

  if (!response.ok || data.result !== "success") {
    console.error(
      "Reference exchange-rate request failed:",
      data["error-type"] ?? response.status
    );

    throw new Error("Unable to retrieve reference exchange rate.");
  }

  if (data.base_code !== from || data.target_code !== to) {
    throw new Error("Reference exchange-rate currency pair mismatch.");
  }

  if (
    typeof data.conversion_rate !== "number" ||
    !Number.isFinite(data.conversion_rate) ||
    data.conversion_rate <= 0
  ) {
    throw new Error("Invalid reference exchange rate.");
  }

  const retrievedAt = new Date().toISOString();

  const retrievalTime = Date.parse(retrievedAt);

  const sourceUpdatedAt = normalizeReferenceTimestamp(
    data.time_last_update_unix,
    data.time_last_update_utc
  );

  const updatedAt =
    sourceUpdatedAt !== null &&
      Date.parse(sourceUpdatedAt) <= retrievalTime
      ? sourceUpdatedAt
      : null;

  const nextUpdateAt = normalizeReferenceTimestamp(
    data.time_next_update_unix,
    data.time_next_update_utc
  );

  return {
    rate: data.conversion_rate,
    source: "ExchangeRate-API",
    updatedAt,
    retrievedAt,
    nextUpdateAt,
  };
}