
import "./register-ts-resolver.mjs";

import test from "node:test";
import assert from "node:assert/strict";

const {
  isQuoteEligibleForRecommendation,
  getQuoteRecommendations,
} = await import(
  "../app/lib/providers/recommendations.ts"
);

const NOW = Date.parse("2026-12-27T20:00:00Z");

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

function timestamp(ageMs = 0) {
  return new Date(NOW - ageMs).toISOString();
}

function liveQuote(overrides = {}) {
  return {
    provider: "Wise",
    rate: 1017,
    fee: 8.72,
    recipientReceives: 1008131.76,
    deliveryTime: "1 to 2 days",
    isLive: true,
    quoteType: "live",
    updatedAt: timestamp(MINUTE),
    source: "Wise display quote",
    providerRateUpdatedAt: timestamp(MINUTE),
    retrievedAt: timestamp(),
    freshnessStatus: "fresh",
    ...overrides,
  };
}

function estimatedQuote(overrides = {}) {
  return {
    provider: "LemFi",
    rate: 967.92545,
    fee: 0,
    recipientReceives: 967925.45,
    deliveryTime: "Usually within minutes",
    isLive: false,
    quoteType: "estimated",
    updatedAt: timestamp(),
    source: "PagoSync estimate",
    calculatedAt: timestamp(),
    referenceRateUpdatedAt: timestamp(2 * HOUR),
    referenceRateRetrievedAt: timestamp(),
    referenceRateSource: "ExchangeRate-API",
    freshnessStatus: "fresh",
    ...overrides,
  };
}

function sameCurrencyQuote(overrides = {}) {
  return estimatedQuote({
    rate: 0.996,
    recipientReceives: 996,
    referenceRateUpdatedAt: null,
    referenceRateSource:
      "PagoSync same-currency conversion",
    ...overrides,
  });
}

// ==========================================
// LIVE QUOTE ELIGIBILITY
// ==========================================

test("01 - Fresh live quote is eligible", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      liveQuote(),
      NOW
    ),
    true
  );
});

test("02 - Live rate exactly five minutes old is eligible", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      liveQuote({
        providerRateUpdatedAt:
          timestamp(5 * MINUTE),
      }),
      NOW
    ),
    true
  );
});

test("03 - Live rate beyond five minutes is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      liveQuote({
        providerRateUpdatedAt:
          timestamp(5 * MINUTE + 1),
      }),
      NOW
    ),
    false
  );
});

test("04 - Missing live rate timestamp is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      liveQuote({
        providerRateUpdatedAt: undefined,
      }),
      NOW
    ),
    false
  );
});

test("05 - Invalid live rate timestamps are excluded", () => {
  for (const value of [
    null,
    "",
    "   ",
    "invalid-date",
    123,
  ]) {
    assert.equal(
      isQuoteEligibleForRecommendation(
        liveQuote({
          providerRateUpdatedAt: value,
        }),
        NOW
      ),
      false
    );
  }
});

test("06 - Future live rate timestamp is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      liveQuote({
        providerRateUpdatedAt:
          timestamp(-MINUTE),
      }),
      NOW
    ),
    false
  );
});

test("07 - Recent retrieval does not rescue stale live rate", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      liveQuote({
        providerRateUpdatedAt:
          timestamp(10 * MINUTE),
        retrievedAt: timestamp(),
      }),
      NOW
    ),
    false
  );
});

test("08 - Stored fresh status cannot override stale timestamp", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      liveQuote({
        providerRateUpdatedAt:
          timestamp(10 * MINUTE),
        freshnessStatus: "fresh",
      }),
      NOW
    ),
    false
  );
});

// ==========================================
// ESTIMATED QUOTE ELIGIBILITY
// ==========================================

test("09 - Fresh estimated reference rate is eligible", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      estimatedQuote(),
      NOW
    ),
    true
  );
});

test("10 - Reference rate exactly 24 hours old is eligible", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      estimatedQuote({
        referenceRateUpdatedAt:
          timestamp(24 * HOUR),
      }),
      NOW
    ),
    true
  );
});

