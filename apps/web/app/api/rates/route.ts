import { NextRequest, NextResponse } from "next/server.js";
type FrankfurterRateResponse = {
  date: string;
  base: string;
  quote: string;
  rate: number;
};

type RateResult = {
  rate: number;
  date: string;
};

type RateComponent = {
  from: string;
  to: string;
  date: string;
  source: string;
};

async function fetchRate(
  from: string,
  to: string,
  provider?: string
): Promise<RateResult> {
  const providerQuery = provider
    ? `?providers=${encodeURIComponent(provider)}`
    : "";

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 10000);

  try {
    console.log(`Fetching ${from} -> ${to}`);

    const response = await fetch(
      `https://api.frankfurter.dev/v2/rate/${from}/${to}${providerQuery}`,
      {
        next: {
          revalidate: 3600,
        },
        signal: controller.signal,
      }
    );

    console.log(`Received ${response.status}`);

    if (!response.ok) {
      throw new Error(
        `Unable to retrieve the ${from} to ${to} rate.`
      );
    }

    const data =
      (await response.json()) as FrankfurterRateResponse;

    if (
      typeof data.rate !== "number" ||
      !Number.isFinite(data.rate) ||
      data.rate <= 0
    ) {
      throw new Error(
        `An invalid exchange rate was returned for ${from} to ${to}.`
      );
    }

    if (
      typeof data.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.date)
    ) {
      throw new Error(
        `An invalid reference date was returned for ${from} to ${to}.`
      );
    }

    const rateDate = Date.parse(`${data.date}T00:00:00Z`);

    if (
      !Number.isFinite(rateDate) ||
      new Date(rateDate).toISOString().slice(0, 10) !== data.date
    ) {
      throw new Error(
        `An invalid reference date was returned for ${from} to ${to}.`
      );
    }

    const todayUtc = new Date().toISOString().slice(0, 10);

    if (data.date > todayUtc) {
      throw new Error(
        `A future-dated reference rate was returned for ${from} to ${to}.`
      );
    }

    return {
      rate: data.rate,
      date: data.date,
    };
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
export async function GET(request: NextRequest) {
  console.log("GET /api/rates started");
  const searchParams = request.nextUrl.searchParams;

  const from = searchParams.get("from")?.toUpperCase();
  const to = searchParams.get("to")?.toUpperCase();

  if (!from || !to) {
    return NextResponse.json(
      { error: "Both from and to currencies are required." },
      { status: 400 }
    );
  }

  if (from === to) {
    return NextResponse.json({
      rate: 1,
      base: from,
      target: to,
      date: new Date().toISOString().split("T")[0],
      source: "Same currency",
    });
  }

  try {
    let result: RateResult;
    let source = "Frankfurter";
    const components: RateComponent[] = [];

    /*
     * NGN pairs are calculated through USD because the CBN
     * provides USD/NGN but may not provide every direct pair.
     */
    if (to === "NGN") {
      const usdToNgn = await fetchRate("USD", "NGN", "CBN");

      components.push({
        from: "USD",
        to: "NGN",
        date: usdToNgn.date,
        source: "Central Bank of Nigeria",
      });

      if (from === "USD") {
        result = usdToNgn;
      } else {
        const fromToUsd = await fetchRate(from, "USD");
        components.push({
          from,
          to: "USD",
          date: fromToUsd.date,
          source: "Frankfurter",
        });
        result = {
          rate: fromToUsd.rate * usdToNgn.rate,
          date:
            fromToUsd.date < usdToNgn.date
              ? fromToUsd.date
              : usdToNgn.date,
        };
      }

      source =
        from === "USD"
          ? "Central Bank of Nigeria"
          : "Frankfurter and Central Bank of Nigeria";
    } else if (from === "NGN") {
      const usdToNgn = await fetchRate("USD", "NGN", "CBN");
      components.push({
        from: "USD",
        to: "NGN",
        date: usdToNgn.date,
        source: "Central Bank of Nigeria",
      });
      if (to === "USD") {
        result = {
          rate: 1 / usdToNgn.rate,
          date: usdToNgn.date,
        };
      } else {
        const usdToTarget = await fetchRate("USD", to);
        components.push({
          from: "USD",
          to,
          date: usdToTarget.date,
          source: "Frankfurter",
        });
        result = {
          rate: (1 / usdToNgn.rate) * usdToTarget.rate,
          date:
            usdToNgn.date < usdToTarget.date
              ? usdToNgn.date
              : usdToTarget.date,
        };
      }

      source =
        to === "USD"
          ? "Central Bank of Nigeria"
          : "Frankfurter and Central Bank of Nigeria";
    } else {
      result = await fetchRate(from, to);
    }

    return NextResponse.json({
      rate: result.rate,
      base: from,
      target: to,
      date: result.date,
      source,
      components,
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