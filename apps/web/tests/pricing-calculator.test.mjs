import "./register-ts-resolver.mjs";

import test from "node:test";
import assert from "node:assert/strict";

const { calculatePricing } = await import(
  "../app/lib/providers/pricing-calculator.ts"
);

const {
  providerPricingDefaults,
  getRoutePricingRule
} = await import(
  "../app/lib/providers/pricing-config.ts"
);

const base = {
  provider: "Test Provider",
  rateMultiplier: 0.99,
  fee: {
    type: "fixed",
    amount: 5,
    currency: "source"
  },
  deliveryTime: "1 day",
  evidenceStatus: "estimated",
  pricingType: "standard",
  sourceUrl: null,
  verifiedAt: null,
  notes: "Synthetic pricing test"
};

function calculate(
  changes = {},
  from = "CAD",
  to = "NGN",
  amount = 1000,
  referenceRate = 1000
) {
  return calculatePricing(
    { ...base, ...changes },
    from,
    to,
    amount,
    referenceRate
  );
}

function close(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 0.000001,
    "Expected " + expected + ", received " + actual
  );
}

test("calculates the adjusted exchange rate", () => {
  close(calculate().rate, 990);
});

test("calculates fixed source-currency fees", () => {
  const result = calculate();
  close(result.fee, 5);
  close(result.feeInSourceCurrency, 5);
  assert.equal(result.feeCurrency, "CAD");
  close(result.recipientReceives, 985050);
});

test("calculates zero transfer fees", () => {
  const result = calculate({
    fee: {
      type: "fixed",
      amount: 0,
      currency: "source"
    }
  });

  close(result.fee, 0);
  close(result.recipientReceives, 990000);
});

test("calculates percentage fees", () => {
  const result = calculate({
    fee: {
      type: "percentage",
      rate: 0.02,
      currency: "source"
    }
  });

  close(result.fee, 20);
  close(result.recipientReceives, 970200);
});

test("enforces minimum percentage fees", () => {
  const result = calculate({
    fee: {
      type: "percentage",
      rate: 0.001,
      minimum: 3,
      currency: "source"
    }
  });

  close(result.fee, 3);
});

test("enforces maximum percentage fees", () => {
  const result = calculate({
    fee: {
      type: "percentage",
      rate: 0.05,
      maximum: 20,
      currency: "source"
    }
  });

  close(result.fee, 20);
});

test("supports equal minimum and maximum fees", () => {
  const result = calculate({
    fee: {
      type: "percentage",
      rate: 0.02,
      minimum: 7,
      maximum: 7,
      currency: "source"
    }
  });

  close(result.fee, 7);
});

test("calculates fixed target-currency fees", () => {
  const result = calculate({
    fee: {
      type: "fixed",
      amount: 990,
      currency: "target"
    }
  });

  assert.equal(result.feeCurrency, "NGN");
  close(result.fee, 990);
  close(result.feeInSourceCurrency, 1);
  close(result.recipientReceives, 989010);
});

test("calculates percentage target-currency fees", () => {
  const result = calculate({
    fee: {
      type: "percentage",
      rate: 0.02,
      currency: "target"
    }
  });

  close(result.fee, 19800);
  close(result.feeInSourceCurrency, 20);
  close(result.recipientReceives, 970200);
});

test("supports explicit source currency fees", () => {
  const result = calculate({
    fee: {
      type: "fixed",
      amount: 5,
      currency: "CAD"
    }
  });

  assert.equal(result.feeCurrency, "CAD");
  close(result.recipientReceives, 985050);
});

test("supports explicit target currency fees", () => {
  const result = calculate({
    fee: {
      type: "fixed",
      amount: 990,
      currency: "NGN"
    }
  });

  close(result.feeInSourceCurrency, 1);
  close(result.recipientReceives, 989010);
});

test("rejects unsupported third-currency fees", () => {
  assert.throws(() => calculate({
    fee: {
      type: "fixed",
      amount: 5,
      currency: "USD"
    }
  }), /Third-currency/);
});

test("same-currency transfers always use rate one", () => {
  const result = calculate({}, "CAD", "CAD", 1000, 1);

  close(result.rate, 1);
  close(result.recipientReceives, 995);
});

test("same-currency transfers ignore FX discounts", () => {
  const result = calculate(
    { rateMultiplier: 0.8 },
    "NGN", "NGN", 10000, 1
  );

  close(result.rate, 1);
  close(result.recipientReceives, 9995);
});

