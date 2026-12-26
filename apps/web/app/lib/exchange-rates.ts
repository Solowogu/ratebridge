type ExchangeRateResponse = {
  result: "success" | "error";
  base_code?: string;
  target_code?: string;
  conversion_rate?: number;
  "error-type"?: string;
};

export async function getReferenceRate(
  fromCurrency: string,
  toCurrency: string
): Promise<number> {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
    throw new Error("Invalid reference exchange-rate currency codes.");
  }

  if (from === to) {
    return 1;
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

  return data.conversion_rate;
}