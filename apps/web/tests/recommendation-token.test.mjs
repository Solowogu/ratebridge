import "./register-ts-resolver.mjs";

import {
  test,
  beforeEach,
  afterEach,
} from "node:test";

import assert from "node:assert/strict";

const {
  createRecommendationToken,
  verifyRecommendationToken,
} = await import(
  "../app/lib/providers/recommendation-token.ts"
);

const ORIGINAL_SECRET =
  process.env.COMPARISON_SIGNING_SECRET;

const TEST_SECRET = "ab".repeat(32);
const SECOND_SECRET = "cd".repeat(32);

const NOW = Date.parse("2026-12-28T20:00:00Z");
const MINUTE = 60 * 1000;
const USER_ID = "test-user-001";

beforeEach(() => {
  process.env.COMPARISON_SIGNING_SECRET =
    TEST_SECRET;
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) {
    delete process.env.COMPARISON_SIGNING_SECRET;
  } else {
    process.env.COMPARISON_SIGNING_SECRET =
      ORIGINAL_SECRET;
  }
});

function timestamp(age = 0) {
  return new Date(NOW - age).toISOString();
}

function liveQuote(overrides = {}) {
  return {
    provider: "Wise",
    rate: 1010,
    fee: 5,
    recipientReceives: 1004950,
    deliveryTime: "Within minutes",
    isLive: true,
    quoteType: "live",
    updatedAt: timestamp(),
    source: "Wise display quote",
    providerRateUpdatedAt: timestamp(MINUTE),
    retrievedAt: timestamp(),
    freshnessStatus: "fresh",
    eligibilityStatus: "live_quote_available",
    eligibilityReason:
      "A valid live provider quote was received.",
    eligibilityCheckedAt: timestamp(),
    ...overrides,
  };
}

function tokenInput(overrides = {}) {
  return {
    userId: USER_ID,
    amount: 1000,
    fromCurrency: "CAD",
    toCurrency: "NGN",
    referenceRate: 1000,
    quote: liveQuote(),
    ...overrides,
  };
}

function createToken(overrides = {}) {
  return createRecommendationToken(
    tokenInput(overrides),
    NOW
  );
}

function verifyToken(
  token,
  userId = USER_ID,
  now = NOW
) {
  return verifyRecommendationToken(
    token,
    userId,
    now
  );
}

function tamperPayload(token, mutate) {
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

// ==========================================
// TOKEN CREATION AND VERIFICATION
// ==========================================

test("01 - Valid recommendation token is created", () => {
  const token = createToken();

  assert.equal(typeof token, "string");
  assert.equal(token.split(".").length, 2);
  assert.ok(token.length <= 8192);
});

test("02 - Valid token verifies successfully", () => {
  const payload = verifyToken(createToken());

  assert.ok(payload);
  assert.equal(payload.version, 1);
  assert.equal(
    payload.purpose,
    "pagosync-comparison"
  );
  assert.equal(payload.userId, USER_ID);
  assert.equal(payload.quote.provider, "Wise");
});

test("03 - Signed transfer data is preserved", () => {
  const payload = verifyToken(createToken());

  assert.equal(payload.amount, 1000);
  assert.equal(payload.fromCurrency, "CAD");
  assert.equal(payload.toCurrency, "NGN");
  assert.equal(payload.referenceRate, 1000);
  assert.equal(
    payload.quote.recipientReceives,
    1004950
  );
  assert.equal(payload.quote.rate, 1010);
  assert.equal(payload.quote.fee, 5);
});

test("04 - Tokens receive unique identifiers", () => {
  const first = verifyToken(createToken());
  const second = verifyToken(createToken());

  assert.ok(first.tokenId);
  assert.ok(second.tokenId);

  assert.notEqual(
    first.tokenId,
    second.tokenId
  );
});

test("05 - Token issuance timestamp is preserved", () => {
  const payload = verifyToken(createToken());

  assert.equal(payload.issuedAt, NOW);
});

test("06 - Token lifetime respects remaining quote freshness", () => {
  const payload = verifyToken(createToken());

  assert.equal(
    payload.expiresAt,
    NOW + 4 * MINUTE
  );
});

test("07 - Fresh quote permits maximum five-minute lifetime", () => {
  const token = createToken({
    quote: liveQuote({
      providerRateUpdatedAt: timestamp(),
    }),
  });

  const payload = verifyToken(token);

  assert.equal(
    payload.expiresAt,
    NOW + 5 * MINUTE
  );
});

// ==========================================
// EXPIRY AND USER BINDING
// ==========================================

test("08 - Token remains valid immediately before expiry", () => {
  const token = createToken();

  assert.ok(
    verifyToken(
      token,
      USER_ID,
      NOW + 4 * MINUTE - 1
    )
  );
});

test("09 - Token is rejected exactly at expiry", () => {
  const token = createToken();

  assert.equal(
    verifyToken(
      token,
      USER_ID,
      NOW + 4 * MINUTE
    ),
    null
  );
});

test("10 - Expired token is rejected", () => {
  const token = createToken();

  assert.equal(
    verifyToken(
      token,
      USER_ID,
      NOW + 10 * MINUTE
    ),
    null
  );
});

test("11 - Token cannot be used by another user", () => {
  assert.equal(
    verifyToken(
      createToken(),
      "different-user"
    ),
    null
  );
});

test("12 - Missing or invalid user identity is rejected", () => {
  const token = createToken();

  for (const userId of [
    null,
    "",
    "   ",
    123,
  ]) {
    assert.equal(
      verifyRecommendationToken(
        token,
        userId,
        NOW
      ),
      null
    );
  }

  assert.equal(
    verifyRecommendationToken(
      token,
      undefined,
      NOW
    ),
    null
  );
});

test("13 - Token issued in the future is rejected", () => {
  const token = createToken();

  assert.equal(
    verifyToken(
      token,
      USER_ID,
      NOW - 1
    ),
    null
  );
});

// ==========================================
// TAMPERING PROTECTION
// ==========================================

test("14 - Modified transfer amount is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.amount = 5000;
    }
  );

  assert.equal(verifyToken(token), null);
});

