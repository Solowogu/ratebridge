import "./register-ts-resolver.mjs";

import test from "node:test";
import assert from "node:assert/strict";

const { getEstimatedQuote } = await import(
  "../app/lib/providers/estimated-quote.ts"
);

const providers = [
  ["Remitly", 0.99, 3.99],
  ["Western Union", 0.98, 0],
  ["WorldRemit", 0.988, 3.49],
  ["Xe Money Transfer", 0.991, 2.99],
  ["MoneyGram", 0.982, 4.99],
  ["CurrencyFair", 0.989, 4],
  ["LemFi", 0.996, 0],
  ["CadRemit", 0.994, 0]
];

function reference(age = 0) {
  return {
    rate: 1000,
    source: "Synthetic reference rate",
    updatedAt: new Date(
      Date.now() - age
    ).toISOString(),
    retrievedAt: new Date().toISOString(),
    nextUpdateAt: null
  };
}

function close(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 0.000001,
    "Expected " + expected + ", received " + actual
  );
}

for (const [provider, multiplier, fee] of providers) {
  test(provider + " preserves cross-currency pricing", async () => {
    const quote = await getEstimatedQuote(
      provider, "CAD", "NGN", 1000, reference()
    );

    close(quote.rate, 1000 * multiplier);
    close(quote.fee, fee);
    close(
      quote.recipientReceives,
      (1000 - fee) * 1000 * multiplier
    );

    assert.equal(quote.provider, provider);
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(quote.source, "PagoSync estimate");
  });

  test(provider + " uses rate one for same-currency estimates", async () => {
    const quote = await getEstimatedQuote(
      provider, "CAD", "CAD", 1000, 1
    );

    const expectedFee =
      provider === "CadRemit" ? 3 : fee;

    assert.equal(quote.rate, 1);
    close(quote.fee, expectedFee);
    close(quote.recipientReceives, 1000 - expectedFee);
    assert.equal(quote.freshnessStatus, "fresh");
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
  });
}

test("preserves fresh reference metadata", async () => {
  const ref = reference();

  const quote = await getEstimatedQuote(
    "Remitly", "CAD", "NGN", 1000, ref
  );

  assert.equal(quote.freshnessStatus, "fresh");
  assert.equal(
    quote.referenceRateUpdatedAt,
    ref.updatedAt
  );
  assert.equal(
    quote.referenceRateRetrievedAt,
    ref.retrievedAt
  );
  assert.equal(
    quote.referenceRateSource,
    ref.source
  );
});

test("identifies stale reference metadata", async () => {
  const quote = await getEstimatedQuote(
    "Remitly", "CAD", "NGN", 1000,
    reference(25 * 60 * 60 * 1000)
  );

  assert.equal(quote.freshnessStatus, "stale");
});

test("handles missing reference timestamps", async () => {
  const quote = await getEstimatedQuote(
    "Remitly", "CAD", "NGN", 1000,
    { ...reference(), updatedAt: null }
  );

  assert.equal(quote.freshnessStatus, "unknown");
});

test("handles invalid reference timestamps", async () => {
  const quote = await getEstimatedQuote(
    "Remitly", "CAD", "NGN", 1000,
    { ...reference(), updatedAt: "invalid" }
  );

  assert.equal(quote.freshnessStatus, "unknown");
});

test("handles future reference timestamps", async () => {
  const quote = await getEstimatedQuote(
    "Remitly", "CAD", "NGN", 1000,
    reference(-3600000)
  );

  assert.equal(quote.freshnessStatus, "unknown");
});

test("preserves numerical reference compatibility", async () => {
  const quote = await getEstimatedQuote(
    "Remitly", "CAD", "NGN", 1000, 1000
  );

  close(quote.rate, 990);
  assert.equal(quote.referenceRateUpdatedAt, null);
  assert.equal(quote.freshnessStatus, "unknown");
});

test("normalizes currency codes", async () => {
  const quote = await getEstimatedQuote(
    "Remitly", " cad ", " ngn ", 1000, 1000
  );

  close(quote.rate, 990);
});

test("rejects unknown providers", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "Unknown Provider", "CAD", "NGN", 1000, 1000
    ),
    /pricing unavailable/
  );
});

test("keeps Wise outside estimated pricing", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "Wise", "CAD", "NGN", 1000, 1000
    ),
    /pricing unavailable/
  );
});

test("rejects invalid provider identities", async () => {
  for (const provider of ["", " ", null, 123]) {
    await assert.rejects(
      getEstimatedQuote(
        provider, "CAD", "NGN", 1000, 1000
      ),
      /Invalid estimated quote request/
    );
  }
});

test("rejects unsupported source currencies", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "Remitly", "JPY", "NGN", 1000, 1000
    ),
    /Invalid estimated quote request/
  );
});

