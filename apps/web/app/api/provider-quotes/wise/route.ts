import { NextRequest, NextResponse } from "next/server";

import { getWiseQuote } from "../../../lib/providers";
import { validateProviderQuote } from "../../../lib/providers/validation";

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

    const rawQuote = await getWiseQuote(
      fromCurrency.trim().toUpperCase(),
      toCurrency.trim().toUpperCase(),
      amount
    );

    const quote = validateProviderQuote(rawQuote, "Wise", "live");

    return NextResponse.json({
      success: true,
      quote,
    });
  } catch (error) {
    console.error("Wise provider API:", error);

    return NextResponse.json(
      {
        success: false,
        error: "Unable to retrieve Wise quote.",
      },
      { status: 500 }
    );
  }
}