import "./register-ts-resolver.mjs";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const { getCadRemitQuote } = await import(
  "../app/lib/providers/cadremit.ts"
);

const { getCurrencyFairQuote } = await import(
  "../app/lib/providers/currencyfair.ts"
);

const { getLemFiQuote } = await import(
  "../app/lib/providers/lemfi.ts"
);

const { getMoneyGramQuote } = await import(
  "../app/lib/providers/moneygram.ts"
);

const { getRemitlyQuote } = await import(
  "../app/lib/providers/remitly.ts"
);

const { getWesternUnionQuote } = await import(
  "../app/lib/providers/westernunion.ts"
);

const { getWorldRemitQuote } = await import(
  "../app/lib/providers/worldremit.ts"
);

const { getXEQuote } = await import(
  "../app/lib/providers/xe.ts"
);

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.EXCHANGE_RATE_API_KEY;

const FROM_CURRENCY = "CAD";
const TO_CURRENCY = "NGN";
const AMOUNT = 1000;
const REFERENCE_RATE = 1000;
const HOUR_MS = 60 * 60 * 1000;

let fetchCalls;

const providers = [
  {
    name: "CadRemit",
    errorName: "CadRemit",
    getQuote: getCadRemitQuote,
    multiplier: 0.994,
    fee: 0,
    deliveryTime: "Instant to 2 days",
  },
  {
    name: "CurrencyFair",
    errorName: "CurrencyFair",
    getQuote: getCurrencyFairQuote,
    multiplier: 0.989,
    fee: 4,
    deliveryTime: "1 to 3 business days",
  },
  {
    name: "LemFi",
    errorName: "LemFi",
    getQuote: getLemFiQuote,
    multiplier: 0.996,
    fee: 0,
    deliveryTime: "Usually within minutes",
  },
  {
    name: "MoneyGram",
    errorName: "MoneyGram",
    getQuote: getMoneyGramQuote,
    multiplier: 0.982,
    fee: 4.99,
    deliveryTime: "Minutes to 2 days",
  },
  {
    name: "Remitly",
    errorName: "Remitly",
    getQuote: getRemitlyQuote,
    multiplier: 0.99,
    fee: 3.99,
    deliveryTime: "Minutes to 2 days",
  },
  {
    name: "Western Union",
    errorName: "Western Union",
    getQuote: getWesternUnionQuote,
    multiplier: 0.98,
    fee: 0,
    deliveryTime: "Minutes to 3 days",
  },
  {
    name: "WorldRemit",
    errorName: "WorldRemit",
    getQuote: getWorldRemitQuote,
    multiplier: 0.988,
    fee: 3.49,
    deliveryTime: "Minutes to 2 days",
  },
  {
    name: "Xe Money Transfer",
    errorName: "XE",
    getQuote: getXEQuote,
    multiplier: 0.991,
    fee: 2.99,
    deliveryTime: "1 to 3 business days",
  },
];

