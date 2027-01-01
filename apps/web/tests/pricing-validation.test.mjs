import "./register-ts-resolver.mjs";

import test from "node:test";
import assert from "node:assert/strict";

const {
  isValidFeeRule,
  isValidPricingComponentEvidence,
  isValidPricingRule,
  isValidVerificationDate,
  isValidSourceUrl
} = await import("../app/lib/providers/pricing-validation.ts");

import {
  providerPricingDefaults,
  routePricingRules,
  getRoutePricingRule
} from "../app/lib/providers/pricing-config.ts";

const now = Date.parse("2026-12-28T12:00:00Z");

const fixed = {
  type: "fixed",
  amount: 3.99,
  currency: "source"
};

const percentage = {
  type: "percentage",
  rate: 0.02,
  minimum: 2,
  maximum: 20,
  currency: "source"
};

const documented = {
  provider: "Test Provider",
  fromCurrency: "CAD",
  toCurrency: "NGN",
  rateMultiplier: 0.99,
  fee: fixed,
  deliveryTime: "1 day",
  evidenceStatus: "documented",
  pricingType: "standard",
  sourceUrl: "https://example.com/pricing",
  verifiedAt: "2026-12-28",
  notes: "Synthetic test fixture"
};

test("all eight legacy pricing profiles pass validation", () => {
  for (const rule of providerPricingDefaults) {
    assert.equal(isValidPricingRule(rule, now), true);
  }
});

test("accepts a valid fixed fee", () => {
  assert.equal(isValidFeeRule(fixed), true);
});

test("accepts a zero fixed fee", () => {
  assert.equal(
    isValidFeeRule({ ...fixed, amount: 0 }),
    true
  );
});

test("rejects invalid fixed fee amounts", () => {
  for (const amount of [-1, NaN, Infinity, "5", null]) {
    assert.equal(
      isValidFeeRule({ ...fixed, amount }),
      false
    );
  }
});

test("accepts a valid percentage fee", () => {
  assert.equal(isValidFeeRule(percentage), true);
});

test("accepts a percentage fee without limits", () => {
  assert.equal(isValidFeeRule({
    type: "percentage",
    rate: 0.02,
    currency: "source"
  }), true);
});

test("rejects invalid percentage rates", () => {
  for (const rate of [-0.01, 1.01, NaN, Infinity, "0.02"]) {
    assert.equal(
      isValidFeeRule({ ...percentage, rate }),
      false
    );
  }
});

test("rejects invalid minimum fees", () => {
  for (const minimum of [-1, NaN, Infinity, "2"]) {
    assert.equal(
      isValidFeeRule({ ...percentage, minimum }),
      false
    );
  }
});

test("rejects invalid maximum fees", () => {
  for (const maximum of [-1, NaN, Infinity, "20"]) {
    assert.equal(
      isValidFeeRule({ ...percentage, maximum }),
      false
    );
  }
});

test("rejects minimum fees exceeding maximum fees", () => {
  assert.equal(
    isValidFeeRule({
      ...percentage,
      minimum: 30,
      maximum: 20
    }),
    false
  );
});

test("accepts equal minimum and maximum fees", () => {
  assert.equal(
    isValidFeeRule({
      ...percentage,
      minimum: 5,
      maximum: 5
    }),
    true
  );
});

test("accepts supported fee currencies", () => {
  for (const currency of [
    "source", "target", "CAD",
    "USD", "EUR", "GBP", "NGN"
  ]) {
    assert.equal(
      isValidFeeRule({ ...fixed, currency }),
      true
    );
  }
});

test("rejects unsupported fee currencies", () => {
  for (const currency of ["JPY", "AUD", "", null]) {
    assert.equal(
      isValidFeeRule({ ...fixed, currency }),
      false
    );
  }
});

test("accepts unknown fees as a structural classification", () => {
  assert.equal(
    isValidFeeRule({ type: "unknown" }),
    true
  );
});

test("rejects invalid fee structures", () => {
  for (const fee of [null, undefined, {}, { type: "invalid" }]) {
    assert.equal(isValidFeeRule(fee), false);
  }
});

test("accepts valid calendar verification dates", () => {
  for (const date of [
    "2026-12-28",
    "2026-12-27",
    "2024-02-29"
  ]) {
    assert.equal(
      isValidVerificationDate(date, now),
      true
    );
  }
});

test("rejects invalid calendar verification dates", () => {
  for (const date of [
    "2026-02-30",
    "2026-02-29",
    "2026-13-01",
    "2026-04-31"
  ]) {
    assert.equal(
      isValidVerificationDate(date, now),
      false
    );
  }
});

