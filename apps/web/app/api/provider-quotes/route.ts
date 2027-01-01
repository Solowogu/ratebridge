import type { NextRequest } from "next/server.js";

import {
  handleProviderQuotes,
} from "./handler";

async function resolveAuthenticatedUser(): Promise<string | null> {
  const { auth } = await import(
    "../../../auth"
  );

  const session = await auth();

  const userId = session?.user?.id;

  if (
    typeof userId !== "string" ||
    userId.trim().length === 0
  ) {
    return null;
  }

  return userId;
}

export async function POST(
  request: NextRequest
) {
  return handleProviderQuotes(
    request,
    resolveAuthenticatedUser
  );
}