test("same-currency transfers permit unknown FX multiplier", () => {
  const result = calculate(
    { rateMultiplier: null },
    "CAD", "CAD", 1000, 1
  );

  close(result.rate, 1);
  close(result.recipientReceives, 995);
});

test("normalizes currency codes and whitespace", () => {
  const result = calculate({}, " cad ", " ngn ");

  assert.equal(result.feeCurrency, "CAD");
  close(result.rate, 990);
});

test("rejects unsupported transfer currencies", () => {
  assert.throws(
    () => calculate({}, "JPY", "NGN"),
    /Unsupported pricing currency/
  );
});

test("rejects invalid transfer amounts", () => {
  for (const amount of [0, -1, NaN, Infinity, "1000"]) {
    assert.throws(
      () => calculate({}, "CAD", "NGN", amount),
      /Invalid transfer amount/
    );
  }
});

test("rejects invalid reference rates", () => {
  for (const rate of [0, -1, NaN, Infinity, "1000"]) {
    assert.throws(
      () => calculate({}, "CAD", "NGN", 1000, rate),
      /Invalid reference rate/
    );
  }
});

test("rejects invalid pricing configurations", () => {
  assert.throws(
    () => calculate({ rateMultiplier: -1 }),
    /Invalid pricing rule/
  );
});

test("rejects mismatched source currencies", () => {
  assert.throws(
    () => calculate({
      fromCurrency: "USD",
      toCurrency: "NGN"
    }),
    /Pricing source currency mismatch/
  );
});

test("rejects mismatched target currencies", () => {
  assert.throws(
    () => calculate({
      fromCurrency: "CAD",
      toCurrency: "USD"
    }),
    /Pricing target currency mismatch/
  );
});

test("rejects unknown pricing evidence", () => {
  assert.throws(
    () => calculate({ evidenceStatus: "unknown" }),
    /Unresolved pricing evidence/
  );
});

test("rejects conflicting pricing evidence", () => {
  assert.throws(
    () => calculate({ evidenceStatus: "conflicting" }),
    /Unresolved pricing evidence/
  );
});

test("rejects unconfirmed promotional pricing", () => {
  assert.throws(
    () => calculate({ pricingType: "promotional" }),
    /Promotional eligibility/
  );
});

test("rejects unknown transfer fees", () => {
  assert.throws(
    () => calculate({ fee: { type: "unknown" } }),
    /Transfer fee is unknown/
  );
});

test("rejects unknown cross-currency FX multipliers", () => {
  assert.throws(
    () => calculate({ rateMultiplier: null }),
    /Exchange-rate multiplier is unknown/
  );
});

test("rejects fees equal to the transfer amount", () => {
  assert.throws(
    () => calculate({}, "CAD", "NGN", 5),
    /Fee exceeds available/
  );
});

test("rejects fees exceeding the transfer amount", () => {
  assert.throws(
    () => calculate({}, "CAD", "NGN", 4),
    /Fee exceeds available/
  );
});

test("rejects nonfinite recipient amounts", () => {
  assert.throws(
    () => calculate(
      {},
      "CAD", "NGN",
      Number.MAX_VALUE,
      1000
    ),
    /Invalid recipient amount/
  );
});

for (const rule of providerPricingDefaults) {
  test(rule.provider + " preserves legacy cross-currency pricing", () => {
    const result = calculatePricing(
      rule, "CAD", "NGN", 1000, 1000
    );

    const expectedRate =
      1000 * rule.rateMultiplier;

    const expectedRecipient =
      (1000 - rule.fee.amount) * expectedRate;

    close(result.rate, expectedRate);
    close(result.fee, rule.fee.amount);
    close(result.recipientReceives, expectedRecipient);
  });

  test(rule.provider + " enforces same-currency rate one", () => {
    const result = calculatePricing(
      rule, "CAD", "CAD", 1000, 1
    );

    close(result.rate, 1);
    close(
      result.recipientReceives,
      1000 - rule.fee.amount
    );
  });
}


const estimatedEvidence = {
  status: "estimated",
  sourceUrl: null,
  verifiedAt: null,
  notes: "Synthetic estimated pricing evidence"
};

const documentedEvidence = {
  status: "documented",
  sourceUrl: "https://example.com/pricing",
  verifiedAt: "2026-12-28",
  notes: "Synthetic documented pricing evidence"
};

const componentPricing = {
  feeEvidence: estimatedEvidence,
  exchangeRateEvidence: estimatedEvidence
};

