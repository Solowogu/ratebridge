"use client";
import FavoriteCurrencyPairs from "./FavoriteCurrencyPairs";
import RateAlertForm from "./RateAlertForm";
import RateHistoryChart from "./RateHistoryChart";
import { FormEvent, useState } from "react";
import ResultsTable from "./ResultsTable";
import { providers } from "../data/providers";
import type { ProviderQuote } from "../lib/providers";
import type { CorridorDecision } from "../lib/providers/corridor-filter";

type RateComponent = {
  from: string;
  to: string;
  date: string;
  source: string;
  historicalFallback?: boolean;
};

type RateResponse = {
  referenceRateToken?: string | null;
  rate?: number;
  base?: string;
  target?: string;
  date?: string;
  source?: string;
  components?: RateComponent[];
  historicalFallback?: boolean;
  error?: string;
};

type SaveComparisonResponse = {
  success: boolean;
  error?: string;
};
function getRateAgeDays(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }

  const rateDay = Date.parse(`${date}T00:00:00Z`);

  if (
    !Number.isFinite(rateDay) ||
    new Date(rateDay).toISOString().slice(0, 10) !== date
  ) {
    return null;
  }

  const today = new Date();

  const todayUtc = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate()
  );

  return Math.floor((todayUtc - rateDay) / 86400000);
}
export default function ExchangeForm() {
  const [amount, setAmount] = useState("1000");
  const [fromCurrency, setFromCurrency] = useState("CAD");
  const [toCurrency, setToCurrency] = useState("USD");

  const [liveRate, setLiveRate] = useState<number | null>(null);
  const [providerQuotes, setProviderQuotes] =
    useState<ProviderQuote[]>([]);
  const [unavailableProviders, setUnavailableProviders] =
    useState<string[]>([]);
  const [excludedProviders, setExcludedProviders] =
    useState<CorridorDecision[]>([]);
  const [submittedAmount, setSubmittedAmount] = useState<number | null>(null);
  const [submittedFrom, setSubmittedFrom] = useState("");
  const [submittedTo, setSubmittedTo] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [rateDate, setRateDate] = useState("");
  const [rateSource, setRateSource] = useState("");
  const [rateComponents, setRateComponents] = useState<RateComponent[]>([]);
  const [historicalFallback, setHistoricalFallback] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  function swapCurrencies() {
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
    setLiveRate(null);
    setError("");
    setSaveMessage("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProviderQuotes([]);
    setUnavailableProviders([]);
    setExcludedProviders([]);
    setHistoricalFallback(false);
    setRateDate("");
    setRateSource("");
    setRateComponents([]);

    const numericAmount = Number(amount);

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Please enter an amount greater than zero.");
      setLiveRate(null);
      setSaveMessage("");
      return;
    }

    setIsLoading(true);
    setError("");
    setSaveMessage("");
    setLiveRate(null);

    let liveProviderQuotes: ProviderQuote[] = [];
    let recommendationToken: string | null = null;
    let recommendationStatus: string | null = null;
    try {
      const response = await fetch(
        `/api/rates?from=${encodeURIComponent(
          fromCurrency
        )}&to=${encodeURIComponent(toCurrency)}`
      );

      const data: RateResponse = await response.json();

      if (!response.ok || typeof data.rate !== "number") {
        throw new Error(data.error || "Unable to retrieve the exchange rate.");
      }

      try {
        const providerResponse = await fetch(
          "/api/provider-quotes",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              fromCurrency,
              toCurrency,
              amount: numericAmount,
              referenceRateToken:
                data.referenceRateToken ?? null,
            }),
          }
        );

        const providerData = await providerResponse.json();

        if (
          providerResponse.ok &&
          providerData.success &&
          Array.isArray(providerData.quotes)
        ) {
          liveProviderQuotes = providerData.quotes;

          recommendationToken =
            typeof providerData.recommendationToken === "string"
              ? providerData.recommendationToken
              : null;

          recommendationStatus =
            typeof providerData.recommendationStatus === "string"
              ? providerData.recommendationStatus
              : null;

          setProviderQuotes(liveProviderQuotes);
          setUnavailableProviders(
            Array.isArray(providerData.unavailableProviders)
              ? providerData.unavailableProviders
              : []
          );
          setExcludedProviders(
            Array.isArray(providerData.excludedProviders)
              ? providerData.excludedProviders
              : []
          );
        } else {
          liveProviderQuotes = [];
          setProviderQuotes([]);
          setUnavailableProviders([]);
          setExcludedProviders([]);
        }

      } catch {
        liveProviderQuotes = [];
        setProviderQuotes([]);
        setUnavailableProviders([]);
        setExcludedProviders([]);
      }
      setSubmittedAmount(numericAmount);
      setSubmittedFrom(fromCurrency);
      setSubmittedTo(toCurrency);
      setRateDate(data.date ?? "");
      setRateSource(data.source ?? "");
      setRateComponents(data.components ?? []);
      setHistoricalFallback(data.historicalFallback === true);
      setLiveRate(data.rate);
      if (typeof window !== "undefined") {
        const analyticsWindow = window as typeof window & {
          gtag?: (...args: unknown[]) => void;
        };

        analyticsWindow.gtag?.("event", "comparison_completed", {
          from_currency: fromCurrency,
          to_currency: toCurrency,
          comparison_amount: numericAmount,
        });
      }

      // Save only a server-authorized recommendation.
      if (
        recommendationStatus === "authorized" &&
        recommendationToken
      ) {
        try {
          const saveResponse = await fetch("/api/comparisons", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              recommendationToken,
            }),
          });

          const saveData: SaveComparisonResponse =
            await saveResponse.json();

          if (saveResponse.ok && saveData.success) {
            setSaveMessage(
              "Comparison saved successfully."
            );
          } else if (saveResponse.status === 401) {
            setSaveMessage(
              "Your comparison is ready. Log in or create an account to save it to your history."
            );
          } else if (saveResponse.status === 409) {
            setSaveMessage(
              "This recommendation has already been saved."
            );
          } else {
            setSaveMessage(
              "Results displayed, but the comparison was not saved."
            );
          }
        } catch {
          setSaveMessage(
            "Results displayed, but the comparison was not saved."
          );
        }
      } else if (
        recommendationStatus === "authentication_required"
      ) {
        setSaveMessage(
          "Your comparison is ready. Log in or create an account to save it to your history."
        );
      } else if (
        recommendationStatus === "no_eligible_live_quote"
      ) {
        setSaveMessage(
          "Comparison completed. No eligible fresh live quote is available, so no recommended provider was saved to your history."
        );
      } else {
        setSaveMessage(
          "Results displayed, but no server-authorized recommendation was available to save."
        );
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Something went wrong while retrieving the rate."
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-12">
      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="mb-6">
          <h2 className="text-2xl font-bold text-gray-900">
            Compare currencies
          </h2>

          <p className="mt-2 text-gray-600">
            Enter an amount and choose the currencies you want to compare.
          </p>
        </div>
        <FavoriteCurrencyPairs
          currentFrom={fromCurrency}
          currentTo={toCurrency}
          onSelectPair={(selectedFrom, selectedTo) => {
            setFromCurrency(selectedFrom);
            setToCurrency(selectedTo);
            setLiveRate(null);
            setError("");
            setSaveMessage("");
          }}
        />
        <form
          onSubmit={handleSubmit}
          className="mt-8 grid gap-5 md:grid-cols-[1fr_1fr_auto_1fr]"
        >
          <div>
            <label
              htmlFor="amount"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              Amount
            </label>

            <input
              id="amount"
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-blue-500"
              required
            />
          </div>

          <div>
            <label
              htmlFor="fromCurrency"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              From
            </label>

            <select
              id="fromCurrency"
              value={fromCurrency}
              onChange={(event) => setFromCurrency(event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-blue-500"
            >
              <option value="CAD">CAD — Canadian Dollar</option>
              <option value="USD">USD — US Dollar</option>
              <option value="EUR">EUR — Euro</option>
              <option value="GBP">GBP — British Pound</option>
              <option value="NGN">NGN — Nigerian Naira</option>
            </select>
          </div>
          <div className="flex items-end justify-center">
            <button
              type="button"
              onClick={swapCurrencies}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-gray-300 bg-white text-xl font-bold text-blue-600 hover:bg-blue-50"
            >
              ⇄
            </button>
          </div>
          <div>
            <label
              htmlFor="toCurrency"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              To
            </label>

            <select
              id="toCurrency"
              value={toCurrency}
              onChange={(event) => setToCurrency(event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-blue-500"
            >
              <option value="USD">USD — US Dollar</option>
              <option value="CAD">CAD — Canadian Dollar</option>
              <option value="EUR">EUR — Euro</option>
              <option value="GBP">GBP — British Pound</option>
              <option value="NGN">NGN — Nigerian Naira</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300 md:col-span-4"
          >
            {isLoading ? "Checking rate..." : "Compare Rates"}
          </button>
        </form>

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {saveMessage && (
          <p className="mt-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
            {saveMessage}
          </p>
        )}

        {liveRate !== null &&
          submittedAmount !== null &&
          submittedFrom &&
          submittedTo && (
            <>
              {rateDate && (
                <div className="mt-4 space-y-1">
                  <p className="text-sm text-gray-500">
                    Reference rate date ({rateSource || "Frankfurter"}): {rateDate}
                  </p>
                  {historicalFallback && (
                  <div
                    role="status"
                    className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
                  >
                    <p className="font-semibold">
                      Historical reference rate in use
                    </p>
                    <p className="mt-1">
                      A latest reference rate was future-dated.
                      PagoSync is using the most recent valid rate
                      available within its historical lookback window.
                      Provider quotes may use different rates.
                    </p>
                  </div>
                )}
                {rateComponents.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <p className="text-sm font-medium text-gray-700">
                        Reference-rate components:
                      </p>

                      {rateComponents.map((component, index) => {
                        const ageDays = getRateAgeDays(component.date);

                        const freshness =
                          ageDays === null
                            ? "Invalid reference date"
                            : ageDays < 0
                              ? "Future-dated reference rate"
                              : ageDays > 2
                                ? `${ageDays} days old — outdated`
                                : "Up to date";

                        const freshnessClass =
                          ageDays === null || ageDays < 0 || ageDays > 2
                            ? "text-amber-700"
                            : "text-green-700";

                        return (
                          <p
                            key={`${component.from}-${component.to}-${index}`}
                            className="text-sm text-gray-500"
                          >
                            {component.from} → {component.to} ({component.source}):{" "}
                            {component.date}
                            <span className={`ml-2 font-medium ${freshnessClass}`}>
                              ({freshness})
                            </span>
                            {component.historicalFallback === true && (
                              <span className="ml-2 font-medium text-amber-700">
                                (Historical fallback)
                              </span>
                            )}
                          </p>
                        );
                      })}
                    </div>
                  )}
                  {(() => {
                    const ageDays = getRateAgeDays(rateDate);

                    if (ageDays === null || ageDays < 0) {
                      return (
                        <p className="text-sm text-amber-700">
                          The reference rate date could not be verified.
                          Please check provider quotes for current rates.
                        </p>
                      );
                    }

                    if (ageDays > 2) {
                      return (
                        <p className="text-sm text-amber-700">
                          {rateComponents.length > 1
                            ? `The oldest reference-rate component is ${ageDays} days old.`
                            : `This reference rate is ${ageDays} days old.`}
                          {" "}Provider quotes may use newer rates.
                        </p>
                      );
                    }

                    return null;
                  })()}
                </div>
              )}

              <ResultsTable
                fromCurrency={submittedFrom}
                toCurrency={submittedTo}
                providerQuotes={providerQuotes}
                unavailableProviders={unavailableProviders}
                excludedProviders={excludedProviders}
              />
              <RateHistoryChart
                fromCurrency={submittedFrom}
                toCurrency={submittedTo}
              />
              <RateAlertForm
                fromCurrency={submittedFrom}
                toCurrency={submittedTo}
                currentRate={liveRate}
              />
            </>
          )}
      </div>
    </section>
  );
}