test("rejects malformed verification dates", () => {
  for (const date of [
    null, "", " ",
    "2026-1-01",
    "December 28, 2026",
    "2026-12-28T00:00:00Z"
  ]) {
    assert.equal(
      isValidVerificationDate(date, now),
      false
    );
  }
});

test("rejects future verification dates", () => {
  assert.equal(
    isValidVerificationDate("2026-12-29", now),
    false
  );
});

test("rejects invalid current time", () => {
  assert.equal(
    isValidVerificationDate("2026-12-28", NaN),
    false
  );
});

test("accepts a valid HTTPS source URL", () => {
  assert.equal(
    isValidSourceUrl("https://example.com/pricing"),
    true
  );
});

test("rejects invalid and insecure source URLs", () => {
  for (const url of [
    null,
    "",
    "not-a-url",
    "http://example.com",
    "ftp://example.com",
    "https://user:password@example.com"
  ]) {
    assert.equal(isValidSourceUrl(url), false);
  }
});

test("accepts a structurally valid documented pricing fixture", () => {
  assert.equal(
    isValidPricingRule(documented, now),
    true
  );
});

test("rejects documented pricing without a source URL", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      sourceUrl: null
    }, now),
    false
  );
});

test("rejects documented pricing without a verification date", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      verifiedAt: null
    }, now),
    false
  );
});

test("rejects documented pricing with a future date", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      verifiedAt: "2026-12-29"
    }, now),
    false
  );
});

test("rejects documented pricing without a currency pair", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      fromCurrency: undefined,
      toCurrency: undefined
    }, now),
    false
  );
});

test("rejects incomplete currency pairs", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      toCurrency: undefined
    }, now),
    false
  );
});

test("rejects unsupported route currencies", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      toCurrency: "JPY"
    }, now),
    false
  );
});

test("rejects invalid rate multipliers", () => {
  for (const rateMultiplier of [
    0, -1, 1.01, NaN, Infinity, "0.99"
  ]) {
    assert.equal(
      isValidPricingRule({
        ...documented,
        rateMultiplier
      }, now),
      false
    );
  }
});

test("accepts a null multiplier as unknown FX pricing", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      rateMultiplier: null
    }, now),
    true
  );
});

test("rejects documented pricing with unknown fees", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      fee: { type: "unknown" }
    }, now),
    false
  );
});

test("rejects invalid evidence classifications", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      evidenceStatus: "invalid"
    }, now),
    false
  );
});

test("rejects invalid pricing classifications", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      pricingType: "invalid"
    }, now),
    false
  );
});

test("rejects missing required pricing descriptions", () => {
  for (const field of [
    "provider", "deliveryTime", "notes"
  ]) {
    assert.equal(
      isValidPricingRule({
        ...documented,
        [field]: ""
      }, now),
      false
    );
  }
});

test("rejects verification dates on unverified pricing", () => {
  for (const evidenceStatus of [
    "estimated", "unknown", "conflicting"
  ]) {
    assert.equal(
      isValidPricingRule({
        ...documented,
        evidenceStatus
      }, now),
      false
    );
  }
});


const documentedComponent = {
  status: "documented",
  sourceUrl: "https://example.com/pricing",
  verifiedAt: "2026-12-28",
  notes: "Synthetic documented component"
};

const estimatedComponent = {
  status: "estimated",
  sourceUrl: null,
  verifiedAt: null,
  notes: "Synthetic pricing assumption"
};

const mixedPricing = {
  ...documented,
  evidenceStatus: "estimated",
  sourceUrl: null,
  verifiedAt: null,
  feeEvidence: documentedComponent,
  exchangeRateEvidence: estimatedComponent
};

test("accepts valid documented component evidence", () => {
  assert.equal(
    isValidPricingComponentEvidence(documentedComponent, now),
    true
  );
});

test("accepts valid estimated component evidence", () => {
  assert.equal(
    isValidPricingComponentEvidence(estimatedComponent, now),
    true
  );
});

test("accepts unknown component evidence structurally", () => {
  assert.equal(
    isValidPricingComponentEvidence({
      ...estimatedComponent,
      status: "unknown"
    }, now),
    true
  );
});

test("accepts conflicting component evidence structurally", () => {
  assert.equal(
    isValidPricingComponentEvidence({
      ...estimatedComponent,
      status: "conflicting"
    }, now),
    true
  );
});

test("rejects invalid component evidence structures", () => {
  for (const evidence of [null, undefined, [], {}, "estimated"]) {
    assert.equal(
      isValidPricingComponentEvidence(evidence, now),
      false
    );
  }
});

test("rejects invalid component evidence status", () => {
  assert.equal(
    isValidPricingComponentEvidence({
      ...estimatedComponent,
      status: "invalid"
    }, now),
    false
  );
});