test("calculates documented fees with estimated exchange rates", () => {
  const result = calculate({
    ...componentPricing,
    fromCurrency: "CAD",
    toCurrency: "NGN",
    feeEvidence: documentedEvidence
  });

  close(result.rate, 990);
  close(result.fee, 5);
  close(result.recipientReceives, 985050);
});

test("calculates estimated fees with documented exchange rates", () => {
  const result = calculate({
    ...componentPricing,
    fromCurrency: "CAD",
    toCurrency: "NGN",
    exchangeRateEvidence: documentedEvidence
  });

  close(result.rate, 990);
  close(result.fee, 5);
  close(result.recipientReceives, 985050);
});

test("calculates pricing with both components estimated", () => {
  const result = calculate(componentPricing);

  close(result.rate, 990);
  close(result.fee, 5);
  close(result.recipientReceives, 985050);
});

test("rejects unknown fee evidence", () => {
  assert.throws(() => calculate({
    ...componentPricing,
    feeEvidence: {
      ...estimatedEvidence,
      status: "unknown"
    }
  }), /Unresolved fee evidence/);
});

test("rejects conflicting fee evidence", () => {
  assert.throws(() => calculate({
    ...componentPricing,
    feeEvidence: {
      ...estimatedEvidence,
      status: "conflicting"
    }
  }), /Unresolved fee evidence/);
});

test("rejects unknown cross-currency exchange-rate evidence", () => {
  assert.throws(() => calculate({
    ...componentPricing,
    exchangeRateEvidence: {
      ...estimatedEvidence,
      status: "unknown"
    }
  }), /Unresolved exchange-rate evidence/);
});

test("rejects conflicting cross-currency exchange-rate evidence", () => {
  assert.throws(() => calculate({
    ...componentPricing,
    exchangeRateEvidence: {
      ...estimatedEvidence,
      status: "conflicting"
    }
  }), /Unresolved exchange-rate evidence/);
});

test("same-currency pricing permits unknown exchange-rate evidence", () => {
  const result = calculate({
    ...componentPricing,
    rateMultiplier: null,
    exchangeRateEvidence: {
      ...estimatedEvidence,
      status: "unknown"
    }
  }, "CAD", "CAD", 1000, 1);

  close(result.rate, 1);
  close(result.recipientReceives, 995);
});

test("same-currency pricing permits conflicting exchange-rate evidence", () => {
  const result = calculate({
    ...componentPricing,
    exchangeRateEvidence: {
      ...estimatedEvidence,
      status: "conflicting"
    }
  }, "CAD", "CAD", 1000, 1);

  close(result.rate, 1);
  close(result.recipientReceives, 995);
});

test("same-currency pricing rejects unknown fee evidence", () => {
  assert.throws(() => calculate({
    ...componentPricing,
    feeEvidence: {
      ...estimatedEvidence,
      status: "unknown"
    }
  }, "CAD", "CAD", 1000, 1),
  /Unresolved fee evidence/);
});

test("same-currency pricing rejects conflicting fee evidence", () => {
  assert.throws(() => calculate({
    ...componentPricing,
    feeEvidence: {
      ...estimatedEvidence,
      status: "conflicting"
    }
  }, "CAD", "CAD", 1000, 1),
  /Unresolved fee evidence/);
});

test("calculator rejects incomplete component evidence", () => {
  assert.throws(() => calculate({
    feeEvidence: estimatedEvidence
  }), /Invalid pricing rule/);
});

test("CadRemit EUR-EUR calculates same-currency pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  assert.ok(rule);

  const result = calculatePricing(
    rule, "EUR", "EUR", 1000, 1
  );

  close(result.rate, 1);
  close(result.fee, 9);
  close(result.feeInSourceCurrency, 9);
  assert.equal(result.feeCurrency, "EUR");
  close(result.recipientReceives, 991);
});

test("CadRemit EUR-EUR enforces the minimum transfer fee", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  for (const amount of [3.01, 10, 100, 200, 300]) {
    const result = calculatePricing(
      rule, "EUR", "EUR", amount, 1
    );

    close(result.rate, 1);
    close(result.fee, 3);
    close(result.feeInSourceCurrency, 3);
    close(result.recipientReceives, amount - 3);
  }
});

test("CadRemit EUR-EUR applies percentage fees above the minimum", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  for (const [amount, fee, recipient] of [
    [500, 4.5, 495.5],
    [1000, 9, 991],
    [2000, 18, 1982],
    [5000, 45, 4955]
  ]) {
    const result = calculatePricing(
      rule, "EUR", "EUR", amount, 1
    );

    close(result.fee, fee);
    close(result.feeInSourceCurrency, fee);
    close(result.recipientReceives, recipient);
  }
});