test("11 - Reference rate beyond 24 hours is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      estimatedQuote({
        referenceRateUpdatedAt:
          timestamp(24 * HOUR + 1),
      }),
      NOW
    ),
    false
  );
});

test("12 - Missing reference timestamp is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      estimatedQuote({
        referenceRateUpdatedAt: undefined,
      }),
      NOW
    ),
    false
  );
});

test("13 - Invalid reference timestamps are excluded", () => {
  for (const value of [
    null,
    "",
    "   ",
    "invalid-date",
    123,
  ]) {
    assert.equal(
      isQuoteEligibleForRecommendation(
        estimatedQuote({
          referenceRateUpdatedAt: value,
        }),
        NOW
      ),
      false
    );
  }
});

test("14 - Future reference timestamp is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      estimatedQuote({
        referenceRateUpdatedAt:
          timestamp(-HOUR),
      }),
      NOW
    ),
    false
  );
});

test("15 - Recent calculation cannot rescue stale reference rate", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      estimatedQuote({
        referenceRateUpdatedAt:
          timestamp(25 * HOUR),
        calculatedAt: timestamp(),
      }),
      NOW
    ),
    false
  );
});

// ==========================================
// SAME-CURRENCY CONVERSIONS
// ==========================================

test("16 - Fresh same-currency estimate is eligible", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      sameCurrencyQuote(),
      NOW
    ),
    true
  );
});

test("17 - Same-currency calculation at 24-hour boundary is eligible", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      sameCurrencyQuote({
        calculatedAt: timestamp(24 * HOUR),
      }),
      NOW
    ),
    true
  );
});

test("18 - Old same-currency estimate is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      sameCurrencyQuote({
        calculatedAt:
          timestamp(24 * HOUR + 1),
      }),
      NOW
    ),
    false
  );
});

test("19 - Missing same-currency calculation timestamp is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      sameCurrencyQuote({
        calculatedAt: undefined,
      }),
      NOW
    ),
    false
  );
});

test("20 - Future same-currency calculation is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      sameCurrencyQuote({
        calculatedAt: timestamp(-HOUR),
      }),
      NOW
    ),
    false
  );
});

// ==========================================
// INVALID INPUT SAFEGUARDS
// ==========================================

test("21 - Invalid recipient amounts are excluded", () => {
  for (const amount of [
    0,
    -100,
    NaN,
    Infinity,
    -Infinity,
  ]) {
    assert.equal(
      isQuoteEligibleForRecommendation(
        liveQuote({
          recipientReceives: amount,
        }),
        NOW
      ),
      false
    );
  }
});

test("22 - Invalid current time is excluded", () => {
  for (const now of [
    NaN,
    Infinity,
    -Infinity,
  ]) {
    assert.equal(
      isQuoteEligibleForRecommendation(
        liveQuote(),
        now
      ),
      false
    );
  }
});

test("23 - Unsupported quote classification is excluded", () => {
  assert.equal(
    isQuoteEligibleForRecommendation(
      liveQuote({
        quoteType: "unsupported",
      }),
      NOW
    ),
    false
  );
});

// ==========================================
// RECOMMENDATION PRIORITY
// ==========================================

test("24 - Fresh live quote takes priority over higher estimate", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        recipientReceives: 900000,
      }),
      estimatedQuote({
        recipientReceives: 1100000,
      }),
    ],
    NOW
  );

  assert.equal(
    result.bestProvider.provider,
    "Wise"
  );

  assert.equal(
    result.bestEstimatedProvider.provider,
    "LemFi"
  );
});

test("25 - Fresh estimate replaces stale live recommendation", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        providerRateUpdatedAt:
          timestamp(10 * MINUTE),
      }),
      estimatedQuote(),
    ],
    NOW
  );

  assert.equal(result.bestLiveProvider, null);

  assert.equal(
    result.bestProvider.provider,
    "LemFi"
  );

  assert.equal(
    result.excludedProviderCount,
    1
  );
});

