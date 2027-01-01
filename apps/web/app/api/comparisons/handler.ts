import {
  NextRequest,
  NextResponse,
} from "next/server.js";

import {
  verifyRecommendationToken,
  type RecommendationTokenPayload,
} from "../../lib/providers/recommendation-token";

type ResolveAuthenticatedUser =
  () => Promise<string | null>;

type SaveVerifiedComparison =
  (
    payload: RecommendationTokenPayload
  ) => Promise<unknown | null>;

export async function handleSaveComparison(
  request: NextRequest,
  resolveAuthenticatedUser: ResolveAuthenticatedUser,
  saveVerifiedComparison: SaveVerifiedComparison
) {
  try {
    const userId = await resolveAuthenticatedUser();

    if (
      typeof userId !== "string" ||
      userId.trim().length === 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "You must be logged in to save comparison history.",
        },
        { status: 401 }
      );
    }

    const body = await request.json().catch(
      () => null
    );

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      typeof body.recommendationToken !== "string" ||
      body.recommendationToken.length === 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "A valid recommendation token is required.",
        },
        { status: 400 }
      );
    }

    const payload = verifyRecommendationToken(
      body.recommendationToken,
      userId
    );

    if (!payload) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid or expired recommendation token.",
        },
        { status: 400 }
      );
    }

    const comparison =
      await saveVerifiedComparison(payload);

    if (comparison === null) {
      return NextResponse.json(
        {
          success: false,
          error: "This recommendation has already been saved.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        comparison,
      },
      { status: 201 }
    );
  } catch {
    console.error(
      "Failed to save verified comparison."
    );

    return NextResponse.json(
      {
        success: false,
        error: "Unable to save the comparison.",
      },
      { status: 500 }
    );
  }
}