test("CadRemit EUR-EUR handles the minimum fee transition", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  const below = calculatePricing(
    rule, "EUR", "EUR", 333.33, 1
  );

  const above = calculatePricing(
    rule, "EUR", "EUR", 333.34, 1
  );

  close(below.fee, 3);
  close(above.fee, 3.00006);
  close(below.recipientReceives, 330.33);
  close(above.recipientReceives, 330.33994);
});

test("CadRemit EUR-EUR does not invent a maximum fee", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  const result = calculatePricing(
    rule, "EUR", "EUR", 10000, 1
  );

  close(result.rate, 1);
  close(result.fee, 90);
  close(result.recipientReceives, 9910);
});

test("CadRemit EUR-EUR rejects budgets insufficient to cover fees", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  for (const amount of [0.01, 1, 2, 2.99, 3]) {
    assert.throws(
      () => calculatePricing(
        rule, "EUR", "EUR", amount, 1
      ),
      /Fee exceeds available/
    );
  }
});

test("CadRemit EUR-EUR pricing normalizes currencies", () => {
  const rule = getRoutePricingRule(
    "CadRemit", " eur ", " eur "
  );

  const result = calculatePricing(
    rule, " eur ", " eur ", 1000, 1
  );

  close(result.rate, 1);
  close(result.fee, 9);
  assert.equal(result.feeCurrency, "EUR");
  close(result.recipientReceives, 991);
});

