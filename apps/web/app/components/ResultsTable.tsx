"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import BestProviderCard from "./BestProviderCard";
import QuoteTimestamp from "./QuoteTimestamp";
import ProviderDetailsModal from "./ProviderDetailsModal";
import { trackProviderVisit } from "../lib/analytics";
import type { ProviderQuote } from "../lib/providers";
import type { CorridorDecision } from "../lib/providers/corridor-filter";
import { providers } from "../data/providers";
import { getQuoteRecommendations } from "../lib/providers/recommendations";

declare global {
  interface Window {
    gtag: (
      command: "event",
      eventName: string,
      parameters?: Record<string, unknown>
    ) => void;
  }
}

type ResultsTableProps = {
  fromCurrency: string;
  toCurrency: string;
  providerQuotes: ProviderQuote[];
  unavailableProviders: string[];
  excludedProviders: CorridorDecision[];
};

const badgeClasses = {
  green: "bg-green-100 text-green-700",
  blue: "bg-blue-100 text-blue-700",
  yellow: "bg-yellow-100 text-yellow-800",
  purple: "bg-purple-100 text-purple-700",
  red: "bg-red-100 text-red-700",
  orange: "bg-orange-100 text-orange-700",
  teal: "bg-teal-100 text-teal-700",
  pink: "bg-pink-100 text-pink-700",
};