beforeEach(() => {
  fetchCalls = 0;

  process.env.EXCHANGE_RATE_API_KEY = "test-api-key";

  globalThis.fetch = async () => {
    fetchCalls++;
    throw new Error("Unexpected external API request.");
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;

  if (originalApiKey === undefined) {
    delete process.env.EXCHANGE_RATE_API_KEY;
  } else {
    process.env.EXCHANGE_RATE_API_KEY = originalApiKey;
  }
});

function createReference(overrides = {}) {
  const now = Date.now();

  return {
    rate: REFERENCE_RATE,
    source: "ExchangeRate-API",
    updatedAt: new Date(now - HOUR_MS).toISOString(),
    retrievedAt: new Date(now).toISOString(),
    nextUpdateAt: new Date(
      now + 23 * HOUR_MS
    ).toISOString(),
    ...overrides,
  };
}

function assertPricing(
  quote,
  provider,
  referenceRate = REFERENCE_RATE,
  amount = AMOUNT
) {
  const expectedRate =
    referenceRate * provider.multiplier;

  const expectedRecipientReceives =
    Math.max(amount - provider.fee, 0) * expectedRate;

  assert.equal(quote.provider, provider.name);

  assert.ok(
    Math.abs(quote.rate - expectedRate) < 0.000001,
    "Unexpected estimated exchange rate."
  );

  assert.equal(quote.fee, provider.fee);

  assert.ok(
    Math.abs(
      quote.recipientReceives - expectedRecipientReceives
    ) < 0.000001,
    "Unexpected recipient amount."
  );

  assert.equal(
    quote.deliveryTime,
    provider.deliveryTime
  );

  assert.equal(quote.isLive, false);
  assert.equal(quote.quoteType, "estimated");
  assert.equal(quote.source, "PagoSync estimate");
}

function assertCalculationTimestamp(quote, startedAt) {
  assert.equal(typeof quote.calculatedAt, "string");

  const calculatedAt = Date.parse(quote.calculatedAt);

  assert.ok(Number.isFinite(calculatedAt));
  assert.ok(calculatedAt >= startedAt);
  assert.ok(calculatedAt <= Date.now());

  assert.equal(
    quote.updatedAt,
    quote.calculatedAt
  );
}

function assertReferenceMetadata(quote, reference) {
  assert.equal(
    quote.referenceRateUpdatedAt,
    reference.updatedAt
  );

  assert.equal(
    quote.referenceRateRetrievedAt,
    reference.retrievedAt
  );

  assert.equal(
    quote.referenceRateSource,
    reference.source
  );
}

for (const provider of providers) {
  const { name, errorName, getQuote } = provider;

  // Test 1: Fresh reference-rate metadata.

  test(`${name} preserves fresh reference-rate metadata`, async () => {
    const startedAt = Date.now();
    const reference = createReference();

    const quote = await getQuote(
      FROM_CURRENCY,
      TO_CURRENCY,
      AMOUNT,
      reference
    );

    assertPricing(quote, provider);
    assertReferenceMetadata(quote, reference);
    assertCalculationTimestamp(quote, startedAt);

    assert.equal(quote.freshnessStatus, "fresh");
    assert.equal(fetchCalls, 0);
  });

  // Test 2: Stale reference-rate metadata.

  test(`${name} identifies stale reference-rate metadata`, async () => {
    const startedAt = Date.now();

    const reference = createReference({
      updatedAt: new Date(
        startedAt - 25 * HOUR_MS
      ).toISOString(),
      nextUpdateAt: null,
    });

    const quote = await getQuote(
      FROM_CURRENCY,
      TO_CURRENCY,
      AMOUNT,
      reference
    );

    assertPricing(quote, provider);
    assertReferenceMetadata(quote, reference);
    assertCalculationTimestamp(quote, startedAt);

    assert.equal(quote.freshnessStatus, "stale");
    assert.equal(fetchCalls, 0);
  });

  // Test 3: Invalid reference-rate timestamps.

  test(`${name} handles invalid reference-rate timestamps`, async () => {
    const startedAt = Date.now();

    for (const timestamp of [
      "",
      "   ",
      "invalid-date",
    ]) {
      const reference = createReference({
        updatedAt: timestamp,
        nextUpdateAt: null,
      });

      const quote = await getQuote(
        FROM_CURRENCY,
        TO_CURRENCY,
        AMOUNT,
        reference
      );

      assertPricing(quote, provider);
      assertCalculationTimestamp(quote, startedAt);

      assert.equal(quote.freshnessStatus, "unknown");
    }

    assert.equal(fetchCalls, 0);
  });

  // Test 4: Future reference-rate timestamps.

  test(`${name} handles future reference-rate timestamps`, async () => {
    const startedAt = Date.now();

    const reference = createReference({
      updatedAt: new Date(
        startedAt + HOUR_MS
      ).toISOString(),
      nextUpdateAt: null,
    });

    const quote = await getQuote(
      FROM_CURRENCY,
      TO_CURRENCY,
      AMOUNT,
      reference
    );

    assertPricing(quote, provider);
    assertCalculationTimestamp(quote, startedAt);

    assert.equal(quote.freshnessStatus, "unknown");
    assert.equal(fetchCalls, 0);
  });

  // Test 5: Legacy numerical compatibility.

  test(`${name} preserves legacy numerical reference-rate compatibility`, async () => {
    const startedAt = Date.now();

    const quote = await getQuote(
      FROM_CURRENCY,
      TO_CURRENCY,
      AMOUNT,
      REFERENCE_RATE
    );

    assertPricing(quote, provider);
    assertCalculationTimestamp(quote, startedAt);

    assert.equal(quote.referenceRateUpdatedAt, null);

    assert.equal(
      quote.referenceRateRetrievedAt,
      undefined
    );

    assert.equal(
      quote.referenceRateSource,
      undefined
    );

    assert.equal(quote.freshnessStatus, "unknown");
    assert.equal(fetchCalls, 0);
  });

  // Test 6: Direct reference-rate retrieval.

  test(`${name} retrieves reference-rate metadata directly`, async () => {
    const startedAt = Date.now();

    const updatedAtUnix =
      Math.floor(startedAt / 1000) - 60 * 60;

    const nextUpdateAtUnix =
      updatedAtUnix + 24 * 60 * 60;

    globalThis.fetch = async () => {
      fetchCalls++;

      return Response.json({
        result: "success",
        base_code: FROM_CURRENCY,
        target_code: TO_CURRENCY,
        conversion_rate: REFERENCE_RATE,
        time_last_update_unix: updatedAtUnix,
        time_next_update_unix: nextUpdateAtUnix,
      });
    };

    const quote = await getQuote(
      FROM_CURRENCY,
      TO_CURRENCY,
      AMOUNT
    );

    assertPricing(quote, provider);
    assertCalculationTimestamp(quote, startedAt);

    assert.equal(
      quote.referenceRateUpdatedAt,
      new Date(updatedAtUnix * 1000).toISOString()
    );

    assert.equal(
      quote.referenceRateSource,
      "ExchangeRate-API"
    );

    const retrievedAt = Date.parse(
      quote.referenceRateRetrievedAt
    );

    assert.ok(Number.isFinite(retrievedAt));
    assert.ok(retrievedAt >= startedAt);
    assert.ok(retrievedAt <= Date.now());

    assert.ok(
      retrievedAt <= Date.parse(quote.calculatedAt)
    );

    assert.equal(quote.freshnessStatus, "fresh");
    assert.equal(fetchCalls, 1);
  });

  // Test 7: Invalid reference rates.

  test(`${name} rejects invalid reference rates`, async () => {
    const invalidRates = [
      0,
      -1000,
      NaN,
      Infinity,
      -Infinity,
    ];

    const expectedError = new RegExp(
      `Invalid ${errorName} reference exchange rate`
    );

    for (const rate of invalidRates) {
      await assert.rejects(
        () =>
          getQuote(
            FROM_CURRENCY,
            TO_CURRENCY,
            AMOUNT,
            rate
          ),
        expectedError
      );

      const reference = createReference({ rate });

      await assert.rejects(
        () =>
          getQuote(
            FROM_CURRENCY,
            TO_CURRENCY,
            AMOUNT,
            reference
          ),
        expectedError
      );
    }

    assert.equal(fetchCalls, 0);
  });

  // Test 8: Missing reference-rate timestamps.

  test(`${name} handles missing reference-rate timestamps`, async () => {
    const startedAt = Date.now();

    const reference = createReference({
      updatedAt: null,
      nextUpdateAt: null,
    });

    const quote = await getQuote(
      FROM_CURRENCY,
      TO_CURRENCY,
      AMOUNT,
      reference
    );

    assertPricing(quote, provider);
    assertReferenceMetadata(quote, reference);
    assertCalculationTimestamp(quote, startedAt);

    assert.equal(quote.freshnessStatus, "unknown");
    assert.equal(fetchCalls, 0);
  });
}