test("CadRemit EUR-USD rejects unresolved numerical pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "USD");

  assert.ok(rule);
  assert.equal(rule.fee.amount, 0);
  assert.equal(rule.rateMultiplier, null);

  assert.throws(
    () => calculatePricing(
      rule, "EUR", "USD", 1000, 1.1
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit EUR-NGN rejects unresolved numerical pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "NGN");

  assert.ok(rule);
  assert.equal(rule.fee.type, "unknown");
  assert.equal(rule.rateMultiplier, null);

  assert.throws(
    () => calculatePricing(
      rule, "EUR", "NGN", 1000, 1500
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit EUR cross-currency safeguards apply across transfer amounts", () => {
  for (const [target, referenceRate] of [
    ["USD", 1.1],
    ["NGN", 1500]
  ]) {
    const rule = getRoutePricingRule(
      "CadRemit", "EUR", target
    );

    for (const amount of [1, 100, 500, 1000, 5000, 10000]) {
      assert.throws(
        () => calculatePricing(
          rule, "EUR", target, amount, referenceRate
        ),
        /Unresolved pricing evidence/
      );
    }
  }
});

test("CadRemit EUR-EUR pricing cannot be applied to another corridor", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  assert.throws(
    () => calculatePricing(
      rule, "CAD", "EUR", 1000, 0.7
    ),
    /Pricing source currency mismatch/
  );

  assert.throws(
    () => calculatePricing(
      rule, "EUR", "USD", 1000, 1.1
    ),
    /Pricing target currency mismatch/
  );
});

test("CadRemit EUR pricing preserves existing CAD and USD calculations", () => {
  const cad = getRoutePricingRule("CadRemit", "CAD", "CAD");
  const cadNgn = getRoutePricingRule("CadRemit", "CAD", "NGN");
  const cadUsd = getRoutePricingRule("CadRemit", "CAD", "USD");
  const usd = getRoutePricingRule("CadRemit", "USD", "USD");

  const domestic = calculatePricing(
    cad, "CAD", "CAD", 1000, 1
  );

  close(domestic.rate, 1);
  close(domestic.fee, 3);
  close(domestic.recipientReceives, 997);

  const nigeria = calculatePricing(
    cadNgn, "CAD", "NGN", 1000, 1000
  );

  close(nigeria.rate, 994);
  close(nigeria.fee, 0);
  close(nigeria.recipientReceives, 994000);

  assert.throws(
    () => calculatePricing(
      cadUsd, "CAD", "USD", 1000, 0.75
    ),
    /Unresolved pricing evidence/
  );

  assert.throws(
    () => calculatePricing(
      usd, "USD", "USD", 1000, 1
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit NGN-NGN rejects conflicting numerical pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.ok(rule);
  assert.equal(rule.evidenceStatus, "conflicting");
  assert.equal(rule.rateMultiplier, 1);

  assert.throws(
    () => calculatePricing(
      rule, "NGN", "NGN", 10000, 1
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit NGN-NGN cannot apply the disputed minimum fee", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.equal(rule.fee.minimum, 200);

  for (const amount of [201, 1000, 10000, 100000]) {
    assert.throws(
      () => calculatePricing(
        rule, "NGN", "NGN", amount, 1
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-NGN cannot apply the disputed percentage fee", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.equal(rule.fee.rate, 0.0005);

  for (const amount of [500000, 1000000, 2000000]) {
    assert.throws(
      () => calculatePricing(
        rule, "NGN", "NGN", amount, 1
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-NGN cannot apply the disputed maximum fee", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.equal(rule.fee.maximum, 2000);

  for (const amount of [4000000, 5000000, 10000000]) {
    assert.throws(
      () => calculatePricing(
        rule, "NGN", "NGN", amount, 1
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-NGN rejects pricing at fee transition boundaries", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  for (const amount of [
    399999, 400000, 400001,
    3999999, 4000000, 4000001
  ]) {
    assert.throws(
      () => calculatePricing(
        rule, "NGN", "NGN", amount, 1
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-NGN conflicting fee evidence independently prevents calculation", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.throws(
    () => calculatePricing(
      {
        ...rule,
        evidenceStatus: "estimated"
      },
      "NGN", "NGN", 10000, 1
    ),
    /Unresolved fee evidence/
  );
});

test("CadRemit NGN-USD rejects unknown numerical pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  assert.ok(rule);
  assert.equal(rule.evidenceStatus, "unknown");
  assert.equal(rule.fee.type, "unknown");
  assert.equal(rule.rateMultiplier, null);

  assert.throws(
    () => calculatePricing(
      rule, "NGN", "USD", 100000, 0.00065
    ),
    /Unresolved pricing evidence/
  );
});

test("CadRemit NGN-USD rejects pricing across transfer amounts", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  for (const amount of [
    1, 1000, 10000, 100000, 1000000
  ]) {
    assert.throws(
      () => calculatePricing(
        rule, "NGN", "USD", amount, 0.00065
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN-USD reference rates cannot resolve unknown commercial pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  for (const referenceRate of [
    0.0005, 0.00065, 0.001, 1
  ]) {
    assert.throws(
      () => calculatePricing(
        rule, "NGN", "USD", 100000, referenceRate
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN pricing safeguards normalize currencies", () => {
  for (const [target, referenceRate] of [
    [" ngn ", 1],
    [" usd ", 0.00065]
  ]) {
    const rule = getRoutePricingRule(
      "CadRemit", " ngn ", target
    );

    assert.ok(rule);

    assert.throws(
      () => calculatePricing(
        rule, " ngn ", target, 100000, referenceRate
      ),
      /Unresolved pricing evidence/
    );
  }
});

test("CadRemit NGN pricing rules cannot be applied to another corridor", () => {
  const domestic = getRoutePricingRule(
    "CadRemit", "NGN", "NGN"
  );

  const usa = getRoutePricingRule(
    "CadRemit", "NGN", "USD"
  );

  assert.throws(
    () => calculatePricing(
      domestic, "CAD", "NGN", 1000, 1000
    ),
    /Pricing source currency mismatch/
  );

  assert.throws(
    () => calculatePricing(
      domestic, "NGN", "USD", 100000, 0.00065
    ),
    /Pricing target currency mismatch/
  );

  assert.throws(
    () => calculatePricing(
      usa, "NGN", "EUR", 100000, 0.0006
    ),
    /Pricing target currency mismatch/
  );
});

test("CadRemit NGN safeguards preserve existing CAD USD and EUR calculations", () => {
  for (const [
    from, to, amount, referenceRate,
    expectedRate, expectedFee, expectedRecipient
  ] of [
    ["CAD", "CAD", 1000, 1, 1, 3, 997],
    ["CAD", "NGN", 1000, 1000, 994, 0, 994000],
    ["EUR", "EUR", 1000, 1, 1, 9, 991]
  ]) {
    const rule = getRoutePricingRule(
      "CadRemit", from, to
    );

    const result = calculatePricing(
      rule, from, to, amount, referenceRate
    );

    close(result.rate, expectedRate);
    close(result.fee, expectedFee);
    close(result.recipientReceives, expectedRecipient);
  }

  for (const [from, to, referenceRate] of [
    ["CAD", "USD", 0.75],
    ["USD", "USD", 1],
    ["EUR", "USD", 1.1],
    ["EUR", "NGN", 1500]
  ]) {
    const rule = getRoutePricingRule(
      "CadRemit", from, to
    );

    assert.throws(
      () => calculatePricing(
        rule, from, to, 1000, referenceRate
      ),
      /Unresolved pricing evidence/
    );
  }
});