test("rejects missing component evidence notes", () => {
  for (const notes of ["", " ", null, undefined]) {
    assert.equal(
      isValidPricingComponentEvidence({
        ...estimatedComponent,
        notes
      }, now),
      false
    );
  }
});

test("rejects documented component without source URL", () => {
  assert.equal(
    isValidPricingComponentEvidence({
      ...documentedComponent,
      sourceUrl: null
    }, now),
    false
  );
});

test("rejects insecure component source URLs", () => {
  for (const sourceUrl of [
    "http://example.com",
    "ftp://example.com",
    "invalid-url",
    "https://user:password@example.com"
  ]) {
    assert.equal(
      isValidPricingComponentEvidence({
        ...documentedComponent,
        sourceUrl
      }, now),
      false
    );
  }
});

test("rejects documented component without verification date", () => {
  assert.equal(
    isValidPricingComponentEvidence({
      ...documentedComponent,
      verifiedAt: null
    }, now),
    false
  );
});

test("rejects malformed component verification dates", () => {
  for (const verifiedAt of [
    "",
    "2026-02-30",
    "2026-12-28T00:00:00Z"
  ]) {
    assert.equal(
      isValidPricingComponentEvidence({
        ...documentedComponent,
        verifiedAt
      }, now),
      false
    );
  }
});

test("rejects future component verification dates", () => {
  assert.equal(
    isValidPricingComponentEvidence({
      ...documentedComponent,
      verifiedAt: "2026-12-29"
    }, now),
    false
  );
});

test("rejects verification dates on undocumented components", () => {
  for (const status of ["estimated", "unknown", "conflicting"]) {
    assert.equal(
      isValidPricingComponentEvidence({
        ...documentedComponent,
        status
      }, now),
      false
    );
  }
});

test("rejects invalid component evaluation time", () => {
  for (const time of [NaN, Infinity, -Infinity]) {
    assert.equal(
      isValidPricingComponentEvidence(
        documentedComponent, time
      ),
      false
    );
  }
});

test("accepts documented fee with estimated exchange rate", () => {
  assert.equal(
    isValidPricingRule(mixedPricing, now),
    true
  );
});

test("rejects missing exchange-rate evidence", () => {
  assert.equal(
    isValidPricingRule({
      ...mixedPricing,
      exchangeRateEvidence: undefined
    }, now),
    false
  );
});

test("rejects missing fee evidence", () => {
  assert.equal(
    isValidPricingRule({
      ...mixedPricing,
      feeEvidence: undefined
    }, now),
    false
  );
});

test("rejects invalid fee component evidence", () => {
  assert.equal(
    isValidPricingRule({
      ...mixedPricing,
      feeEvidence: null
    }, now),
    false
  );
});

test("rejects invalid exchange-rate component evidence", () => {
  assert.equal(
    isValidPricingRule({
      ...mixedPricing,
      exchangeRateEvidence: null
    }, now),
    false
  );
});

test("rejects mixed pricing classified as fully documented", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      feeEvidence: documentedComponent,
      exchangeRateEvidence: estimatedComponent
    }, now),
    false
  );
});

test("accepts fully documented component pricing", () => {
  assert.equal(
    isValidPricingRule({
      ...documented,
      feeEvidence: documentedComponent,
      exchangeRateEvidence: documentedComponent
    }, now),
    true
  );
});

test("rejects documented fee with unknown fee rule", () => {
  assert.equal(
    isValidPricingRule({
      ...mixedPricing,
      fee: { type: "unknown" }
    }, now),
    false
  );
});

test("rejects documented exchange rate with null multiplier", () => {
  assert.equal(
    isValidPricingRule({
      ...mixedPricing,
      rateMultiplier: null,
      exchangeRateEvidence: documentedComponent
    }, now),
    false
  );
});

test("rejects documented fee without route currencies", () => {
  assert.equal(
    isValidPricingRule({
      ...mixedPricing,
      fromCurrency: undefined,
      toCurrency: undefined
    }, now),
    false
  );
});

test("rejects documented exchange rate without route currencies", () => {
  assert.equal(
    isValidPricingRule({
      ...mixedPricing,
      fromCurrency: undefined,
      toCurrency: undefined,
      feeEvidence: estimatedComponent,
      exchangeRateEvidence: documentedComponent
    }, now),
    false
  );
});

const corridorValidationTime =
  Date.parse("2026-12-31T23:59:59Z");

test("all nine dedicated corridor pricing rules pass structural validation", () => {
  assert.equal(routePricingRules.length, 9);

  for (const rule of routePricingRules) {
    assert.equal(
      isValidPricingRule(rule, corridorValidationTime),
      true,
      rule.provider + " " +
        rule.fromCurrency + "-" + rule.toCurrency
    );
  }
});

