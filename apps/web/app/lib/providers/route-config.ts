
export type SupportedCurrency =
  | "CAD"
  | "USD"
  | "EUR"
  | "GBP"
  | "NGN";

export type RouteSupportStatus =
  | "supported"
  | "unsupported"
  | "unverified";

export type ProviderRoute = {
  provider: string;
  fromCurrency: SupportedCurrency;
  toCurrency: SupportedCurrency;
  status: RouteSupportStatus;
  sourceCountry?: string;
  destinationCountry?: string;
  sourceUrl: string;
  verifiedAt: string;
  notes: string;
};

export const SUPPORTED_CURRENCIES:
  readonly SupportedCurrency[] = [
    "CAD",
    "USD",
    "EUR",
    "GBP",
    "NGN",
  ];

export const providerRoutes:
  readonly ProviderRoute[] = [
    {
      provider: "Remitly",
      fromCurrency: "CAD",
      toCurrency: "NGN",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "NG",
      sourceUrl:
        "https://www.remitly.com/ca/en/money-transfer/send-money-to-nigeria",
      verifiedAt: "2026-12-28",
      notes:
        "Published Canada-to-Nigeria corridor. Pricing and limits vary by transfer conditions.",
    },
    {
      provider: "Western Union",
      fromCurrency: "CAD",
      toCurrency: "NGN",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "NG",
      sourceUrl:
        "https://www.westernunion.com/ca/en/send-money-to-nigeria.html",
      verifiedAt: "2026-12-28",
      notes:
        "Published CAD-to-NGN corridor. Fees depend on payment and delivery methods.",
    },
    {
      provider: "WorldRemit",
      fromCurrency: "CAD",
      toCurrency: "NGN",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "NG",
      sourceUrl:
        "https://www.worldremit.com/en-ca/nigeria",
      verifiedAt: "2026-12-28",
      notes:
        "Published Nigeria corridor with NGN payouts to selected bank accounts.",
    },
    {
      provider: "LemFi",
      fromCurrency: "CAD",
      toCurrency: "NGN",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "NG",
      sourceUrl:
        "https://lemfi.com/en-ca/international-money-transfer/nigeria",
      verifiedAt: "2026-12-28",
      notes:
        "Published Canadian sending market and Nigeria destination. Confirm available currencies in app.",
    },
    {
      provider: "LemFi",
      fromCurrency: "USD",
      toCurrency: "NGN",
      status: "supported",
      sourceCountry: "US",
      destinationCountry: "NG",
      sourceUrl:
        "https://www.lemfi.com/en-us/international-money-transfer/nigeria",
      verifiedAt: "2026-12-28",
      notes:
        "Published US sending market and Nigeria destination. Confirm available currencies in app.",
    },
  ];


export const additionalProviderRoutes:
  readonly ProviderRoute[] = [
    {
      provider: "Remitly",
      fromCurrency: "CAD",
      toCurrency: "USD",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "US",
      sourceUrl:
        "https://www.remitly.com/ca/en",
      verifiedAt: "2026-12-28",
      notes:
        "Canada-to-US corridor. Pricing depends on transfer conditions.",
    },
    {
      provider: "Western Union",
      fromCurrency: "CAD",
      toCurrency: "USD",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "US",
      sourceUrl:
        "https://www.westernunion.com/ca/en/home.html",
      verifiedAt: "2026-12-28",
      notes:
        "Canada-to-US corridor. Fees and delivery methods vary.",
    },
    {
      provider: "WorldRemit",
      fromCurrency: "CAD",
      toCurrency: "USD",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "US",
      sourceUrl:
        "https://www.worldremit.com/en-ca",
      verifiedAt: "2026-12-28",
      notes:
        "Canada-to-US corridor. Available payout methods may vary.",
    },
    {
      provider: "Xe Money Transfer",
      fromCurrency: "CAD",
      toCurrency: "USD",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "US",
      sourceUrl:
        "https://www.xe.com/en-ca/send-money/",
      verifiedAt: "2026-12-28",
      notes:
        "Transfer pricing depends on amount and payment method.",
    },
    {
      provider: "Xe Money Transfer",
      fromCurrency: "CAD",
      toCurrency: "NGN",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "NG",
      sourceUrl:
        "https://www.xe.com/en-ca/send-money/send-money-to-nigeria/",
      verifiedAt: "2026-12-28",
      notes:
        "Nigeria transfer corridor. Confirm current payout conditions.",
    },
    {
      provider: "MoneyGram",
      fromCurrency: "CAD",
      toCurrency: "USD",
      status: "supported",
      sourceCountry: "CA",
      destinationCountry: "US",
      sourceUrl:
        "https://www.moneygram.com/ca/en/",
      verifiedAt: "2026-12-28",
      notes:
        "Canada-to-US corridor. Standard and promotional pricing differ.",
    },
    {
      provider: "MoneyGram",
      fromCurrency: "CAD",
      toCurrency: "NGN",
      status: "unverified",
      sourceCountry: "CA",
      destinationCountry: "NG",
      sourceUrl:
        "https://www.moneygram.com/ca/en/corridor/nigeria",
      verifiedAt: "2026-12-28",
      notes:
        "Nigeria destination does not independently establish NGN payout availability.",
    },
  ];

export function isSupportedCurrency(
  currency: string
): currency is SupportedCurrency {
  return SUPPORTED_CURRENCIES.some(
    (supported) => supported === currency
  );
}

export function getProviderRoute(
  provider: string,
  fromCurrency: string,
  toCurrency: string
): ProviderRoute | undefined {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();

  return [
    ...providerRoutes,
    ...additionalProviderRoutes,
    ...cadRemitRoutes,
  ].find(
    (route) =>
      route.provider === provider &&
      route.fromCurrency === from &&
      route.toCurrency === to
  );
}

