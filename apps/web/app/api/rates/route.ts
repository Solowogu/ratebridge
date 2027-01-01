
import { NextRequest, NextResponse } from "next/server.js";

import {
  createReferenceRateToken,
} from "../../lib/providers/reference-rate-token";

import {
  isSupportedCurrency,
} from "../../lib/providers/route-config";

type FrankfurterRateResponse = {
  date: string;
  base: string;
  quote: string;
  rate: number;
};

type RateResult = {
  rate: number;
  date: string;
  historicalFallback?: boolean;
};

type RateComponent = {
  from: string;
  to: string;
  date: string;
  source: string;
  historicalFallback?: boolean;
};

const FRANKFURTER_API =
  "https://api.frankfurter.dev/v2";

const HISTORICAL_LOOKBACK_DAYS = 7;

function getTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function isValidReferenceDate(
  value: unknown
): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const timestamp = Date.parse(
    `${value}T00:00:00Z`
  );

  return (
    Number.isFinite(timestamp) &&
    new Date(timestamp)
      .toISOString()
      .slice(0, 10) === value
  );
}

function isValidRateRecord(
  value: unknown,
  from: string,
  to: string
): value is FrankfurterRateResponse {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return false;
  }

  const record =
    value as Partial<FrankfurterRateResponse>;

  return (
    record.base === from &&
    record.quote === to &&
    typeof record.rate === "number" &&
    Number.isFinite(record.rate) &&
    record.rate > 0 &&
    isValidReferenceDate(record.date)
  );
}