test("26 - Fresh estimate replaces unknown live rate", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        providerRateUpdatedAt: null,
      }),
      estimatedQuote(),
    ],
    NOW
  );

  assert.equal(
    result.bestProvider.provider,
    "LemFi"
  );
});

test("27 - All stale quotes produce no recommendation", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        providerRateUpdatedAt:
          timestamp(10 * MINUTE),
      }),
      estimatedQuote({
        referenceRateUpdatedAt:
          timestamp(25 * HOUR),
      }),
    ],
    NOW
  );

  assert.equal(result.bestProvider, null);
  assert.equal(result.bestLiveProvider, null);
  assert.equal(result.bestEstimatedProvider, null);
  assert.equal(result.eligibleProviders.length, 0);
  assert.equal(result.comparableProviders.length, 0);
  assert.equal(result.averageRecipientAmount, 0);
  assert.equal(result.excludedProviderCount, 2);
});

test("28 - Empty provider list produces no recommendation", () => {
  const result = getQuoteRecommendations(
    [],
    NOW
  );

  assert.equal(result.bestProvider, null);
  assert.equal(result.eligibleProviders.length, 0);
  assert.equal(result.averageRecipientAmount, 0);
  assert.equal(result.excludedProviderCount, 0);
});

test("29 - Highest eligible live recipient amount wins", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        provider: "Provider A",
        recipientReceives: 950000,
      }),
      liveQuote({
        provider: "Provider B",
        recipientReceives: 1000000,
      }),
    ],
    NOW
  );

  assert.equal(
    result.bestProvider.provider,
    "Provider B"
  );
});

test("30 - Highest eligible estimated recipient amount wins", () => {
  const result = getQuoteRecommendations(
    [
      estimatedQuote({
        provider: "Provider A",
        recipientReceives: 950000,
      }),
      estimatedQuote({
        provider: "Provider B",
        recipientReceives: 980000,
      }),
    ],
    NOW
  );

  assert.equal(
    result.bestProvider.provider,
    "Provider B"
  );
});

test("31 - Higher stale amount cannot win recommendation", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        provider: "Stale Provider",
        recipientReceives: 2000000,
        providerRateUpdatedAt:
          timestamp(10 * MINUTE),
      }),
      liveQuote({
        provider: "Fresh Provider",
        recipientReceives: 1000000,
      }),
    ],
    NOW
  );

  assert.equal(
    result.bestProvider.provider,
    "Fresh Provider"
  );
});

// ==========================================
// DETERMINISTIC TIE-BREAKING
// ==========================================

test("32 - Equal recipient amounts favor lower fee", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        provider: "Provider A",
        recipientReceives: 1000000,
        fee: 10,
      }),
      liveQuote({
        provider: "Provider B",
        recipientReceives: 1000000,
        fee: 5,
      }),
    ],
    NOW
  );

  assert.equal(
    result.bestProvider.provider,
    "Provider B"
  );
});

test("33 - Equal amounts and fees use alphabetical provider name", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        provider: "Provider B",
        recipientReceives: 1000000,
        fee: 5,
      }),
      liveQuote({
        provider: "Provider A",
        recipientReceives: 1000000,
        fee: 5,
      }),
    ],
    NOW
  );

  assert.equal(
    result.bestProvider.provider,
    "Provider A"
  );
});

test("34 - Tie-breaking is independent of input order", () => {
  const quotes = [
    estimatedQuote({
      provider: "Provider B",
      recipientReceives: 1000000,
      fee: 5,
    }),
    estimatedQuote({
      provider: "Provider A",
      recipientReceives: 1000000,
      fee: 5,
    }),
  ];

  const first = getQuoteRecommendations(
    quotes,
    NOW
  );

  const second = getQuoteRecommendations(
    [...quotes].reverse(),
    NOW
  );

  assert.equal(
    first.bestProvider.provider,
    second.bestProvider.provider
  );

  assert.equal(
    first.bestProvider.provider,
    "Provider A"
  );
});

// ==========================================
// COMPARABLE PROVIDER AVERAGES
// ==========================================

