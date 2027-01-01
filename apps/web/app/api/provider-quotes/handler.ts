import {
  NextRequest,
  NextResponse,
} from "next/server.js";

import {
  getProviderQuotes,
} from "../../lib/providers/engine";

import {
  isSupportedCurrency,
  SUPPORTED_CURRENCIES,
} from "../../lib/providers/route-config";

import {
  authorizeRecommendation,
} from "../../lib/providers/authorized-recommendation";

type ResolveAuthenticatedUser =
  () => Promise<string | null>;

export async function handleProviderQuotes(
  request: NextRequest,
  resolveAuthenticatedUser: ResolveAuthenticatedUser
) {
  try {
    const body = await request.json().catch(
      () => null
    );

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid JSON request body.",
        },
        { status: 400 }
      );
    }

    const {
      fromCurrency,
      toCurrency,
      amount,
      referenceRateToken,
    } = body;

    if (
      typeof fromCurrency !== "string" ||
      !/^[A-Za-z]{3}$/.test(
        fromCurrency.trim()
      ) ||
      typeof toCurrency !== "string" ||
      !/^[A-Za-z]{3}$/.test(
        toCurrency.trim()
      ) ||
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Please provide valid fromCurrency, toCurrency, and amount.",
        },
        { status: 400 }
      );
    }

    const from =
      fromCurrency.trim().toUpperCase();

    const to =
      toCurrency.trim().toUpperCase();

    if (
      !isSupportedCurrency(from) ||
      !isSupportedCurrency(to)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Unsupported currency selection.",
          supportedCurrencies:
            SUPPORTED_CURRENCIES,
        },
        { status: 400 }
      );
    }

    let userId: string | null = null;
    let authenticationFailed = false;

    try {
      const authenticatedUser =
        await resolveAuthenticatedUser();

      if (
        typeof authenticatedUser === "string" &&
        authenticatedUser.trim().length > 0
      ) {
        userId = authenticatedUser;
      }
    } catch {
      authenticationFailed = true;

      console.error(
        "Provider quote authentication failed."
      );
    }

    const {
      quotes,
      unavailableProviders,
      excludedProviders,
    } = await getProviderQuotes(
      from,
      to,
      amount
    );

    const authorization =
      authenticationFailed
        ? {
            recommendationToken: null,
            recommendationStatus:
              "authorization_unavailable" as const,
          }
        : authorizeRecommendation({
            userId,
            amount,
            fromCurrency: from,
            toCurrency: to,
            referenceRateToken,
            quotes,
          });

    return NextResponse.json(
      {
        success: true,
        quotes,
        unavailableProviders,
        excludedProviders,
        ...authorization,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch {
    console.error(
      "Provider quote request failed."
    );

    return NextResponse.json(
      {
        success: false,
        error: "Unable to retrieve provider quotes.",
      },
      { status: 500 }
    );
  }
}
