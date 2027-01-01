import "./register-ts-resolver.mjs";

import {
  test,
  beforeEach,
  afterEach,
} from "node:test";

import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";

const { handleSaveComparison } = await import(
  "../app/api/comparisons/handler.ts"
);

const {
  createRecommendationToken,
  verifyRecommendationToken,
} = await import(
  "../app/lib/providers/recommendation-token.ts"
);

const ORIGINAL_SECRET =
  process.env.COMPARISON_SIGNING_SECRET;

const TEST_SECRET = "ab".repeat(32);
const USER_ID = "test-user-001";
const OTHER_USER_ID = "test-user-002";
const MINUTE = 60 * 1000;

let savedPayloads;
let consumedTokens;

beforeEach(() => {
  process.env.COMPARISON_SIGNING_SECRET =
    TEST_SECRET;

  savedPayloads = [];
  consumedTokens = new Set();
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) {
    delete process.env.COMPARISON_SIGNING_SECRET;
  } else {
    process.env.COMPARISON_SIGNING_SECRET =
      ORIGINAL_SECRET;
  }
});

function createToken({
  userId = USER_ID,
  now = Date.now(),
} = {}) {
  const timestamp =
    new Date(now).toISOString();

  return createRecommendationToken(
    {
      userId,
      amount: 1000,
      fromCurrency: "CAD",
      toCurrency: "NGN",
      referenceRate: 1000,
      quote: {
        provider: "Wise",
        rate: 1010,
        fee: 5,
        recipientReceives: 1004950,
        deliveryTime: "Within minutes",
        isLive: true,
        quoteType: "live",
        updatedAt: timestamp,
        source: "Wise display quote",
        providerRateUpdatedAt: timestamp,
        retrievedAt: timestamp,
        freshnessStatus: "fresh",
        eligibilityStatus: "live_quote_available",
        eligibilityReason:
          "A valid live provider quote was received.",
        eligibilityCheckedAt: timestamp,
      },
    },
    now
  );
}

function tamperToken(token, mutate) {
  const [encodedPayload, signature] =
    token.split(".");

  const payload = JSON.parse(
    Buffer.from(
      encodedPayload,
      "base64url"
    ).toString("utf8")
  );

  mutate(payload);

  const modifiedPayload = Buffer.from(
    JSON.stringify(payload),
    "utf8"
  ).toString("base64url");

  return `${modifiedPayload}.${signature}`;
}

async function mockSave(payload) {
  if (consumedTokens.has(payload.tokenId)) {
    return null;
  }

  consumedTokens.add(payload.tokenId);
  savedPayloads.push(payload);

  return {
    id: savedPayloads.length,
    user_id: payload.userId,
    amount: payload.amount,
    from_currency: payload.fromCurrency,
    to_currency: payload.toCurrency,
    reference_rate: payload.referenceRate,
    best_provider: payload.quote.provider,
    best_recipient_amount:
      payload.quote.recipientReceives,
  };
}

async function requestSave(
  body,
  {
    userId = USER_ID,
    save = mockSave,
    raw = false,
    resolveUser,
  } = {}
) {
  const request = new NextRequest(
    "http://localhost:3000/api/comparisons",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: raw ? body : JSON.stringify(body),
    }
  );

  const response = await handleSaveComparison(
    request,
    resolveUser ?? (async () => userId),
    save
  );

  return {
    status: response.status,
    data: await response.json(),
  };
}

test("01 - Valid recommendation is saved", async () => {
  const token = createToken();

  const { status, data } = await requestSave({
    recommendationToken: token,
  });

  assert.equal(status, 201);
  assert.equal(data.success, true);
  assert.equal(savedPayloads.length, 1);
  assert.equal(data.comparison.best_provider, "Wise");
  assert.equal(data.comparison.amount, 1000);
  assert.equal(
    data.comparison.best_recipient_amount,
    1004950
  );
});

test("02 - Unauthenticated user is rejected", async () => {
  const { status, data } = await requestSave(
    { recommendationToken: createToken() },
    { userId: null }
  );

  assert.equal(status, 401);
  assert.equal(data.success, false);
  assert.equal(savedPayloads.length, 0);
});

test("03 - Missing recommendation token is rejected", async () => {
  const { status, data } = await requestSave({});

  assert.equal(status, 400);
  assert.equal(data.success, false);
  assert.equal(savedPayloads.length, 0);
});

test("04 - Empty recommendation token is rejected", async () => {
  const { status } = await requestSave({
    recommendationToken: "",
  });

  assert.equal(status, 400);
  assert.equal(savedPayloads.length, 0);
});

test("05 - Malformed JSON is rejected", async () => {
  const { status } = await requestSave(
    "{invalid-json",
    { raw: true }
  );

  assert.equal(status, 400);
  assert.equal(savedPayloads.length, 0);
});

test("06 - Non-string token is rejected", async () => {
  const { status } = await requestSave({
    recommendationToken: 12345,
  });

  assert.equal(status, 400);
  assert.equal(savedPayloads.length, 0);
});

test("07 - Manipulated amount is rejected", async () => {
  const token = tamperToken(
    createToken(),
    (payload) => {
      payload.amount = 999999;
    }
  );

  const { status } = await requestSave({
    recommendationToken: token,
  });

  assert.equal(status, 400);
  assert.equal(savedPayloads.length, 0);
});

