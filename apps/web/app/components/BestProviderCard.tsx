
type BestProviderCardProps = {
  providerName: string;
  rating: number;
  fee: number;
  deliveryTime: string;
  recipientReceives: number;
  averageReceives: number;
  currency: string;
  fromCurrency: string;
  quoteType: "live" | "estimated";
  comparableProviderCount: number;
};

export default function BestProviderCard({
  providerName,
  rating,
  fee,
  deliveryTime,
  recipientReceives,
  averageReceives,
  currency,
  fromCurrency,
  quoteType,
  comparableProviderCount,
}: BestProviderCardProps) {
  const isLive = quoteType === "live";

  const savings = Math.max(
    recipientReceives - averageReceives,
    0
  );

  const formattedSavings = savings.toLocaleString(
    undefined,
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  );

  return (
    <div className="mb-8 rounded-2xl border border-green-200 bg-green-50 p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="text-3xl">🏆</span>

        <div>
          <p className="text-sm font-semibold uppercase text-green-700">
            {isLive
              ? "Best Fresh Live Quote"
              : "Highest Estimated Value"}
          </p>

          <h2 className="text-2xl font-bold text-gray-900">
            {providerName}
          </h2>

          <p className="mt-1 text-xs text-gray-600">
            {isLive
              ? "Based on eligible provider-supplied quote data."
              : "Based on eligible PagoSync comparison estimates."}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-4">
        <div>
          <p className="text-sm text-gray-500">
            {isLive
              ? "Recipient receives"
              : "Estimated recipient receives"}
          </p>

          <p className="text-xl font-bold text-green-700">
            {recipientReceives.toLocaleString(
              undefined,
              {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              }
            )}{" "}
            {currency}
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-500">
            Rating
          </p>

          <p className="font-semibold">
            ⭐ {rating.toFixed(1)}
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-500">
            {isLive ? "Fee" : "Estimated fee"}
          </p>

          <p className="font-semibold">
            {fee === 0
              ? isLive
                ? "No fee"
                : "Estimated zero fee"
              : `${fee.toFixed(2)} ${fromCurrency}`}
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-500">
            {isLive
              ? "Delivery"
              : "Estimated delivery"}
          </p>

          <p className="font-semibold">
            {deliveryTime}
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-xl bg-white p-4">
        {comparableProviderCount <= 1 ? (
          <p className="font-medium text-gray-700">
            {isLive
              ? "This is the only eligible fresh live quote among the displayed providers."
              : "This is the only eligible estimated quote among the displayed providers."}
          </p>
        ) : savings < 0.005 ? (
          <p className="font-medium text-gray-700">
            {isLive
              ? "This quote matches the average recipient amount of eligible fresh live quotes to the displayed precision."
              : "This estimate matches the average recipient amount of eligible estimated quotes to the displayed precision."}
          </p>
        ) : (
          <p className="font-medium text-gray-700">
            {isLive
              ? "The quoted recipient amount is "
              : "The estimated recipient amount is "}

            <span className="font-bold text-green-700">
              {formattedSavings} {currency}
            </span>

            {isLive
              ? " above the average of eligible fresh live quotes."
              : " above the average of eligible estimated quotes."}
          </p>
        )}

        <p className="mt-2 text-xs text-gray-500">
          Compared with {comparableProviderCount} eligible{" "}
          {isLive
            ? "live"
            : "estimated"}{" "}
          {comparableProviderCount === 1
            ? "quote"
            : "quotes"}{" "}
          among the displayed providers.
        </p>

        <p className="mt-3 border-t border-gray-100 pt-3 text-xs leading-5 text-gray-600">
          {isLive
            ? "Freshness describes the age of the provider rate and does not guarantee quote validity. Confirm the final rate, fee, recipient amount and delivery time with the provider before sending money."
            : "This recommendation uses estimated pricing and is not a confirmed provider offer. Actual exchange rates, fees, recipient amounts and delivery times may differ. Confirm the final quote with the provider before sending money."}
        </p>
      </div>
    </div>
  );
}