export function getRouteSupportStatus(
  provider: string,
  fromCurrency: string,
  toCurrency: string
): RouteSupportStatus {
  return (
    getProviderRoute(
      provider,
      fromCurrency,
      toCurrency
    )?.status ?? "unverified"
  );
}


const CADREMIT_DOCUMENTED_PAIRS = new Set([
  "CAD-CAD",
  "CAD-USD",
  "CAD-NGN",
  "USD-CAD",
  "USD-USD",
  "USD-EUR",
  "USD-NGN",
  "EUR-USD",
  "EUR-EUR",
  "EUR-NGN",
  "NGN-USD",
  "NGN-NGN",
]);

const CADREMIT_RESTRICTED_USD_PAIRS = new Set([
  "USD-CAD",
  "USD-EUR",
  "USD-NGN",
]);

export const cadRemitRoutes:
  readonly ProviderRoute[] =
    SUPPORTED_CURRENCIES.flatMap((fromCurrency) =>
      SUPPORTED_CURRENCIES.map(
        (toCurrency): ProviderRoute => {
          const pair = fromCurrency + "-" + toCurrency;

          const documented =
            CADREMIT_DOCUMENTED_PAIRS.has(pair);

          const restricted =
            CADREMIT_RESTRICTED_USD_PAIRS.has(pair);

          const sourceUrl =
            restricted || pair === "USD-USD"
              ? "https://support.cadremit.com/portal/en/kb/articles/usd-transactions"
              : fromCurrency === "EUR"
                ? "https://support.cadremit.com/portal/en/kb/articles/eur-transactions"
                : fromCurrency === "NGN"
                  ? "https://support.cadremit.com/portal/en/kb/articles/naira-transactions"
                  : documented
                    ? "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
                    : "https://cadremit.com/send-money";

          let notes = documented
            ? "Published currency combination. Transaction type, external payout availability, account eligibility and fees require confirmation."
            : "Direct transfer availability has not been established.";

          if (restricted) {
            notes =
              "The reviewed USD Transactions article restricts USD-wallet transfers to USD accounts domiciled in the United States. A separate cross-currency external transfer service has not been established. Numerical comparisons are excluded pending further evidence.";
          }

          if (pair === "USD-USD") {
            notes =
              "USD-wallet external transfers are documented for US-domiciled USD accounts through ACH, Push To Card or Domestic Wire. Customer eligibility, available wallet limits, applicable payment-method fees and fee application require confirmation. Numerical pricing is withheld.";
          }

          if (pair === "NGN-NGN") {
            notes =
              "NGN-wallet external transfers to Nigerian commercial bank accounts are documented. Published domestic fee descriptions differ. Fee application, customer eligibility and remaining wallet limits require confirmation.";
          }

          if (pair === "NGN-USD") {
            notes =
              "NGN-wallet transfers with currency conversion and direct USD payouts to US bank accounts are documented. External transfer fees, commercial exchange rates and customer limits remain unresolved. Numerical pricing must be withheld.";
          }

          if (pair === "NGN-CAD") {
            notes =
              "A zero transfer fee is published for NGN-CAD, but external Canadian bank payouts have not been established. Internal NGN-to-CAD wallet transfers are described as unsupported. Numerical comparisons are excluded pending further evidence.";
          }

          if (pair === "NGN-EUR") {
            notes =
              "A zero transfer fee is published for NGN-EUR, but external euro bank payouts have not been established. Internal NGN-to-EUR wallet transfers are described as unsupported. Numerical comparisons are excluded pending further evidence.";
          }

          if (pair === "NGN-GBP") {
            notes =
              "GBP-denominated external payouts from NGN wallets have not been established. Numerical comparisons are excluded pending further evidence.";
          }

          if (pair === "CAD-USD") {
            notes += " Domestic wire transfers may incur additional fees.";
          }

          if (pair === "EUR-EUR") {
            notes =
              "EUR-wallet external transfers to eligible euro bank accounts are documented. Supported destinations, SEPA endorsement where applicable, customer eligibility, wallet limits and applicable fees require confirmation.";
          }

          if (pair === "EUR-USD") {
            notes =
              "EUR-wallet external transfers to US-domiciled USD bank accounts are documented. Standard zero transfer fee is published, but actual exchange rates, applicable payment conditions and customer limits require confirmation.";
          }

          if (pair === "EUR-NGN") {
            notes =
              "EUR-wallet external transfers to Nigerian bank accounts with NGN payouts are documented. Exact corridor-specific transfer pricing, exchange rates and customer limits require confirmation.";
          }

          if (pair === "EUR-CAD") {
            notes =
              "A zero transfer fee is published for EUR-CAD, but external CAD bank payouts have not been established. Internal EUR-to-CAD wallet transfers are unavailable. Numerical comparisons are excluded pending further evidence.";
          }

          if (pair === "EUR-GBP") {
            notes =
              "GBP-denominated external payouts have not been established. Inclusion of the United Kingdom in supported SEPA or SWIFT destinations does not establish GBP payout availability.";
          }

          return {
            provider: "CadRemit",
            fromCurrency,
            toCurrency,
            status: restricted
              ? "unsupported"
              : documented
                ? "supported"
                : "unverified",
            ...(pair === "USD-USD" ||
            pair === "EUR-USD" ||
            pair === "NGN-USD"
              ? { destinationCountry: "US" }
              : pair === "EUR-NGN" ||
                pair === "NGN-NGN"
                ? { destinationCountry: "NG" }
                : {}),
            sourceUrl,
            verifiedAt: "2026-12-28",
            notes,
          };
        }
      )
    );
