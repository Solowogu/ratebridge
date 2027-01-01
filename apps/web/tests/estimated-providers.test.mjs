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
    deliveryTime: "Instant, according to CadRemit",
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

    const expectedError = /^Error: Invalid reference exchange rate\.$/;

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

function assertCadRemitEurPricing(
  quote,
  amount,
  expectedFee
) {
  assertPricing(
    quote,
    {
      name: "CadRemit",
      multiplier: 1,
      fee: expectedFee,
      deliveryTime:
        "Instant, subject to recipient bank processing"
    },
    1,
    amount
  );

  assert.equal(quote.rate, 1);
  assert.equal(quote.freshnessStatus, "fresh");
  assert.equal(fetchCalls, 0);
}

test("CadRemit adapter generates dedicated EUR-EUR estimated pricing", async () => {
  const startedAt = Date.now();

  const quote = await getCadRemitQuote(
    "EUR", "EUR", 1000, 1
  );

  assertCadRemitEurPricing(quote, 1000, 9);
  assertCalculationTimestamp(quote, startedAt);
});

test("CadRemit adapter applies the EUR-EUR minimum fee", async () => {
  for (const amount of [3.01, 10, 100, 200, 300]) {
    const quote = await getCadRemitQuote(
      "EUR", "EUR", amount, 1
    );

    assertCadRemitEurPricing(quote, amount, 3);
  }
});

test("CadRemit adapter applies EUR-EUR percentage fees", async () => {
  for (const [amount, fee] of [
    [500, 4.5],
    [1000, 9],
    [5000, 45],
    [10000, 90]
  ]) {
    const quote = await getCadRemitQuote(
      "EUR", "EUR", amount, 1
    );

    assertCadRemitEurPricing(quote, amount, fee);
  }
});

test("CadRemit adapter rejects insufficient EUR-EUR budgets", async () => {
  for (const amount of [0.01, 1, 2, 2.99, 3]) {
    await assert.rejects(
      () => getCadRemitQuote(
        "EUR", "EUR", amount, 1
      ),
      /Fee exceeds available transfer amount/
    );
  }

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter accepts numerical EUR-EUR reference rates", async () => {
  const quote = await getCadRemitQuote(
    "EUR", "EUR", 500, 1
  );

  assertCadRemitEurPricing(quote, 500, 4.5);
});

test("CadRemit adapter accepts structured EUR-EUR reference rates", async () => {
  const startedAt = Date.now();

  const reference = createReference({
    rate: 1
  });

  const quote = await getCadRemitQuote(
    "EUR", "EUR", 1000, reference
  );

  assertCadRemitEurPricing(quote, 1000, 9);
  assertCalculationTimestamp(quote, startedAt);
});

test("CadRemit adapter requires no external EUR-EUR reference request", async () => {
  const startedAt = Date.now();

  const quote = await getCadRemitQuote(
    "EUR", "EUR", 1000
  );

  assertCadRemitEurPricing(quote, 1000, 9);
  assertCalculationTimestamp(quote, startedAt);
  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter normalizes EUR-EUR currency codes", async () => {
  const quote = await getCadRemitQuote(
    " eur ", " eur ", 1000, 1
  );

  assertCadRemitEurPricing(quote, 1000, 9);
});

