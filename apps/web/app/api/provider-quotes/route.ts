import { NextRequest, NextResponse } from "next/server";

import { getProviderQuotes } from "../../lib/providers";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);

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
    } = body;

    if (
      typeof fromCurrency !== "string" ||
      !/^[A-Za-z]{3}$/.test(fromCurrency.trim()) ||
      typeof toCurrency !== "string" ||
      !/^[A-Za-z]{3}$/.test(toCurrency.trim()) ||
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

    const { quotes, unavailableProviders } = await getProviderQuotes(
      fromCurrency.trim().toUpperCase(),
      toCurrency.trim().toUpperCase(),
      amount
    );

    return NextResponse.json({
      success: true,
      quotes,
      unavailableProviders,
    });
  } catch (error) {
    console.error("Provider quote engine failed:", error);

    return NextResponse.json(
      {
        success: false,
        error: "Unable to retrieve provider quotes.",
      },
      { status: 500 }
    );
  }
}