export default function ResultsTable({
  fromCurrency,
  toCurrency,
  providerQuotes,
  unavailableProviders,
  excludedProviders,
}: ResultsTableProps) {
  const [sortBy, setSortBy] = useState<
    "bestValue" | "lowestFee"
  >("bestValue");

  const [noFeeOnly, setNoFeeOnly] = useState(false);
  const [fastDeliveryOnly, setFastDeliveryOnly] = useState(false);
  const [favoriteProviders, setFavoriteProviders] =
    useState<string[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const updateClock = () => setNow(Date.now());

    updateClock();

    const timer = window.setInterval(
      updateClock,
      10000
    );

    window.addEventListener("focus", updateClock);
    document.addEventListener(
      "visibilitychange",
      updateClock
    );

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", updateClock);
      document.removeEventListener(
        "visibilitychange",
        updateClock
      );
    };
  }, [providerQuotes]);

  type SelectedProvider =
    (typeof providers)[number] & ProviderQuote;

  const [selectedProvider, setSelectedProvider] =
    useState<SelectedProvider | null>(null);

  useEffect(() => {
    const savedFavorites = localStorage.getItem(
      "ratebridge-favorites"
    );

    if (savedFavorites) {
      setFavoriteProviders(JSON.parse(savedFavorites));
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(
      "ratebridge-favorites",
      JSON.stringify(favoriteProviders)
    );
  }, [favoriteProviders]);

  const rankedProviders = providers
    .map((provider) => {
      const providerQuote = providerQuotes.find(
        (quote) => quote.provider === provider.name
      );

      if (!providerQuote) {
        return null;
      }

      return {
        ...provider,
        ...providerQuote,
      };
    })
    .filter(
      (
        provider
      ): provider is NonNullable<typeof provider> =>
        provider !== null
    )
    .filter((provider) => {
      if (noFeeOnly && provider.fee > 0) {
        return false;
      }

      if (
        fastDeliveryOnly &&
        !provider.deliveryTime.toLowerCase().includes("minute") &&
        !provider.deliveryTime.toLowerCase().includes("1 day")
      ) {
        return false;
      }

      if (
        favoritesOnly &&
        !favoriteProviders.includes(provider.name)
      ) {
        return false;
      }

      return true;
    })
    .sort((firstProvider, secondProvider) => {
      const firstIsFavorite = favoriteProviders.includes(
        firstProvider.name
      );

      const secondIsFavorite = favoriteProviders.includes(
        secondProvider.name
      );

      if (firstIsFavorite !== secondIsFavorite) {
        return firstIsFavorite ? -1 : 1;
      }

      if (sortBy === "lowestFee") {
        return firstProvider.fee - secondProvider.fee;
      }

      return (
        secondProvider.recipientReceives -
        firstProvider.recipientReceives
      );
    });

  const {
    bestProvider,
    bestLiveProvider,
    bestEstimatedProvider,
    comparableProviders,
    averageRecipientAmount,
    excludedProviderCount,
  } = getQuoteRecommendations(
    rankedProviders,
    now ?? Number.NaN
  );

  function trackProviderClick(providerName: string) {
    // Track the click in GA4.
    if (typeof window !== "undefined" && typeof window.gtag === "function") {
      window.gtag("event", "provider_click", {
        provider_name: providerName,
        from_currency: fromCurrency,
        to_currency: toCurrency,
      });
    }

    // Track the click in our database.
    void fetch("/api/provider-clicks", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        providerName,
        fromCurrency,
        toCurrency,
      }),
      keepalive: true,
    })
      .then(async (response) => {
        if (!response.ok) {
          const data = await response.json().catch(() => null);

          console.error(
            "Provider click tracking failed:",
            data?.error || response.statusText
          );
        }
      })
      .catch((error) => {
        console.error("Unable to record provider click:", error);
      });
  }
  return (
    <>
      {now !== null &&
        rankedProviders.length > 0 &&
        excludedProviderCount > 0 && (
          <div
            role="status"
            className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          >
            <p className="font-semibold">
              {bestProvider
                ? "Some quotes are excluded from recommendations"
                : "No eligible recommendation available"}
            </p>

            <p className="mt-1 leading-6">
              {excludedProviderCount} of{" "}
              {rankedProviders.length} displayed quotes
              do not meet PagoSync's recommendation
              requirements. Their rates may be stale,
              unknown, or otherwise ineligible.
              These quotes remain visible for reference.
              Run a new comparison to check for updated rates.
            </p>
          </div>
        )}

      {now !== null &&
        bestProvider?.quoteType === "estimated" && (
          <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
            No eligible live quote is available among
            the displayed providers. The recommendation
            below is based on estimated pricing, not a
            confirmed provider offer.
          </div>
        )}

      {bestProvider && (
        <BestProviderCard
          providerName={bestProvider.name}
          rating={bestProvider.rating}
          fee={bestProvider.fee}
          deliveryTime={bestProvider.deliveryTime}
          recipientReceives={
            bestProvider.recipientReceives
          }
          averageReceives={averageRecipientAmount}
          currency={toCurrency}
          fromCurrency={fromCurrency}
          quoteType={bestProvider.quoteType}
          comparableProviderCount={
            comparableProviders.length
          }
        />
      )}

      <div className="mt-8 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-6 py-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold text-gray-900">
                Compare Providers
              </h2>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">
                <span className="font-semibold text-blue-700">LIVE</span>
                {" "}results use provider-supplied quote data.
                {" "}
                <span className="font-semibold text-gray-700">ESTIMATE</span>
                {" "}results are PagoSync comparison estimates.
                Confirm the final rate and fee with the provider before sending money.
              </p>

              {rankedProviders.length > 0 && (
                <p className="mt-1 text-xs text-gray-500">
                  Rate timestamps and freshness information are
                  displayed separately for each provider.
                </p>
              )}

              {unavailableProviders.length > 0 && (
                <p className="mt-2 text-sm text-amber-700">
                  Some providers are temporarily unavailable:{" "}
                  {unavailableProviders.join(", ")}.
                </p>
              )}

              {excludedProviders.length > 0 && (
                <div
                  className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3"
                  role="status"
                >
                  <p className="text-sm font-semibold text-gray-800">
                    Providers excluded from this comparison
                  </p>

                  <p className="mt-1 text-xs text-gray-600">
                    Transfer corridor: {fromCurrency} → {toCurrency}
                  </p>

                  <ul className="mt-2 space-y-2">
                    {excludedProviders.map((decision) => (
                      <li
                        key={decision.provider}
                        className="text-sm text-gray-700"
                      >
                        <span className="font-medium">
                          {decision.provider}
                        </span>
                        <span className="block text-xs text-gray-600">
                          {decision.reason}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <p className="mt-3 text-xs text-gray-500">
                    Exclusion does not necessarily mean that a provider
                    cannot support your transfer. Confirm availability
                    directly with the provider.
                  </p>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="providerSort"
                className="mb-1 block text-sm font-medium text-gray-700"
              >
                Sort by
              </label>

              <select
                id="providerSort"
                value={sortBy}
                onChange={(event) =>
                  setSortBy(
                    event.target.value as
                    | "bestValue"
                    | "lowestFee"
                  )
                }
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-blue-500"
              >
                <option value="bestValue">
                  Best value
                </option>

                <option value="lowestFee">
                  Lowest fee
                </option>

              </select>
            </div>
          </div>
        </div>

        <div className="border-b border-gray-200 bg-gray-50 px-6 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-gray-700">
                Filter providers
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={noFeeOnly}
                    onChange={(event) =>
                      setNoFeeOnly(
                        event.target.checked
                      )
                    }
                    className="h-4 w-4 rounded border-gray-300 text-blue-600"
                  />
                  No fee
                </label>

                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={fastDeliveryOnly}
                    onChange={(event) =>
                      setFastDeliveryOnly(
                        event.target.checked
                      )
                    }
                    className="h-4 w-4 rounded border-gray-300 text-blue-600"
                  />
                  Fast delivery
                </label>

                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={favoritesOnly}
                    onChange={(event) =>
                      setFavoritesOnly(
                        event.target.checked
                      )
                    }
                    className="h-4 w-4 rounded border-gray-300 text-blue-600"
                  />
                  Favorites only
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setNoFeeOnly(false);
                setFastDeliveryOnly(false);
                setFavoritesOnly(false);
              }}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-100"
            >
              Reset filters
            </button>
          </div>
        </div>

        {/* Mobile provider cards */}
        <div className="space-y-4 border-t border-gray-100 p-4 sm:hidden">
          {rankedProviders.map((provider) => (
            <div
              key={provider.name}
              className={`rounded-2xl border border-gray-200 p-4 shadow-sm ${provider.name === bestProvider?.name
                ? "bg-green-50/60"
                : "bg-white"
                }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${badgeClasses[provider.badgeColor]
                      }`}
                  >
                    {provider.initials}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/providers/${provider.name
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-|-$/g, "")}?from=${encodeURIComponent(
                            fromCurrency
                          )}&to=${encodeURIComponent(toCurrency)}`}
                        onClick={() => trackProviderClick(provider.name)}
                        className="font-semibold text-gray-900 hover:text-blue-600"
                      >
                        {provider.name}
                      </Link>

                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${provider.quoteType === "live"
                          ? "bg-blue-100 text-blue-700"
                          : "bg-gray-100 text-gray-600"
                          }`}
                      >
                        {provider.quoteType === "live"
                          ? "LIVE"
                          : "ESTIMATE"}
                      </span>
                    </div>

                    {provider.name === bestLiveProvider?.name && (
                        <div className="mt-2">
                          <span className="inline-flex rounded-full bg-blue-100 px-2 py-1 text-xs font-semibold text-blue-700">
                            Best fresh live quote
                          </span>
                        </div>
                      )}

                    {provider.name === bestEstimatedProvider?.name && (
                        <div className="mt-2">
                          <span className="inline-flex rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-700">
                            Highest estimated value
                          </span>
                        </div>
                      )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setFavoriteProviders((current) =>
                      current.includes(provider.name)
                        ? current.filter(
                          (name) => name !== provider.name
                        )
                        : [...current, provider.name]
                    );
                  }}
                  className="text-2xl transition hover:scale-110"
                >
                  {favoriteProviders.includes(provider.name)
                    ? "⭐"
                    : "☆"}
                </button>
              </div>

              <div className="mt-4 rounded-xl bg-gray-50 p-3">
                <div className="text-xs font-medium uppercase tracking-wide text-gray-500">
                  Recipient receives
                </div>

                <div className="mt-1 text-xl font-bold text-green-700">
                  {provider.recipientReceives.toLocaleString(
                    undefined,
                    {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    }
                  )}{" "}
                  {toCurrency}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-gray-500">
                    Exchange rate
                  </div>

                  <div className="mt-1 font-medium text-gray-800">
                    1 {fromCurrency} ={" "}
                    {provider.rate.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 4,
                    })}{" "}
                    {toCurrency}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-gray-500">
                    Fee
                  </div>

                  <div className="mt-1 font-medium text-gray-800">
                    {provider.fee === 0
                      ? "No fee"
                      : `${provider.fee.toFixed(
                        2
                      )} ${fromCurrency}`}
                  </div>
                </div>

                <div className="col-span-2">
                  <div className="text-xs text-gray-500">
                    Delivery time
                  </div>

                  <div className="mt-1 font-medium text-gray-800">
                    {provider.deliveryTime}
                  </div>

                  {provider.paymentMethod && (
                    <div className="mt-2 text-xs text-gray-600">
                      Payment method: {provider.paymentMethod}
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-4 border-t border-gray-200 pt-3 text-xs text-gray-500">
                <div>Source: {provider.source}</div>

                <div className="mt-1 leading-4">
                  {provider.quoteType === "live"
                    ? "Provider-supplied quote data."
                    : "PagoSync estimate. Confirm the final quote with the provider."}
                </div>

                <QuoteTimestamp quote={provider} now={now} />
              </div>

              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedProvider(provider)}
                  className="flex-1 rounded-lg border border-blue-600 px-4 py-2 text-sm font-semibold text-blue-600 transition hover:bg-blue-50"
                >
                  Details
                </button>

                <a
                  href={`/api/provider-visit?provider=${encodeURIComponent(
                    provider.name
                  )}&from=${encodeURIComponent(
                    fromCurrency
                  )}&to=${encodeURIComponent(toCurrency)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackProviderVisit({
                      providerName: provider.name,
                      fromCurrency,
                      toCurrency,
                      clickLocation: "comparison_mobile",
                    })
                  }
                  className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  Visit
                </a>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop comparison table */}
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[950px] text-left">
            <thead className="bg-gray-50 text-sm text-gray-600">
              <tr>
                <th className="px-6 py-4 text-center font-medium">
                  ★
                </th>

                <th className="px-6 py-4 font-medium">
                  Provider
                </th>

                <th className="px-6 py-4 font-medium">
                  Exchange rate
                </th>

                <th className="px-6 py-4 font-medium">
                  Fee
                </th>

                <th className="px-6 py-4 font-medium">
                  Delivery time
                </th>

                <th className="px-6 py-4 font-medium">
                  Recipient receives
                </th>

              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {rankedProviders.map((provider) => (
                <tr
                  key={provider.name}
                  className={`transition hover:bg-gray-50 ${provider.name === bestProvider?.name
                    ? "bg-green-50/60"
                    : ""
                    }`}
                >
                  <td className="px-6 py-5 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setFavoriteProviders(
                          (current) =>
                            current.includes(
                              provider.name
                            )
                              ? current.filter(
                                (name) =>
                                  name !==
                                  provider.name
                              )
                              : [
                                ...current,
                                provider.name,
                              ]
                        );
                      }}
                      className="text-2xl transition hover:scale-110"
                    >
                      {favoriteProviders.includes(
                        provider.name
                      )
                        ? "⭐"
                        : "☆"}
                    </button>
                  </td>

                  <td className="px-6 py-5">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${badgeClasses[
                          provider.badgeColor
                        ]
                          }`}
                      >
                        {provider.initials}
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/providers/${provider.name
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, "-")
                              .replace(/^-|-$/g, "")}?from=${encodeURIComponent(
                                fromCurrency
                              )}&to=${encodeURIComponent(toCurrency)}`}
                            onClick={() => trackProviderClick(provider.name)}
                            className="font-semibold text-gray-900 hover:text-blue-600"
                          >
                            {provider.name}
                          </Link>

                          <span
                            className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${provider.quoteType ===
                              "live"
                              ? "bg-blue-100 text-blue-700"
                              : "bg-gray-100 text-gray-600"
                              }`}
                          >
                            {provider.quoteType ===
                              "live"
                              ? "LIVE"
                              : "ESTIMATE"}
                          </span>
                        </div>

                        {provider.name === bestLiveProvider?.name && (
                            <div className="mt-1">
                              <span className="inline-flex rounded-full bg-blue-100 px-2 py-1 text-xs font-semibold text-blue-700">
                                Best fresh live quote
                              </span>
                            </div>
                          )}

                        {provider.name === bestEstimatedProvider?.name && (
                            <div className="mt-1">
                              <span className="inline-flex rounded-full bg-green-100 px-2 py-1 text-xs font-semibold text-green-700">
                                Highest estimated value
                              </span>
                            </div>
                          )}

                        <div className="mt-1 text-xs text-gray-500">
                          <div className="whitespace-nowrap">
                            Source: {provider.source}
                          </div>

                          <div className="mt-1 max-w-[220px] leading-4">
                            {provider.quoteType === "live"
                              ? "Provider-supplied quote data."
                              : "PagoSync estimate. Confirm the final quote with the provider."}
                          </div>
                        </div>

                        <div className="mt-3 flex flex-col items-start gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedProvider(provider)
                            }
                            className="inline-flex justify-center whitespace-nowrap rounded-lg border border-blue-600 px-4 py-2 text-sm font-semibold text-blue-600 transition hover:bg-blue-50"
                          >
                            Details
                          </button>

                          <a
                            href={`/api/provider-visit?provider=${encodeURIComponent(
                              provider.name
                            )}&from=${encodeURIComponent(
                              fromCurrency
                            )}&to=${encodeURIComponent(toCurrency)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() =>
                              trackProviderVisit({
                                providerName: provider.name,
                                fromCurrency,
                                toCurrency,
                                clickLocation: "comparison_desktop",
                              })
                            }
                            className="inline-flex justify-center whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                          >
                            Visit
                          </a>
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-6 py-5 text-gray-700">
                    1 {fromCurrency} ={" "}
                    {provider.rate.toLocaleString(
                      undefined,
                      {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 4,
                      }
                    )}{" "}
                    {toCurrency}
                  </td>

                  <td className="whitespace-nowrap px-6 py-5 text-gray-700">
                    {provider.fee === 0
                      ? "No fee"
                      : `${provider.fee.toFixed(
                        2
                      )} ${fromCurrency}`}
                  </td>

                  <td className="whitespace-nowrap px-6 py-5 text-gray-700">
                    <div>
                      <div>
                        {provider.deliveryTime}
                      </div>

                      {provider.paymentMethod && (
                        <div className="mt-1 text-xs text-gray-600">
                          Payment method: {provider.paymentMethod}
                        </div>
                      )}

                      <QuoteTimestamp quote={provider} now={now} />
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-6 py-5 font-bold text-green-700">
                    {provider.recipientReceives.toLocaleString(
                      undefined,
                      {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      }
                    )}{" "}
                    {toCurrency}
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t border-gray-200 bg-gray-50 px-6 py-4">
          <p className="text-xs leading-5 text-gray-500">
            LIVE results use provider-supplied quote data.
            A live quote may be stale or have an unknown
            rate timestamp. ESTIMATE results are PagoSync
            comparison estimates and may differ from the
            provider&apos;s final offer. A recently calculated
            estimate may use an older reference rate.
            Freshness indicators describe rate age and do
            not guarantee quote validity. Rates, fees,
            and availability can change. Always confirm
            the final quote on the provider&apos;s website
            before sending money.
          </p>
        </div>
      </div>

      {/* Providers without comparison quotes */}
      <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="text-xl font-semibold text-gray-900">
          Other providers to explore
        </h2>

        <p className="mt-2 text-sm text-gray-600">
          These providers support international money transfers,
          but PagoSync does not currently have comparison quotes
          available for them. Check their websites for current
          rates, fees, and availability.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {[
            {
              name: "ACE Money Transfer",
              slug: "ace-money-transfer",
            },
            {
              name: "Africhange",
              slug: "africhange",
            },
          ].map((provider) => (
            <a
              key={provider.slug}
              href={`/providers/${provider.slug}?from=${encodeURIComponent(
                fromCurrency
              )}&to=${encodeURIComponent(toCurrency)}`}
              className="rounded-xl border border-gray-200 p-4 transition hover:border-blue-400 hover:bg-blue-50"
            >
              <p className="font-semibold text-gray-900">
                {provider.name}
              </p>

              <p className="mt-2 text-sm font-medium text-blue-600">
                View provider details →
              </p>
            </a>
          ))}
        </div>
      </section>
      <ProviderDetailsModal
        now={now}
        provider={selectedProvider}
        fromCurrency={fromCurrency}
        toCurrency={toCurrency}
        onClose={() =>
          setSelectedProvider(null)
        }
      />
    </>
  );
}