test("15 - Modified currency pair is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.toCurrency = "USD";
    }
  );

  assert.equal(verifyToken(token), null);
});

test("16 - Modified recommended provider is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.quote.provider = "CadRemit";
    }
  );

  assert.equal(verifyToken(token), null);
});

test("17 - Modified recipient amount is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.quote.recipientReceives = 9999999;
    }
  );

  assert.equal(verifyToken(token), null);
});

test("18 - Modified reference exchange rate is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.referenceRate = 5000;
    }
  );

  assert.equal(verifyToken(token), null);
});

test("19 - Modified expiry timestamp is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.expiresAt += 60 * MINUTE;
    }
  );

  assert.equal(verifyToken(token), null);
});

test("20 - Token signed with a different key is rejected", () => {
  const token = createToken();

  process.env.COMPARISON_SIGNING_SECRET =
    SECOND_SECRET;

  assert.equal(verifyToken(token), null);
});

// ==========================================
// MALFORMED TOKEN PROTECTION
// ==========================================

test("21 - Missing and non-string tokens are rejected", () => {
  for (const token of [
    undefined,
    null,
    "",
    "   ",
    123,
    {},
    [],
    true,
  ]) {
    assert.equal(verifyToken(token), null);
  }
});

test("22 - Incorrect token segment counts are rejected", () => {
  for (const token of [
    "payload",
    "a.b.c",
    "a.b.c.d",
    ".",
    "..",
  ]) {
    assert.equal(verifyToken(token), null);
  }
});

test("23 - Invalid payload encoding is rejected", () => {
  const [, signature] = createToken().split(".");

  for (const payload of [
    "",
    "invalid+payload",
    "invalid/payload",
    "invalid=payload",
    "invalid payload",
  ]) {
    assert.equal(
      verifyToken(`${payload}.${signature}`),
      null
    );
  }
});

test("24 - Invalid signature encoding is rejected", () => {
  const [payload] = createToken().split(".");

  for (const signature of [
    "",
    "short",
    "a".repeat(42),
    "a".repeat(44),
    "+".repeat(43),
    "/".repeat(43),
    "=".repeat(43),
  ]) {
    assert.equal(
      verifyToken(`${payload}.${signature}`),
      null
    );
  }
});

test("25 - Oversized tokens are rejected", () => {
  assert.equal(
    verifyToken("a".repeat(8193)),
    null
  );
});

test("26 - Invalid verification time is rejected", () => {
  const token = createToken();

  for (const now of [
    NaN,
    Infinity,
    -Infinity,
    -1,
    1.5,
    null,
    "invalid",
  ]) {
    assert.equal(
      verifyRecommendationToken(
        token,
        USER_ID,
        now
      ),
      null
    );
  }
});

// ==========================================
// SIGNING KEY CONFIGURATION
// ==========================================

test("27 - Missing signing secret prevents token creation", () => {
  delete process.env.COMPARISON_SIGNING_SECRET;

  assert.throws(
    () => createToken(),
    /signing secret/i
  );
});