test("CadRemit adapter rejects unresolved EUR-USD pricing", async () => {
  await assert.rejects(
    () => getCadRemitQuote(
      "EUR", "USD", 1000, 1.1
    ),
    /unresolved|unknown/i
  );

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter rejects unresolved EUR-NGN pricing", async () => {
  await assert.rejects(
    () => getCadRemitQuote(
      "EUR", "NGN", 1000, 1500
    ),
    /unresolved|unknown/i
  );

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter prevents EUR cross-currency pricing fallback", async () => {
  for (const [target, rate] of [
    ["USD", 1.1],
    ["NGN", 1500]
  ]) {
    for (const amount of [
      1, 100, 500, 1000, 5000, 10000
    ]) {
      await assert.rejects(
        () => getCadRemitQuote(
          "EUR", target, amount, rate
        ),
        /unresolved|unknown/i
      );

      await assert.rejects(
        () => getCadRemitQuote(
          " eur ",
          " " + target.toLowerCase() + " ",
          amount,
          createReference({ rate })
        ),
        /unresolved|unknown/i
      );
    }
  }

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter preserves existing CAD and USD pricing behaviour", async () => {
  const domestic = await getCadRemitQuote(
    "CAD", "CAD", 1000, 1
  );

  assert.equal(domestic.rate, 1);
  assert.equal(domestic.fee, 3);
  assert.equal(domestic.recipientReceives, 997);
  assert.equal(domestic.isLive, false);
  assert.equal(domestic.quoteType, "estimated");

  const nigeria = await getCadRemitQuote(
    "CAD", "NGN", 1000, 1000
  );

  assertPricing(
    nigeria,
    {
      name: "CadRemit",
      multiplier: 0.994,
      fee: 0,
      deliveryTime: "Instant, according to CadRemit"
    }
  );

  await assert.rejects(
    () => getCadRemitQuote(
      "CAD", "USD", 1000, 0.75
    ),
    /unresolved|unknown/i
  );

  await assert.rejects(
    () => getCadRemitQuote(
      "USD", "USD", 1000, 1
    ),
    /unresolved|unknown/i
  );

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter rejects conflicting NGN-NGN pricing", async () => {
  await assert.rejects(
    () => getCadRemitQuote(
      "NGN", "NGN", 100000, 1
    ),
    /Unresolved pricing evidence/
  );

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter prevents NGN-NGN legacy zero-fee fallback", async () => {
  for (const amount of [
    1, 200, 201, 1000, 10000, 100000
  ]) {
    await assert.rejects(
      () => getCadRemitQuote(
        "NGN", "NGN", amount, 1
      ),
      /Unresolved pricing evidence/
    );
  }

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter withholds disputed NGN-NGN percentage and capped fees", async () => {
  for (const amount of [
    399999, 400000, 400001,
    1000000, 3999999, 4000000,
    4000001, 10000000
  ]) {
    await assert.rejects(
      () => getCadRemitQuote(
        "NGN", "NGN", amount, 1
      ),
      /Unresolved pricing evidence/
    );
  }

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter rejects NGN-NGN structured reference pricing", async () => {
  await assert.rejects(
    () => getCadRemitQuote(
      "NGN", "NGN", 100000,
      createReference({ rate: 1 })
    ),
    /Unresolved pricing evidence/
  );

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter rejects NGN-NGN pricing without external requests", async () => {
  await assert.rejects(
    () => getCadRemitQuote(
      "NGN", "NGN", 100000
    ),
    /Unresolved pricing evidence/
  );

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter rejects unknown NGN-USD pricing", async () => {
  await assert.rejects(
    () => getCadRemitQuote(
      "NGN", "USD", 100000, 0.00065
    ),
    /Unresolved pricing evidence/
  );

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter prevents NGN-USD legacy pricing fallback", async () => {
  for (const amount of [
    1, 1000, 10000, 100000,
    1000000, 10000000
  ]) {
    await assert.rejects(
      () => getCadRemitQuote(
        "NGN", "USD", amount, 0.00065
      ),
      /Unresolved pricing evidence/
    );
  }

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter cannot resolve NGN-USD pricing with numerical reference rates", async () => {
  for (const rate of [
    0.0005, 0.00065, 0.001, 1
  ]) {
    await assert.rejects(
      () => getCadRemitQuote(
        "NGN", "USD", 100000, rate
      ),
      /Unresolved pricing evidence/
    );
  }

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter rejects NGN pricing regardless of reference freshness", async () => {
  for (const [target, rate] of [
    ["NGN", 1],
    ["USD", 0.00065]
  ]) {
    for (const reference of [
      createReference({ rate }),
      createReference({
        rate,
        updatedAt: new Date(
          Date.now() - 25 * HOUR_MS
        ).toISOString()
      }),
      createReference({
        rate,
        updatedAt: null
      }),
      createReference({
        rate,
        updatedAt: "invalid-date"
      }),
      createReference({
        rate,
        updatedAt: new Date(
          Date.now() + HOUR_MS
        ).toISOString()
      })
    ]) {
      await assert.rejects(
        () => getCadRemitQuote(
          "NGN", target, 100000, reference
        ),
        /Unresolved pricing evidence/
      );
    }
  }

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter rejects NGN-USD pricing after direct reference retrieval", async () => {
  const updatedAtUnix =
    Math.floor(Date.now() / 1000) - 3600;

  globalThis.fetch = async () => {
    fetchCalls++;

    return Response.json({
      result: "success",
      base_code: "NGN",
      target_code: "USD",
      conversion_rate: 0.00065,
      time_last_update_unix: updatedAtUnix,
      time_next_update_unix:
        updatedAtUnix + 86400
    });
  };

  await assert.rejects(
    () => getCadRemitQuote(
      "NGN", "USD", 100000
    ),
    /Unresolved pricing evidence/
  );

  assert.ok(fetchCalls <= 1);
});

test("CadRemit adapter preserves NGN pricing safeguards after normalization", async () => {
  for (const [target, rate] of [
    [" ngn ", 1],
    [" usd ", 0.00065]
  ]) {
    await assert.rejects(
      () => getCadRemitQuote(
        " ngn ", target, 100000, rate
      ),
      /Unresolved pricing evidence/
    );

    await assert.rejects(
      () => getCadRemitQuote(
        " ngn ", target, 100000,
        createReference({ rate })
      ),
      /Unresolved pricing evidence/
    );
  }

  assert.equal(fetchCalls, 0);
});

test("CadRemit adapter NGN safeguards preserve existing corridor pricing", async () => {
  const domestic = await getCadRemitQuote(
    "CAD", "CAD", 1000, 1
  );

  assert.equal(domestic.rate, 1);
  assert.equal(domestic.fee, 3);
  assert.equal(domestic.recipientReceives, 997);
  assert.equal(domestic.isLive, false);
  assert.equal(domestic.quoteType, "estimated");
  assert.equal(domestic.source, "PagoSync estimate");

  const nigeria = await getCadRemitQuote(
    "CAD", "NGN", 1000, 1000
  );

  assertPricing(
    nigeria,
    {
      name: "CadRemit",
      multiplier: 0.994,
      fee: 0,
      deliveryTime: "Instant, according to CadRemit"
    }
  );

  const europe = await getCadRemitQuote(
    "EUR", "EUR", 1000, 1
  );

  assertCadRemitEurPricing(europe, 1000, 9);

  for (const [from, to, rate] of [
    ["CAD", "USD", 0.75],
    ["USD", "USD", 1],
    ["EUR", "USD", 1.1],
    ["EUR", "NGN", 1500]
  ]) {
    await assert.rejects(
      () => getCadRemitQuote(
        from, to, 1000, rate
      ),
      /Unresolved pricing evidence/
    );
  }

  assert.equal(fetchCalls, 0);
});