test("35 - Live average excludes estimates and stale live quotes", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote({
        provider: "Live A",
        recipientReceives: 1000000,
      }),
      liveQuote({
        provider: "Live B",
        recipientReceives: 900000,
      }),
      liveQuote({
        provider: "Stale Live",
        recipientReceives: 2000000,
        providerRateUpdatedAt:
          timestamp(10 * MINUTE),
      }),
      estimatedQuote({
        recipientReceives: 1500000,
      }),
    ],
    NOW
  );

  assert.equal(
    result.comparableProviders.length,
    2
  );

  assert.equal(
    result.averageRecipientAmount,
    950000
  );

  assert.equal(
    result.excludedProviderCount,
    1
  );
});

test("36 - Estimated average excludes stale and unknown quotes", () => {
  const result = getQuoteRecommendations(
    [
      estimatedQuote({
        provider: "Estimate A",
        recipientReceives: 1000000,
      }),
      estimatedQuote({
        provider: "Estimate B",
        recipientReceives: 900000,
      }),
      estimatedQuote({
        provider: "Stale Estimate",
        recipientReceives: 2000000,
        referenceRateUpdatedAt:
          timestamp(25 * HOUR),
      }),
      estimatedQuote({
        provider: "Unknown Estimate",
        recipientReceives: 3000000,
        referenceRateUpdatedAt: null,
      }),
    ],
    NOW
  );

  assert.equal(
    result.comparableProviders.length,
    2
  );

  assert.equal(
    result.averageRecipientAmount,
    950000
  );

  assert.equal(
    result.excludedProviderCount,
    2
  );
});

// ==========================================
// AUTOMATIC FRESHNESS TRANSITIONS
// ==========================================

test("37 - Live recommendation expires as time advances", () => {
  const quotes = [
    liveQuote({
      providerRateUpdatedAt: timestamp(),
    }),
    estimatedQuote(),
  ];

  const before = getQuoteRecommendations(
    quotes,
    NOW + 5 * MINUTE
  );

  const after = getQuoteRecommendations(
    quotes,
    NOW + 5 * MINUTE + 1
  );

  assert.equal(
    before.bestProvider.provider,
    "Wise"
  );

  assert.equal(
    after.bestProvider.provider,
    "LemFi"
  );

  assert.equal(
    after.bestLiveProvider,
    null
  );
});

test("38 - Estimated recommendation expires as time advances", () => {
  const quotes = [
    estimatedQuote({
      referenceRateUpdatedAt: timestamp(),
    }),
  ];

  const before = getQuoteRecommendations(
    quotes,
    NOW + 24 * HOUR
  );

  const after = getQuoteRecommendations(
    quotes,
    NOW + 24 * HOUR + 1
  );

  assert.equal(
    before.bestProvider.provider,
    "LemFi"
  );

  assert.equal(
    after.bestProvider,
    null
  );
});

test("39 - Recommendation engine preserves original quote data", () => {
  const quotes = [
    liveQuote(),
    estimatedQuote(),
  ];

  const original = structuredClone(quotes);

  getQuoteRecommendations(quotes, NOW);

  assert.deepEqual(quotes, original);
});

test("40 - Live and estimated category winners remain separate", () => {
  const result = getQuoteRecommendations(
    [
      liveQuote(),
      estimatedQuote(),
      estimatedQuote({
        provider: "CadRemit",
        recipientReceives: 960000,
      }),
    ],
    NOW
  );

  assert.equal(
    result.bestLiveProvider.provider,
    "Wise"
  );

  assert.equal(
    result.bestEstimatedProvider.provider,
    "LemFi"
  );

  assert.equal(
    result.bestProvider.provider,
    "Wise"
  );

  assert.equal(
    result.liveProviders.length,
    1
  );

  assert.equal(
    result.estimatedProviders.length,
    2
  );

  assert.equal(
    result.eligibleProviders.length,
    3
  );

  assert.equal(
    result.excludedProviderCount,
    0
  );
});