test("rejects unsupported target currencies", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "Remitly", "CAD", "AUD", 1000, 1000
    ),
    /Invalid estimated quote request/
  );
});

test("rejects non-string currency inputs", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "Remitly", null, "NGN", 1000, 1000
    ),
    /Invalid estimated quote request/
  );
});

test("rejects invalid transfer amounts", async () => {
  for (const amount of [
    0, -1, NaN, Infinity, "1000"
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "Remitly", "CAD", "NGN", amount, 1000
      ),
      /Invalid estimated quote request/
    );
  }
});

test("rejects invalid numerical reference rates", async () => {
  for (const rate of [0, -1, NaN, Infinity]) {
    await assert.rejects(
      getEstimatedQuote(
        "Remitly", "CAD", "NGN", 1000, rate
      ),
      /Invalid reference exchange rate/
    );
  }
});

test("rejects invalid structured reference rates", async () => {
  for (const rate of [0, -1, NaN, Infinity, "1000"]) {
    await assert.rejects(
      getEstimatedQuote(
        "Remitly", "CAD", "NGN", 1000,
        { ...reference(), rate }
      ),
      /Invalid reference exchange rate/
    );
  }
});

test("rejects transfers equal to the fee", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "Remitly", "CAD", "NGN", 3.99, 1000
    ),
    /Fee exceeds available transfer amount/
  );
});

test("rejects transfers below the fee", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "Remitly", "CAD", "NGN", 1, 1000
    ),
    /Fee exceeds available transfer amount/
  );
});

test("records calculation time consistently", async () => {
  const quote = await getEstimatedQuote(
    "Remitly", "CAD", "NGN", 1000, reference()
  );

  assert.equal(
    quote.updatedAt,
    quote.calculatedAt
  );

  assert.ok(
    Number.isFinite(Date.parse(quote.calculatedAt))
  );
});

test("same-currency calculation requires no external rate service", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () => {
    throw new Error("Unexpected external request");
  };

  try {
    const quote = await getEstimatedQuote(
      "CadRemit", "CAD", "CAD", 1000
    );

    assert.equal(quote.rate, 1);
    assert.equal(quote.fee, 3);
    assert.equal(quote.recipientReceives, 997);
    assert.equal(quote.freshnessStatus, "fresh");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("CadRemit CAD-CAD pricing overrides generic defaults", async () => {
  const quote = await getEstimatedQuote(
    "CadRemit", "CAD", "CAD", 500, 1
  );

  assert.equal(quote.rate, 1);
  assert.equal(quote.fee, 3);
  assert.equal(quote.recipientReceives, 497);
  assert.equal(quote.isLive, false);
  assert.equal(quote.quoteType, "estimated");
});

test("CadRemit CAD-NGN applies dedicated pricing while remaining estimated", async () => {
  const quote = await getEstimatedQuote(
    "CadRemit", "CAD", "NGN", 1000, 1000
  );

  assert.equal(quote.provider, "CadRemit");
  close(quote.rate, 994);
  assert.equal(quote.fee, 0);
  close(quote.recipientReceives, 994000);
  assert.equal(
    quote.deliveryTime,
    "Instant, according to CadRemit"
  );
  assert.equal(quote.isLive, false);
  assert.equal(quote.quoteType, "estimated");
  assert.equal(quote.source, "PagoSync estimate");
});

test("CadRemit CAD-CAD rejects budgets at or below the fee", async () => {
  for (const amount of [1, 2.99, 3]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "CAD", "CAD", amount, 1
      ),
      /Fee exceeds available transfer amount/
    );
  }
});


test("CadRemit CAD-USD rejects unresolved conditional pricing", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "CAD", "USD", 1000, 0.70
    ),
    /unresolved|unknown/i
  );
});

test("CadRemit CAD-USD does not fall back to generic zero-fee pricing", async () => {
  for (const amount of [100, 1000, 10000]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "CAD", "USD", amount, 0.70
      ),
      /unresolved|unknown/i
    );
  }
});

test("CadRemit CAD-USD rejects unresolved pricing after currency normalization", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", " cad ", " usd ", 1000, 0.70
    ),
    /unresolved|unknown/i
  );
});

test("CadRemit USD-USD rejects unresolved pricing", async () => {
    await assert.rejects(
        getEstimatedQuote(
            "CadRemit", "USD", "USD", 1000, 1
        ),
        /unresolved|unknown/i
    );
});

test("CadRemit USD-USD prevents generic zero-fee fallback", async () => {
    for (const amount of [1, 3, 100, 500, 1000, 5000, 10000]) {
        await assert.rejects(
            getEstimatedQuote(
                "CadRemit", "USD", "USD", amount, 1
            ),
            /unresolved|unknown/i
        );
    }
});

