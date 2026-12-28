"use client";

import type { Provider } from "../data/providers";
import type { ProviderQuote } from "../lib/providers/types";
import QuoteTimestamp from "./QuoteTimestamp";
import { isQuoteEligibleForRecommendation } from "../lib/providers/recommendations";
import { trackProviderVisit } from "../lib/analytics";

type ProviderWithQuoteDetails = Provider & ProviderQuote;

type ProviderDetailsModalProps = {
  now: number | null;
  provider: ProviderWithQuoteDetails | null;
  fromCurrency: string;
  toCurrency: string;
  onClose: () => void;
};

export default function ProviderDetailsModal({
  now,
  provider,
  fromCurrency,
  toCurrency,
  onClose,
}: ProviderDetailsModalProps) {
  if (!provider) return null;

  const isLive = provider.quoteType === "live";

  const isEligible =
    now !== null &&
    isQuoteEligibleForRecommendation(provider, now);


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold text-gray-900">
                {provider.name}
              </h2>

              <span
                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                  isLive
                    ? "bg-blue-100 text-blue-700"
                    : "bg-gray-100 text-gray-700"
                }`}
              >
                {isLive ? "LIVE" : "ESTIMATE"}
              </span>
            </div>

            <p className="mt-1 text-gray-600">
              ⭐ {provider.rating.toFixed(1)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close provider details"
            className="text-2xl text-gray-500 hover:text-black"
          >
            ×
          </button>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            isLive
              ? "border-blue-200 bg-blue-50"
              : "border-amber-200 bg-amber-50"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              className={`text-sm font-semibold ${
                isLive
                  ? "text-blue-800"
                  : "text-amber-800"
              }`}
            >
              {isLive
                ? "Live provider quote"
                : "PagoSync estimated quote"}
            </p>

          </div>

          <p className="mt-2 text-sm leading-6 text-gray-700">
            {isLive
              ? `This quote was obtained from ${provider.source}. Rates and fees may still change before you complete the transfer.`
              : `This is an estimate calculated by PagoSync for comparison purposes. It is not a live quote from ${provider.name}, and the provider's final rate, fee, and recipient amount may differ.`}
          </p>

          <p className="mt-2 text-xs font-medium text-gray-600">
            Source: {provider.source}
          </p>

          <div className="mt-3 border-t border-gray-200 pt-3">
            <QuoteTimestamp quote={provider} now={now} />

            {now !== null && (
              <div
                role="status"
                className={`mt-3 rounded-lg border p-3 text-xs leading-5 ${
                  isEligible
                    ? "border-gray-200 bg-white text-gray-700"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                <p className="font-semibold">
                  {isEligible
                    ? "Eligible for recommendation"
                    : "Excluded from recommendations"}
                </p>

                <p className="mt-1">
                  {isEligible
                    ? "This quote meets PagoSync's recommendation eligibility requirements. Eligibility does not mean this provider is the highest-ranked option or guarantee the final offer."
                    : "This quote does not currently meet PagoSync's recommendation requirements. Its rate may be stale, unknown, or otherwise ineligible. Run a new comparison to check for updated rates."}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 rounded-xl bg-gray-50 p-4">
          <p className="text-sm font-medium text-gray-700">
            General provider profile
          </p>

          <p className="mt-1 font-semibold text-gray-900">
            {provider.recommendedFor}
          </p>

          <p className="mt-2 text-xs leading-5 text-gray-600">
            This is a general provider description,
            not a recommendation based on the current
            comparison. Provider features and suitability
            may vary by transfer route and payment method.
          </p>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">
              {isLive ? "Transfer fee" : "Estimated transfer fee"}
            </p>

            <p className="mt-1 font-semibold text-gray-900">
              {provider.fee === 0
                ? isLive
                  ? "No fee"
                  : "Estimated zero fee"
                : `${provider.fee.toFixed(2)} ${fromCurrency}`}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">
              {isLive ? "Delivery" : "Estimated delivery"}
            </p>

            <p className="mt-1 font-semibold text-gray-900">
              {provider.deliveryTime}
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">
              Minimum transfer
            </p>

            <p className="mt-1 font-semibold text-gray-900">
              {provider.minimumTransfer.toLocaleString()} CAD
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">
              Maximum transfer
            </p>

            <p className="mt-1 font-semibold text-gray-900">
              {provider.maximumTransfer.toLocaleString()} CAD
            </p>
          </div>
        </div>

        <div className="mt-6">
          <h3 className="font-semibold text-gray-900">
            Supported countries
          </h3>

          <p className="mt-2 text-gray-600">
            {provider.supportedCountries}
          </p>
        </div>

        <div className="mt-6">
          <h3 className="font-semibold text-gray-900">
            Transfer methods
          </h3>

          <ul className="mt-2 space-y-2">
            {provider.transferMethods.map((method) => (
              <li
                key={method}
                className="flex items-center gap-2 text-gray-700"
              >
                <span className="font-bold text-green-600">
                  ✓
                </span>

                {method}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-gray-50 p-4 text-center">
            <p className="text-sm text-gray-500">
              Bank deposit
            </p>

            <p className="mt-1 font-semibold">
              {provider.bankDeposit ? "✓ Yes" : "✗ No"}
            </p>
          </div>

          <div className="rounded-xl bg-gray-50 p-4 text-center">
            <p className="text-sm text-gray-500">
              Cash pickup
            </p>

            <p className="mt-1 font-semibold">
              {provider.cashPickup ? "✓ Yes" : "✗ No"}
            </p>
          </div>

          <div className="rounded-xl bg-gray-50 p-4 text-center">
            <p className="text-sm text-gray-500">
              Mobile wallet
            </p>

            <p className="mt-1 font-semibold">
              {provider.mobileWallet ? "✓ Yes" : "✗ No"}
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-xl bg-gray-50 p-4">
          <p className="text-xs leading-5 text-gray-600">
            Always confirm the final exchange rate, fees,
            delivery time, and recipient amount directly
            with the provider before sending money.
          </p>
        </div>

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
  clickLocation: "provider_modal",
})
          }
          className="mt-6 block rounded-xl bg-blue-600 px-5 py-3 text-center font-semibold text-white transition hover:bg-blue-700"
        >
          Visit {provider.name}
        </a>
      </div>
    </div>
  );
}