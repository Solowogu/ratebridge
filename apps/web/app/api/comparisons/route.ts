import { auth } from "../../../auth";
import { NextRequest } from "next/server";
import { sql } from "../../lib/db";

import {
  handleSaveComparison,
} from "./handler";

export async function POST(request: NextRequest) {
  return handleSaveComparison(
    request,

    async () => {
      const session = await auth();

      return session?.user?.id ?? null;
    },

    async (payload) => {
      const result = await sql`
        INSERT INTO comparisons (
          user_id,
          amount,
          from_currency,
          to_currency,
          reference_rate,
          best_provider,
          best_recipient_amount,
          recommendation_token_id
        )
        VALUES (
          ${payload.userId},
          ${payload.amount},
          ${payload.fromCurrency},
          ${payload.toCurrency},
          ${payload.referenceRate},
          ${payload.quote.provider},
          ${payload.quote.recipientReceives},
          ${payload.tokenId}
        )
        ON CONFLICT (recommendation_token_id)
        DO NOTHING
        RETURNING
          id,
          user_id,
          amount,
          from_currency,
          to_currency,
          reference_rate,
          best_provider,
          best_recipient_amount,
          created_at
      `;

      return result[0] ?? null;
    }
  );
}
