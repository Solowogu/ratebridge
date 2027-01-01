import "./register-ts-resolver.mjs";

import {
  test,
  beforeEach,
  afterEach,
} from "node:test";

import assert from "node:assert/strict";

const {
  createReferenceRateToken,
  verifyReferenceRateToken,
  REFERENCE_RATE_TOKEN_MAX_AGE_MS,
} = await import(
  "../app/lib/providers/reference-rate-token.ts"
);

const ORIGINAL_SECRET =
  process.env.COMPARISON_SIGNING_SECRET;

const TEST_SECRET = "ab".repeat(32);
const SECOND_SECRET = "cd".repeat(32);

const NOW = Date.parse("2026-12-28T20:00:00Z");
const MINUTE = 60 * 1000;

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

function snapshot(overrides = {}) {
  return {
    fromCurrency: "CAD",
    toCurrency: "NGN",
    rate: 1000,
    date: "2026-12-28",
    source:
      "Frankfurter and Central Bank of Nigeria",
    historicalFallback: false,
    ...overrides,
  };
}

function createToken(overrides = {}) {
  return createReferenceRateToken(
    snapshot(overrides),
    NOW
  );
}

function verifyToken(
  token,
  from = "CAD",
  to = "NGN",
  now = NOW
) {
  return verifyReferenceRateToken(
    token,
    from,
    to,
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

test("01 - Valid reference-rate token is created", () => {
  const token = createToken();

  assert.equal(typeof token, "string");
  assert.equal(token.split(".").length, 2);
  assert.ok(token.length <= 4096);
});

test("02 - Valid reference-rate token verifies", () => {
  const payload = verifyToken(createToken());

  assert.ok(payload);
  assert.equal(payload.version, 1);
  assert.equal(
    payload.purpose,
    "pagosync-reference-rate"
  );
});

test("03 - Signed currency pair and rate are preserved", () => {
  const payload = verifyToken(createToken());

  assert.equal(payload.fromCurrency, "CAD");
  assert.equal(payload.toCurrency, "NGN");
  assert.equal(payload.rate, 1000);
});

test("04 - Publication date and source are preserved", () => {
  const payload = verifyToken(createToken());

  assert.equal(payload.date, "2026-12-28");
  assert.equal(
    payload.source,
    "Frankfurter and Central Bank of Nigeria"
  );
});

test("05 - Historical fallback status is preserved", () => {
  const token = createToken({
    historicalFallback: true,
    date: "2026-12-24",
  });

  const payload = verifyToken(token);

  assert.ok(payload);
  assert.equal(payload.historicalFallback, true);
  assert.equal(payload.date, "2026-12-24");
});

test("06 - Token issuance time is preserved", () => {
  const payload = verifyToken(createToken());

  assert.equal(payload.issuedAt, NOW);
});

test("07 - Token lifetime is exactly five minutes", () => {
  const payload = verifyToken(createToken());

  assert.equal(
    REFERENCE_RATE_TOKEN_MAX_AGE_MS,
    5 * MINUTE
  );

  assert.equal(
    payload.expiresAt,
    NOW + 5 * MINUTE
  );
});

// ==========================================
// EXPIRY AND CURRENCY PAIR PROTECTION
// ==========================================

test("08 - Token remains valid immediately before expiry", () => {
  const token = createToken();

  assert.ok(
    verifyToken(
      token,
      "CAD",
      "NGN",
      NOW + 5 * MINUTE - 1
    )
  );
});

test("09 - Token is rejected exactly at expiry", () => {
  const token = createToken();

  assert.equal(
    verifyToken(
      token,
      "CAD",
      "NGN",
      NOW + 5 * MINUTE
    ),
    null
  );
});

test("10 - Expired reference-rate token is rejected", () => {
  assert.equal(
    verifyToken(
      createToken(),
      "CAD",
      "NGN",
      NOW + 10 * MINUTE
    ),
    null
  );
});

test("11 - Token issued in the future is rejected", () => {
  assert.equal(
    verifyToken(
      createToken(),
      "CAD",
      "NGN",
      NOW - 1
    ),
    null
  );
});

test("12 - Incorrect source currency is rejected", () => {
  assert.equal(
    verifyToken(
      createToken(),
      "USD",
      "NGN"
    ),
    null
  );
});

test("13 - Incorrect destination currency is rejected", () => {
  assert.equal(
    verifyToken(
      createToken(),
      "CAD",
      "USD"
    ),
    null
  );
});

// ==========================================
// TAMPERING AND SIGNATURE PROTECTION
// ==========================================

test("14 - Modified reference rate is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.rate = 5000;
    }
  );

  assert.equal(verifyToken(token), null);
});

test("15 - Modified currency pair is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.fromCurrency = "USD";
    }
  );

  assert.equal(
    verifyToken(token, "USD", "NGN"),
    null
  );
});

test("16 - Modified publication date is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.date = "2026-12-27";
    }
  );

  assert.equal(verifyToken(token), null);
});

test("17 - Modified reference source is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.source = "Unverified source";
    }
  );

  assert.equal(verifyToken(token), null);
});

test("18 - Modified historical fallback status is rejected", () => {
  const token = tamperPayload(
    createToken(),
    (payload) => {
      payload.historicalFallback = true;
    }
  );

  assert.equal(verifyToken(token), null);
});