test("CadRemit USD-USD rejects unresolved pricing after normalization", async () => {
    await assert.rejects(
        getEstimatedQuote(
            "CadRemit", " usd ", " usd ", 1000, 1
        ),
        /unresolved|unknown/i
    );
});

test("CadRemit USD-USD rejects unresolved pricing without external requests", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;

    globalThis.fetch = async () => {
        fetchCalls++;
        throw new Error("Unexpected external request");
    };

    try {
        await assert.rejects(
            getEstimatedQuote(
                "CadRemit", "USD", "USD", 1000
            ),
            /unresolved|unknown/i
        );

        assert.equal(fetchCalls, 0);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("CadRemit EUR-EUR generates dedicated estimated pricing", async () => {
  const quote = await getEstimatedQuote(
    "CadRemit", "EUR", "EUR", 1000, 1
  );

  assert.equal(quote.provider, "CadRemit");
  close(quote.rate, 1);
  close(quote.fee, 9);
  close(quote.recipientReceives, 991);
  assert.equal(quote.isLive, false);
  assert.equal(quote.quoteType, "estimated");
  assert.equal(quote.source, "PagoSync estimate");
  assert.equal(quote.freshnessStatus, "fresh");
  assert.equal(
    quote.deliveryTime,
    "Instant, subject to recipient bank processing"
  );
});

test("CadRemit EUR-EUR applies the minimum transfer fee", async () => {
  for (const amount of [3.01, 10, 100, 200, 300]) {
    const quote = await getEstimatedQuote(
      "CadRemit", "EUR", "EUR", amount, 1
    );

    close(quote.rate, 1);
    close(quote.fee, 3);
    close(quote.recipientReceives, amount - 3);
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
  }
});

test("CadRemit EUR-EUR applies percentage fees above the minimum", async () => {
  for (const [amount, fee, recipient] of [
    [500, 4.5, 495.5],
    [1000, 9, 991],
    [5000, 45, 4955],
    [10000, 90, 9910]
  ]) {
    const quote = await getEstimatedQuote(
      "CadRemit", "EUR", "EUR", amount, 1
    );

    close(quote.rate, 1);
    close(quote.fee, fee);
    close(quote.recipientReceives, recipient);
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
  }
});

test("CadRemit EUR-EUR rejects budgets at or below the minimum fee", async () => {
  for (const amount of [0.01, 1, 2, 2.99, 3]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "EUR", "EUR", amount, 1
      ),
      /Fee exceeds available transfer amount/
    );
  }
});

test("CadRemit EUR-EUR estimated pricing normalizes currencies", async () => {
  const quote = await getEstimatedQuote(
    "CadRemit", " eur ", " eur ", 1000, 1
  );

  close(quote.rate, 1);
  close(quote.fee, 9);
  close(quote.recipientReceives, 991);
  assert.equal(quote.isLive, false);
  assert.equal(quote.quoteType, "estimated");
});

test("CadRemit EUR-EUR requires no external reference-rate request", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = async () => {
    fetchCalls++;
    throw new Error("Unexpected external request");
  };

  try {
    const quote = await getEstimatedQuote(
      "CadRemit", "EUR", "EUR", 1000
    );

    close(quote.rate, 1);
    close(quote.fee, 9);
    close(quote.recipientReceives, 991);
    assert.equal(quote.freshnessStatus, "fresh");
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CadRemit EUR-USD rejects unresolved numerical pricing", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "EUR", "USD", 1000, 1.1
    ),
    /unresolved|unknown/i
  );
});

test("CadRemit EUR-NGN rejects unresolved numerical pricing", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "EUR", "NGN", 1000, 1500
    ),
    /unresolved|unknown/i
  );
});

test("CadRemit EUR cross-currency routes prevent legacy pricing fallback", async () => {
  for (const [target, rate] of [
    ["USD", 1.1],
    ["NGN", 1500]
  ]) {
    for (const amount of [1, 100, 500, 1000, 5000, 10000]) {
      await assert.rejects(
        getEstimatedQuote(
          "CadRemit", "EUR", target, amount, rate
        ),
        /unresolved|unknown/i
      );
    }
  }
});

test("CadRemit EUR cross-currency pricing rejects structured reference rates", async () => {
  for (const [target, rate] of [
    ["USD", 1.1],
    ["NGN", 1500]
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "EUR", target, 1000,
        { ...reference(), rate }
      ),
      /unresolved|unknown/i
    );
  }
});

test("CadRemit EUR cross-currency safeguards survive normalization", async () => {
  for (const [target, rate] of [
    [" usd ", 1.1],
    [" ngn ", 1500]
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", " eur ", target, 1000, rate
      ),
      /unresolved|unknown/i
    );
  }
});