test("28 - Invalid signing secrets prevent token creation", () => {
  for (const secret of [
    "",
    "short-secret",
    "ab".repeat(31),
    "ab".repeat(33),
    "zz".repeat(32),
  ]) {
    process.env.COMPARISON_SIGNING_SECRET =
      secret;

    assert.throws(
      () => createToken(),
      /signing secret/i
    );
  }
});

test("29 - Missing signing secret prevents verification", () => {
  const token = createToken();

  delete process.env.COMPARISON_SIGNING_SECRET;

  assert.throws(
    () => verifyToken(token),
    /signing secret/i
  );
});

// ==========================================
// TRANSFER INPUT VALIDATION
// ==========================================

test("30 - Invalid token creation user identities are rejected", () => {
  for (const userId of [
    undefined,
    null,
    "",
    "   ",
    123,
  ]) {
    assert.throws(
      () => createToken({ userId }),
      /invalid recommendation token input/i
    );
  }
});

test("31 - Invalid transfer amounts are rejected", () => {
  for (const amount of [
    0,
    -100,
    NaN,
    Infinity,
    -Infinity,
    "1000",
    null,
    undefined,
  ]) {
    assert.throws(
      () => createToken({ amount }),
      /invalid recommendation token input/i
    );
  }
});

test("32 - Invalid reference exchange rates are rejected", () => {
  for (const referenceRate of [
    0,
    -1,
    NaN,
    Infinity,
    -Infinity,
    "1000",
    null,
    undefined,
  ]) {
    assert.throws(
      () => createToken({ referenceRate }),
      /invalid recommendation token input/i
    );
  }
});

test("33 - Unsupported source currencies are rejected", () => {
  for (const fromCurrency of [
    "JPY",
    "XYZ",
    "cad",
    "",
    null,
    undefined,
    123,
  ]) {
    assert.throws(
      () => createToken({ fromCurrency }),
      /invalid recommendation token input/i
    );
  }
});

test("34 - Unsupported destination currencies are rejected", () => {
  for (const toCurrency of [
    "AUD",
    "XYZ",
    "ngn",
    "",
    null,
    undefined,
    123,
  ]) {
    assert.throws(
      () => createToken({ toCurrency }),
      /invalid recommendation token input/i
    );
  }
});

// ==========================================
// RECOMMENDATION ELIGIBILITY PROTECTION
// ==========================================

test("35 - Estimated quotes cannot receive recommendation tokens", () => {
  for (const eligibilityStatus of [
    "provisional",
    "eligible",
    "live_quote_available",
  ]) {
    const quote = liveQuote({
      quoteType: "estimated",
      isLive: false,
      eligibilityStatus,
    });

    assert.throws(
      () => createToken({ quote }),
      /invalid recommendation token input/i
    );
  }
});

test("36 - Stale live quotes cannot receive tokens", () => {
  const quote = liveQuote({
    providerRateUpdatedAt:
      timestamp(5 * MINUTE + 1),
  });

  assert.throws(
    () => createToken({ quote }),
    /invalid recommendation token input/i
  );
});

test("37 - Quote at exact freshness expiry cannot receive token", () => {
  const quote = liveQuote({
    providerRateUpdatedAt:
      timestamp(5 * MINUTE),
  });

  assert.throws(
    () => createToken({ quote }),
    /expired/i
  );
});

test("38 - Missing or future quote timestamps are rejected", () => {
  for (const providerRateUpdatedAt of [
    undefined,
    null,
    "",
    "invalid-date",
    timestamp(-MINUTE),
  ]) {
    const quote = liveQuote({
      providerRateUpdatedAt,
    });

    assert.throws(
      () => createToken({ quote }),
      /invalid recommendation token input/i
    );
  }
});

test("39 - Invalid eligibility metadata prevents token issuance", () => {
  for (const overrides of [
    { eligibilityStatus: undefined },
    { eligibilityStatus: "provisional" },
    { eligibilityStatus: "unverified" },
    { eligibilityReason: "" },
    { eligibilityCheckedAt: undefined },
    { eligibilityCheckedAt: "invalid-date" },
    { eligibilityCheckedAt: timestamp(-MINUTE) },
    { isLive: false },
  ]) {
    const quote = liveQuote(overrides);

    assert.throws(
      () => createToken({ quote }),
      /invalid recommendation token input/i
    );
  }
});

test("40 - Invalid quote financial values prevent token issuance", () => {
  for (const overrides of [
    { rate: 0 },
    { rate: NaN },
    { fee: -1 },
    { fee: Infinity },
    { recipientReceives: 0 },
    { recipientReceives: -100 },
    { recipientReceives: Infinity },
    { provider: "" },
  ]) {
    const quote = liveQuote(overrides);

    assert.throws(
      () => createToken({ quote }),
      /invalid recommendation token input/i
    );
  }
});