test("08 - Manipulated provider is rejected", async () => {
  const token = tamperToken(
    createToken(),
    (payload) => {
      payload.quote.provider = "Fake Provider";
    }
  );

  const { status } = await requestSave({
    recommendationToken: token,
  });

  assert.equal(status, 400);
  assert.equal(savedPayloads.length, 0);
});

test("09 - Manipulated recipient amount is rejected", async () => {
  const token = tamperToken(
    createToken(),
    (payload) => {
      payload.quote.recipientReceives = 999999999;
    }
  );

  const { status } = await requestSave({
    recommendationToken: token,
  });

  assert.equal(status, 400);
  assert.equal(savedPayloads.length, 0);
});

test("10 - Expired recommendation token is rejected", async () => {
  const token = createToken({
    now: Date.now() - 10 * MINUTE,
  });

  const { status } = await requestSave({
    recommendationToken: token,
  });

  assert.equal(status, 400);
  assert.equal(savedPayloads.length, 0);
});

test("11 - Cross-account token usage is rejected", async () => {
  const { status } = await requestSave(
    { recommendationToken: createToken() },
    { userId: OTHER_USER_ID }
  );

  assert.equal(status, 400);
  assert.equal(savedPayloads.length, 0);
});

test("12 - Duplicate token returns conflict", async () => {
  const token = createToken();

  const first = await requestSave({
    recommendationToken: token,
  });

  const second = await requestSave({
    recommendationToken: token,
  });

  assert.equal(first.status, 201);
  assert.equal(second.status, 409);
  assert.equal(second.data.success, false);
  assert.equal(savedPayloads.length, 1);
});

test("13 - Client financial values are ignored", async () => {
  const token = createToken();

  const { status, data } = await requestSave({
    recommendationToken: token,
    userId: OTHER_USER_ID,
    amount: 999999,
    fromCurrency: "USD",
    toCurrency: "GBP",
    referenceRate: 999,
    bestProvider: "Fake Provider",
    bestRecipientAmount: 999999999,
  });

  assert.equal(status, 201);
  assert.equal(data.comparison.user_id, USER_ID);
  assert.equal(data.comparison.amount, 1000);
  assert.equal(data.comparison.from_currency, "CAD");
  assert.equal(data.comparison.to_currency, "NGN");
  assert.equal(data.comparison.reference_rate, 1000);
  assert.equal(data.comparison.best_provider, "Wise");
  assert.equal(
    data.comparison.best_recipient_amount,
    1004950
  );
});

test("14 - Database failure returns controlled error", async () => {
  const { status, data } = await requestSave(
    { recommendationToken: createToken() },
    {
      save: async () => {
        throw new Error("Simulated database failure");
      },
    }
  );

  assert.equal(status, 500);
  assert.equal(data.success, false);
  assert.equal(
    data.error,
    "Unable to save the comparison."
  );
  assert.equal(savedPayloads.length, 0);
});

test("15 - Invalid signing configuration fails safely", async () => {
  const token = createToken();

  process.env.COMPARISON_SIGNING_SECRET =
    "invalid-secret";

  const { status, data } = await requestSave({
    recommendationToken: token,
  });

  assert.equal(status, 500);
  assert.equal(data.success, false);
  assert.equal(savedPayloads.length, 0);
});

test("16 - Authentication failure returns controlled error", async () => {
  const { status, data } = await requestSave(
    { recommendationToken: createToken() },
    {
      resolveUser: async () => {
        throw new Error("Authentication failure");
      },
    }
  );

  assert.equal(status, 500);
  assert.equal(data.success, false);
  assert.equal(savedPayloads.length, 0);
});

test("17 - Distinct valid tokens can be saved", async () => {
  const first = await requestSave({
    recommendationToken: createToken(),
  });

  const second = await requestSave({
    recommendationToken: createToken(),
  });

  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(savedPayloads.length, 2);

  assert.notEqual(
    savedPayloads[0].tokenId,
    savedPayloads[1].tokenId
  );
});

test("18 - Verified token identifier reaches persistence layer", async () => {
  const token = createToken();

  const verified = verifyRecommendationToken(
    token,
    USER_ID
  );

  assert.ok(verified);

  const { status } = await requestSave({
    recommendationToken: token,
  });

  assert.equal(status, 201);
  assert.equal(
    savedPayloads[0].tokenId,
    verified.tokenId
  );
});

test("19 - Concurrent duplicate requests with mock persistence", async () => {
  const token = createToken();

  const results = await Promise.all([
    requestSave({ recommendationToken: token }),
    requestSave({ recommendationToken: token }),
  ]);

  assert.deepEqual(
    results.map((result) => result.status).sort(),
    [201, 409]
  );

  assert.equal(savedPayloads.length, 1);
});

test("20 - Legacy comparison payload without token is rejected", async () => {
  const { status, data } = await requestSave({
    amount: 1000,
    fromCurrency: "CAD",
    toCurrency: "NGN",
    referenceRate: 1000,
    bestProvider: "Wise",
    bestRecipientAmount: 1004950,
  });

  assert.equal(status, 400);
  assert.equal(data.success, false);
  assert.equal(savedPayloads.length, 0);
});