test("19 - Modified token expiry is rejected", () => {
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
    verifyToken("a".repeat(4097)),
    null
  );
});

// ==========================================
// SIGNING KEY CONFIGURATION
// ==========================================

test("26 - Missing signing secret prevents creation", () => {
  delete process.env.COMPARISON_SIGNING_SECRET;

  assert.throws(
    () => createToken(),
    /signing secret/i
  );
});

test("27 - Invalid signing secrets prevent creation", () => {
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

test("28 - Missing signing secret prevents verification", () => {
  const token = createToken();

  delete process.env.COMPARISON_SIGNING_SECRET;

  assert.throws(
    () => verifyToken(token),
    /signing secret/i
  );
});

// ==========================================
// SNAPSHOT INPUT VALIDATION
// ==========================================

test("29 - Invalid reference rates are rejected", () => {
  for (const rate of [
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
      () => createToken({ rate }),
      /invalid reference-rate snapshot/i
    );
  }
});

test("30 - Unsupported currencies are rejected", () => {
  for (const currency of [
    "JPY",
    "XYZ",
    "cad",
    "",
    null,
    undefined,
    123,
  ]) {
    assert.throws(
      () => createToken({
        fromCurrency: currency,
      }),
      /invalid reference-rate snapshot/i
    );

    assert.throws(
      () => createToken({
        toCurrency: currency,
      }),
      /invalid reference-rate snapshot/i
    );
  }
});

test("31 - Invalid publication dates are rejected", () => {
  for (const date of [
    "",
    null,
    undefined,
    "invalid-date",
    "2026-02-30",
    "2026-13-01",
    "2026-12-00",
    "2026-2-01",
    "2026-12-28T00:00:00Z",
  ]) {
    assert.throws(
      () => createToken({ date }),
      /invalid reference-rate snapshot/i
    );
  }
});

test("32 - Future publication dates are rejected", () => {
  assert.throws(
    () => createToken({
      date: "2026-12-29",
    }),
    /invalid reference-rate snapshot/i
  );
});

test("33 - Invalid reference sources are rejected", () => {
  for (const source of [
    "",
    "   ",
    null,
    undefined,
    123,
    "a".repeat(201),
  ]) {
    assert.throws(
      () => createToken({ source }),
      /invalid reference-rate snapshot/i
    );
  }
});

test("34 - Invalid historical fallback flags are rejected", () => {
  for (const historicalFallback of [
    undefined,
    null,
    0,
    1,
    "true",
    "false",
    {},
  ]) {
    assert.throws(
      () => createToken({
        historicalFallback,
      }),
      /invalid reference-rate snapshot/i
    );
  }
});

// ==========================================
// SAME-CURRENCY CONVERSION
// ==========================================

test("35 - Same-currency rate of one is accepted", () => {
  const token = createToken({
    fromCurrency: "CAD",
    toCurrency: "CAD",
    rate: 1,
    source: "Same currency",
  });

  const payload = verifyToken(
    token,
    "CAD",
    "CAD"
  );

  assert.ok(payload);
  assert.equal(payload.rate, 1);
});

test("36 - Incorrect same-currency rates are rejected", () => {
  for (const rate of [
    0.99,
    1.01,
    2,
    1000,
  ]) {
    assert.throws(
      () => createToken({
        fromCurrency: "CAD",
        toCurrency: "CAD",
        rate,
      }),
      /invalid reference-rate snapshot/i
    );
  }
});

// ==========================================
// TIME AND SNAPSHOT VALIDITY
// ==========================================

test("37 - Invalid issuance and verification times are rejected", () => {
  const token = createToken();

  for (const now of [
    NaN,
    Infinity,
    -Infinity,
    -1,
    1.5,
    null,
    "invalid",
    Number.MAX_SAFE_INTEGER,
  ]) {
    assert.throws(
      () => createReferenceRateToken(
        snapshot(),
        now
      ),
      /invalid reference-rate snapshot/i
    );

    assert.equal(
      verifyToken(
        token,
        "CAD",
        "NGN",
        now
      ),
      null
    );
  }
});

test("38 - Historical publication date does not change token lifetime", () => {
  const token = createToken({
    date: "2026-12-20",
    historicalFallback: true,
  });

  const payload = verifyToken(token);

  assert.ok(payload);
  assert.equal(payload.date, "2026-12-20");
  assert.equal(
    payload.expiresAt,
    NOW + 5 * MINUTE
  );
});

// ==========================================
// CROSS-TOKEN PURPOSE ISOLATION
// ==========================================

const {
  createRecommendationToken,
  verifyRecommendationToken,
} = await import(
  "../app/lib/providers/recommendation-token.ts"
);

test("39 - Reference-rate token cannot authorize a saved recommendation", () => {
  const token = createToken();

  assert.equal(
    verifyRecommendationToken(
      token,
      "test-user-001",
      NOW
    ),
    null
  );
});

test("40 - Recommendation token cannot serve as a reference-rate snapshot", () => {
  const timestamp =
    new Date(NOW).toISOString();

  const token = createRecommendationToken(
    {
      userId: "test-user-001",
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
    NOW
  );

  assert.ok(
    verifyRecommendationToken(
      token,
      "test-user-001",
      NOW
    )
  );

  assert.equal(
    verifyToken(token),
    null
  );
});