test("CadRemit EUR pricing preserves existing CAD and USD quote behaviour", async () => {
  const domestic = await getEstimatedQuote(
    "CadRemit", "CAD", "CAD", 1000, 1
  );

  close(domestic.rate, 1);
  close(domestic.fee, 3);
  close(domestic.recipientReceives, 997);
  assert.equal(domestic.isLive, false);
  assert.equal(domestic.quoteType, "estimated");

  const nigeria = await getEstimatedQuote(
    "CadRemit", "CAD", "NGN", 1000, 1000
  );

  close(nigeria.rate, 994);
  close(nigeria.fee, 0);
  close(nigeria.recipientReceives, 994000);
  assert.equal(nigeria.isLive, false);
  assert.equal(nigeria.quoteType, "estimated");

  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "CAD", "USD", 1000, 0.75
    ),
    /unresolved|unknown/i
  );

  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "USD", "USD", 1000, 1
    ),
    /unresolved|unknown/i
  );
});

test("CadRemit NGN-NGN rejects conflicting estimated pricing", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "NGN", "NGN", 10000, 1
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit NGN-NGN prevents legacy zero-fee fallback", async () => {
  for (const amount of [
    1, 200, 201, 1000, 10000, 100000
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "NGN", "NGN", amount, 1
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-NGN withholds disputed percentage and capped fees", async () => {
  for (const amount of [
    399999, 400000, 400001,
    1000000, 3999999, 4000000,
    4000001, 10000000
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "NGN", "NGN", amount, 1
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-NGN rejects structured reference rates", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "NGN", "NGN", 100000,
      { ...reference(), rate: 1 }
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit NGN-NGN rejects unresolved pricing without external requests", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = async () => {
    fetchCalls++;
    throw new Error("Unexpected external request");
  };

  try {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "NGN", "NGN", 100000
      ),
      /Unresolved pricing evidence/
    );

    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CadRemit NGN-USD rejects unknown estimated pricing", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "NGN", "USD", 100000, 0.00065
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit NGN-USD prevents legacy pricing fallback across amounts", async () => {
  for (const amount of [
    1, 1000, 10000, 100000,
    1000000, 10000000
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "NGN", "USD", amount, 0.00065
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-USD numerical reference rates cannot resolve pricing", async () => {
  for (const rate of [
    0.0005, 0.00065, 0.001, 1
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", "NGN", "USD", 100000, rate
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-USD rejects fresh structured reference rates", async () => {
  await assert.rejects(
    getEstimatedQuote(
      "CadRemit", "NGN", "USD", 100000,
      { ...reference(), rate: 0.00065 }
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit NGN safeguards cannot be bypassed by reference freshness metadata", async () => {
  for (const [target, rate] of [
    ["NGN", 1],
    ["USD", 0.00065]
  ]) {
    for (const ref of [
      { ...reference(), rate },
      { ...reference(25 * 60 * 60 * 1000), rate },
      { ...reference(), rate, updatedAt: null },
      { ...reference(), rate, updatedAt: "invalid" },
      { ...reference(-3600000), rate }
    ]) {
      await assert.rejects(
        getEstimatedQuote(
          "CadRemit", "NGN", target, 100000, ref
        ),
        /Unresolved pricing evidence/
      );
    }
  }
});

test("CadRemit NGN estimated pricing safeguards survive normalization", async () => {
  for (const [target, rate] of [
    [" ngn ", 1],
    [" usd ", 0.00065]
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", " ngn ", target, 100000, rate
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN safeguards preserve existing corridor quote behaviour", async () => {
  for (const [
    from, to, amount, referenceRate,
    expectedRate, expectedFee, expectedRecipient
  ] of [
    ["CAD", "CAD", 1000, 1, 1, 3, 997],
    ["CAD", "NGN", 1000, 1000, 994, 0, 994000],
    ["EUR", "EUR", 1000, 1, 1, 9, 991]
  ]) {
    const quote = await getEstimatedQuote(
      "CadRemit", from, to, amount, referenceRate
    );

    assert.equal(quote.provider, "CadRemit");
    close(quote.rate, expectedRate);
    close(quote.fee, expectedFee);
    close(quote.recipientReceives, expectedRecipient);
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(quote.source, "PagoSync estimate");
  }

  for (const [from, to, rate] of [
    ["CAD", "USD", 0.75],
    ["USD", "USD", 1],
    ["EUR", "USD", 1.1],
    ["EUR", "NGN", 1500]
  ]) {
    await assert.rejects(
      getEstimatedQuote(
        "CadRemit", from, to, 1000, rate
      ),
      /Unresolved pricing evidence/
    );
  }
});
