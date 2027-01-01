import "./register-ts-resolver.mjs";

import test from "node:test";
import assert from "node:assert/strict";

const { evaluateRouteEligibility } = await import(
  "../app/lib/providers/eligibility.ts"
);

const now = Date.parse("2026-12-28T12:00:00Z");

const route = {
  provider: "Synthetic Provider",
  fromCurrency: "CAD",
  toCurrency: "NGN",
  status: "supported",
  sourceCountry: "CA",
  destinationCountry: "NG",
  sourceUrl: "https://example.com/transfer",
  verifiedAt: "2026-12-28",
  notes: "Synthetic test fixture only."
};

const evidence = {
  provider: "Synthetic Provider",
  fromCurrency: "CAD",
  toCurrency: "NGN",
  evidenceStatus: "confirmed",
  transactionType: "external_transfer",
  pricingStatus: "documented",
  sourceUrl: "https://example.com/transfer",
  verifiedAt: "2026-12-28",
  reviewRequired: false
};

function evaluate(
  routeChanges = {},
  evidenceChanges = {},
  time = now
) {
  return evaluateRouteEligibility(
    "Synthetic Provider",
    "CAD",
    "NGN",
    1000,
    { ...route, ...routeChanges },
    { ...evidence, ...evidenceChanges },
    time
  );
}

test("confirmed matching corridor is eligible", () => {
  const result = evaluate();

  assert.equal(result.status, "eligible");
  assert.equal(result.eligible, true);
});

test("explicitly unsupported corridor is excluded", () => {
  const result = evaluate({
    status: "unsupported"
  });

  assert.equal(result.status, "unsupported");
  assert.equal(result.eligible, false);
});

test("unverified corridor cannot be overridden by evidence", () => {
  assert.equal(
    evaluate({ status: "unverified" }).status,
    "unverified"
  );
});

test("unknown route classifications fail safely", () => {
  assert.equal(
    evaluate({ status: "invalid" }).status,
    "unverified"
  );
});

test("rejects mismatched route provider", () => {
  assert.equal(
    evaluate({ provider: "Other Provider" }).status,
    "unverified"
  );
});

test("rejects mismatched route source currency", () => {
  assert.equal(
    evaluate({ fromCurrency: "USD" }).status,
    "unverified"
  );
});

test("rejects mismatched route target currency", () => {
  assert.equal(
    evaluate({ toCurrency: "EUR" }).status,
    "unverified"
  );
});

test("rejects mismatched evidence provider", () => {
  assert.equal(
    evaluate({}, {
      provider: "Other Provider"
    }).status,
    "provisional"
  );
});

test("rejects mismatched evidence source currency", () => {
  assert.equal(
    evaluate({}, {
      fromCurrency: "USD"
    }).status,
    "provisional"
  );
});

test("rejects mismatched evidence target currency", () => {
  assert.equal(
    evaluate({}, {
      toCurrency: "EUR"
    }).status,
    "provisional"
  );
});

test("missing evidence prevents eligibility", () => {
  const result = evaluateRouteEligibility(
    "Synthetic Provider",
    "CAD", "NGN", 1000,
    route, undefined, now
  );

  assert.equal(result.status, "provisional");
  assert.equal(result.eligible, false);
});

test("expired evidence prevents eligibility", () => {
  assert.equal(
    evaluate({}, {}, now + 91 * 86400000).status,
    "provisional"
  );
});

test("future-dated evidence prevents eligibility", () => {
  assert.equal(
    evaluate({}, {
      verifiedAt: "2026-12-29"
    }).status,
    "provisional"
  );
});

test("wallet conversion cannot establish external eligibility", () => {
  assert.equal(
    evaluate({}, {
      transactionType: "wallet_conversion"
    }).status,
    "provisional"
  );
});

test("unknown pricing does not negate confirmed corridor support", () => {
  const result = evaluate({}, {
    pricingStatus: "unknown"
  });

  assert.equal(result.status, "eligible");
  assert.equal(result.eligible, true);
});