async function fetchFrankfurterData(
  url: string,
  from: string,
  to: string
): Promise<unknown> {
  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 10000);

  try {
    const response = await fetch(url, {
      next: {
        revalidate: 3600,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(
        `Unable to retrieve the ${from} to ${to} rate.`
      );
    }

    return await response.json();
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "AbortError"
    ) {
      throw new Error(
        `The ${from} to ${to} rate request timed out.`
      );
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchHistoricalRate(
  from: string,
  to: string,
  todayUtc: string,
  provider?: string
): Promise<RateResult> {
  const startDate = new Date(
    `${todayUtc}T00:00:00Z`
  );

  startDate.setUTCDate(
    startDate.getUTCDate() -
    HISTORICAL_LOOKBACK_DAYS
  );

  const startDateUtc = startDate
    .toISOString()
    .slice(0, 10);

  const params = new URLSearchParams({
    base: from,
    quotes: to,
    from: startDateUtc,
    to: todayUtc,
  });

  if (provider) {
    params.set("providers", provider);
  }

  const data = await fetchFrankfurterData(
    `${FRANKFURTER_API}/rates?${params.toString()}`,
    from,
    to
  );

  if (!Array.isArray(data)) {
    throw new Error(
      `Invalid historical rate response for ${from} to ${to}.`
    );
  }

  const validRates = data
    .filter(
      (
        record
      ): record is FrankfurterRateResponse =>
        isValidRateRecord(record, from, to) &&
        record.date >= startDateUtc &&
        record.date <= todayUtc
    )
    .sort((first, second) =>
      second.date.localeCompare(first.date)
    );

  const latestValidRate = validRates[0];

  if (!latestValidRate) {
    throw new Error(
      `No valid historical reference rate is available for ${from} to ${to}.`
    );
  }

  console.warn(
    `Historical fallback used for ${from} -> ${to}: ${latestValidRate.date}`
  );

  return {
    rate: latestValidRate.rate,
    date: latestValidRate.date,
    historicalFallback: true,
  };
}

async function fetchRate(
  from: string,
  to: string,
  provider?: string
): Promise<RateResult> {
  const providerQuery = provider
    ? `?providers=${encodeURIComponent(provider)}`
    : "";

  console.log(`Fetching ${from} -> ${to}`);

  const data = await fetchFrankfurterData(
    `${FRANKFURTER_API}/rate/${from}/${to}${providerQuery}`,
    from,
    to
  );

  if (
    typeof data !== "object" ||
    data === null ||
    Array.isArray(data)
  ) {
    throw new Error(
      `An invalid reference rate response was returned for ${from} to ${to}.`
    );
  }

  const record =
    data as Partial<FrankfurterRateResponse>;

  if (
    record.base !== from ||
    record.quote !== to
  ) {
    throw new Error(
      `A currency pair mismatch was returned for ${from} to ${to}.`
    );
  }

  if (
    typeof record.rate !== "number" ||
    !Number.isFinite(record.rate) ||
    record.rate <= 0
  ) {
    throw new Error(
      `An invalid exchange rate was returned for ${from} to ${to}.`
    );
  }

  if (!isValidReferenceDate(record.date)) {
    throw new Error(
      `An invalid reference date was returned for ${from} to ${to}.`
    );
  }

  if (!isValidRateRecord(data, from, to)) {
    throw new Error(
      `An invalid reference rate was returned for ${from} to ${to}.`
    );
  }

  const todayUtc = getTodayUtc();

  if (data.date > todayUtc) {
    console.warn(
      `Future-dated reference rate rejected for ${from} -> ${to}: ${data.date}`
    );

    return fetchHistoricalRate(
      from,
      to,
      todayUtc,
      provider
    );
  }

  return {
    rate: data.rate,
    date: data.date,
    historicalFallback: false,
  };
}

function createSafeReferenceRateToken(
  fromCurrency: string,
  toCurrency: string,
  rate: number,
  date: string,
  source: string,
  historicalFallback: boolean
): string | null {
  if (
    !isSupportedCurrency(fromCurrency) ||
    !isSupportedCurrency(toCurrency)
  ) {
    return null;
  }

  try {
    return createReferenceRateToken({
      fromCurrency,
      toCurrency,
      rate,
      date,
      source,
      historicalFallback,
    });
  } catch {
    console.error(
      "Reference-rate token issuance failed."
    );

    return null;
  }
}

export async function GET(
  request: NextRequest
) {
  console.log("GET /api/rates started");

  const searchParams =
    request.nextUrl.searchParams;

  const from = searchParams
    .get("from")
    ?.trim()
    .toUpperCase();

  const to = searchParams
    .get("to")
    ?.trim()
    .toUpperCase();

  if (!from || !to) {
    return NextResponse.json(
      {
        error:
          "Both from and to currencies are required.",
      },
      { status: 400 }
    );
  }

  if (
    !/^[A-Z]{3}$/.test(from) ||
    !/^[A-Z]{3}$/.test(to)
  ) {
    return NextResponse.json(
      {
        error: "Invalid currency codes.",
      },
      { status: 400 }
    );
  }

  if (from === to) {
    const date = getTodayUtc();
    const source = "Same currency";

    const referenceRateToken =
      createSafeReferenceRateToken(
        from,
        to,
        1,
        date,
        source,
        false
      );

    return NextResponse.json({
      rate: 1,
      base: from,
      target: to,
      date,
      source,
      historicalFallback: false,
      referenceRateToken,
    }, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  }

  try {
    let result: RateResult;

    let source = "Frankfurter";

    const components: RateComponent[] = [];

    if (to === "NGN") {
      const usdToNgn = await fetchRate(
        "USD",
        "NGN",
        "CBN"
      );

      components.push({
        from: "USD",
        to: "NGN",
        date: usdToNgn.date,
        source: "Central Bank of Nigeria",
        historicalFallback:
          usdToNgn.historicalFallback,
      });

      if (from === "USD") {
        result = usdToNgn;
      } else {
        const usdToSource = await fetchRate(
          "USD",
          from
        );

        components.push({
          from: "USD",
          to: from,
          date: usdToSource.date,
          source: "Frankfurter",
          historicalFallback:
            usdToSource.historicalFallback,
        });

        result = {
          rate:
            usdToNgn.rate / usdToSource.rate,
          date:
            usdToSource.date < usdToNgn.date
              ? usdToSource.date
              : usdToNgn.date,
          historicalFallback:
            Boolean(
              usdToSource.historicalFallback ||
              usdToNgn.historicalFallback
            ),
        };
      }

      source =
        from === "USD"
          ? "Central Bank of Nigeria"
          : "Frankfurter and Central Bank of Nigeria";
    } else if (from === "NGN") {
      const usdToNgn = await fetchRate(
        "USD",
        "NGN",
        "CBN"
      );

      components.push({
        from: "USD",
        to: "NGN",
        date: usdToNgn.date,
        source: "Central Bank of Nigeria",
        historicalFallback:
          usdToNgn.historicalFallback,
      });

      if (to === "USD") {
        result = {
          rate: 1 / usdToNgn.rate,
          date: usdToNgn.date,
          historicalFallback:
            usdToNgn.historicalFallback,
        };
      } else {
        const usdToTarget = await fetchRate(
          "USD",
          to
        );

        components.push({
          from: "USD",
          to,
          date: usdToTarget.date,
          source: "Frankfurter",
          historicalFallback:
            usdToTarget.historicalFallback,
        });

        result = {
          rate:
            (1 / usdToNgn.rate) *
            usdToTarget.rate,
          date:
            usdToNgn.date < usdToTarget.date
              ? usdToNgn.date
              : usdToTarget.date,
          historicalFallback:
            Boolean(
              usdToNgn.historicalFallback ||
              usdToTarget.historicalFallback
            ),
        };
      }

      source =
        to === "USD"
          ? "Central Bank of Nigeria"
          : "Frankfurter and Central Bank of Nigeria";
    } else {
      result = await fetchRate(from, to);
    }

    if (
      !Number.isFinite(result.rate) ||
      result.rate <= 0
    ) {
      throw new Error(
        `An invalid calculated exchange rate was returned for ${from} to ${to}.`
      );
    }

    const historicalFallback =
      Boolean(result.historicalFallback);

    const referenceRateToken =
      createSafeReferenceRateToken(
        from,
        to,
        result.rate,
        result.date,
        source,
        historicalFallback
      );

    return NextResponse.json({
      rate: result.rate,
      base: from,
      target: to,
      date: result.date,
      source,
      components,
      historicalFallback,
      referenceRateToken,
    }, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : `Unable to retrieve the ${from} to ${to} exchange rate.`,
      },
      { status: 500 }
    );
  }
}