test("CadRemit NGN-NGN conflicting pricing is structurally valid", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.ok(rule);
  assert.equal(rule.evidenceStatus, "conflicting");
  assert.equal(isValidFeeRule(rule.fee), true);
  assert.equal(
    isValidPricingRule(rule, corridorValidationTime),
    true
  );
});

test("CadRemit NGN-USD unknown pricing is structurally valid", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  assert.ok(rule);
  assert.equal(rule.evidenceStatus, "unknown");
  assert.equal(rule.rateMultiplier, null);
  assert.equal(rule.fee.type, "unknown");
  assert.equal(
    isValidPricingRule(rule, corridorValidationTime),
    true
  );
});

test("CadRemit NGN pricing components pass structural validation", () => {
  for (const target of ["NGN", "USD"]) {
    const rule = getRoutePricingRule("CadRemit", "NGN", target);

    assert.equal(
      isValidPricingComponentEvidence(
        rule.feeEvidence, corridorValidationTime
      ),
      true
    );

    assert.equal(
      isValidPricingComponentEvidence(
        rule.exchangeRateEvidence, corridorValidationTime
      ),
      true
    );
  }
});

test("CadRemit NGN unresolved pricing cannot be classified as fully documented", () => {
  for (const target of ["NGN", "USD"]) {
    const rule = getRoutePricingRule("CadRemit", "NGN", target);

    assert.equal(
      isValidPricingRule({
        ...rule,
        evidenceStatus: "documented",
        verifiedAt: "2026-12-31"
      }, corridorValidationTime),
      false
    );
  }
});

test("CadRemit NGN unresolved pricing cannot carry a verification date", () => {
  for (const target of ["NGN", "USD"]) {
    const rule = getRoutePricingRule("CadRemit", "NGN", target);

    assert.equal(
      isValidPricingRule({
        ...rule,
        verifiedAt: "2026-12-31"
      }, corridorValidationTime),
      false
    );
  }
});

test("CadRemit NGN unresolved fee evidence cannot carry a verification date", () => {
  for (const target of ["NGN", "USD"]) {
    const rule = getRoutePricingRule("CadRemit", "NGN", target);

    assert.equal(
      isValidPricingRule({
        ...rule,
        feeEvidence: {
          ...rule.feeEvidence,
          verifiedAt: "2026-12-31"
        }
      }, corridorValidationTime),
      false
    );
  }
});

test("CadRemit NGN-NGN rejects invalid percentage fee parameters", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  const invalidFees = [
    { ...rule.fee, rate: -0.0005 },
    { ...rule.fee, rate: 1.01 },
    { ...rule.fee, rate: NaN },
    { ...rule.fee, rate: Infinity },
    { ...rule.fee, minimum: -200 },
    { ...rule.fee, maximum: -2000 },
    { ...rule.fee, minimum: 3000, maximum: 2000 }
  ];

  for (const fee of invalidFees) {
    assert.equal(isValidFeeRule(fee), false);

    assert.equal(
      isValidPricingRule({
        ...rule,
        fee
      }, corridorValidationTime),
      false
    );
  }
});

test("CadRemit NGN-USD rejects documented evidence for an unknown fee", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  assert.equal(
    isValidPricingRule({
      ...rule,
      feeEvidence: {
        ...rule.feeEvidence,
        status: "documented",
        verifiedAt: "2026-12-31"
      }
    }, corridorValidationTime),
    false
  );
});

test("CadRemit NGN-USD rejects documented FX evidence with null multiplier", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  assert.equal(
    isValidPricingRule({
      ...rule,
      exchangeRateEvidence: {
        ...rule.exchangeRateEvidence,
        status: "documented",
        sourceUrl: rule.sourceUrl,
        verifiedAt: "2026-12-31"
      }
    }, corridorValidationTime),
    false
  );
});

test("CadRemit NGN pricing rejects missing component evidence", () => {
  for (const target of ["NGN", "USD"]) {
    const rule = getRoutePricingRule("CadRemit", "NGN", target);

    for (const field of [
      "feeEvidence",
      "exchangeRateEvidence"
    ]) {
      assert.equal(
        isValidPricingRule({
          ...rule,
          [field]: undefined
        }, corridorValidationTime),
        false
      );
    }
  }
});

test("CadRemit NGN pricing rejects insecure evidence sources", () => {
  for (const target of ["NGN", "USD"]) {
    const rule = getRoutePricingRule("CadRemit", "NGN", target);

    assert.equal(
      isValidPricingRule({
        ...rule,
        feeEvidence: {
          ...rule.feeEvidence,
          sourceUrl: "http://example.com/pricing"
        }
      }, corridorValidationTime),
      false
    );
  }
});
