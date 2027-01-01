import "./register-ts-resolver.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const {
  canGenerateEstimatedQuote,
  evaluateEstimatedCorridor,
} = await import(
  "../app/lib/providers/corridor-filter.ts"
);

const now = Date.parse("2026-12-31T23:59:59Z");

const policies = [
  ["eligible", true],
  ["provisional", true],
  ["unverified", false],
  ["unsupported", false],
  ["invalid_request", false],
  ["unknown", false],
  [undefined, false],
  [null, false],
];

for (const [status, expected] of policies) {
  test(`Filtering policy: ${status}`, () => {
    assert.equal(
      canGenerateEstimatedQuote(status),
      expected
    );
  });
}

const corridors = [
  ["Remitly", "CAD", "NGN", "provisional", true],
  ["Western Union", "CAD", "NGN", "provisional", true],
  ["WorldRemit", "CAD", "NGN", "provisional", true],
  ["Xe Money Transfer", "CAD", "NGN", "provisional", true],
  ["LemFi", "CAD", "NGN", "provisional", true],
  ["CadRemit", "CAD", "NGN", "eligible", true],
  ["MoneyGram", "CAD", "NGN", "unverified", false],
  ["CurrencyFair", "CAD", "NGN", "unverified", false],
  ["Remitly", "CAD", "USD", "provisional", true],
  ["Western Union", "CAD", "USD", "provisional", true],
  ["WorldRemit", "CAD", "USD", "provisional", true],
  ["Xe Money Transfer", "CAD", "USD", "provisional", true],
  ["MoneyGram", "CAD", "USD", "provisional", true],
  ["CadRemit", "CAD", "USD", "eligible", true],
  ["LemFi", "CAD", "USD", "unverified", false],
  ["CurrencyFair", "CAD", "USD", "unverified", false],
  ["CadRemit", "CAD", "CAD", "eligible", true],
  ["CadRemit", "EUR", "EUR", "eligible", true],
  ["CadRemit", "EUR", "USD", "eligible", true],
  ["CadRemit", "EUR", "NGN", "eligible", true],
  ["CadRemit", "EUR", "CAD", "unverified", false],
  ["CadRemit", "EUR", "GBP", "unverified", false],
  ["CadRemit", "NGN", "NGN", "eligible", true],
  ["CadRemit", "NGN", "USD", "eligible", true],
  ["CadRemit", "NGN", "CAD", "unverified", false],
  ["CadRemit", "NGN", "EUR", "unverified", false],
  ["CadRemit", "NGN", "GBP", "unverified", false],
  ["Remitly", "CAD", "CAD", "unverified", false],
  ["CadRemit", "GBP", "NGN", "unverified", false],
  ["Remitly", "NGN", "CAD", "unverified", false],
  ["Unknown Provider", "CAD", "NGN", "unverified", false],
  ["Wise", "CAD", "NGN", "unverified", false],
];

for (const [
  provider,
  from,
  to,
  status,
  allowed,
] of corridors) {
  test(`${provider} ${from}-${to}: ${status}`, () => {
    const result = evaluateEstimatedCorridor(
      provider,
      from,
      to,
      1000,
      now
    );

    assert.equal(result.provider, provider);
    assert.equal(result.fromCurrency, from);
    assert.equal(result.toCurrency, to);
    assert.equal(result.status, status);
    assert.equal(result.allowEstimate, allowed);
    assert.equal(result.eligible, status === "eligible");
    assert.ok(result.reason.trim());
  });
}

test("normalizes currency codes", () => {
  const result = evaluateEstimatedCorridor(
    "Remitly",
    " cad ",
    " ngn ",
    1000,
    now
  );

  assert.equal(result.fromCurrency, "CAD");
  assert.equal(result.toCurrency, "NGN");
  assert.equal(result.allowEstimate, true);
});

for (const amount of [0, -100, NaN, Infinity, "1000"]) {
  test(`rejects invalid amount: ${amount}`, () => {
    const result = evaluateEstimatedCorridor(
      "Remitly",
      "CAD",
      "NGN",
      amount,
      now
    );

    assert.equal(result.status, "invalid_request");
    assert.equal(result.allowEstimate, false);
  });
}

test("rejects unsupported source currency", () => {
  const result = evaluateEstimatedCorridor(
    "Remitly", "JPY", "NGN", 1000, now
  );

  assert.equal(result.status, "invalid_request");
  assert.equal(result.allowEstimate, false);
});

test("rejects unsupported target currency", () => {
  const result = evaluateEstimatedCorridor(
    "Remitly", "CAD", "AUD", 1000, now
  );

  assert.equal(result.status, "invalid_request");
  assert.equal(result.allowEstimate, false);
});

test("rejects invalid evaluation time", () => {
  const result = evaluateEstimatedCorridor(
    "Remitly", "CAD", "NGN", 1000, NaN
  );

  assert.equal(result.status, "invalid_request");
  assert.equal(result.allowEstimate, false);
});

test("provisional estimates do not establish eligibility", () => {
  const result = evaluateEstimatedCorridor(
    "Remitly", "CAD", "NGN", 1000, now
  );

  assert.equal(result.allowEstimate, true);
  assert.equal(result.eligible, false);
  assert.equal(result.status, "provisional");
});


test("expired CadRemit evidence permits only provisional estimates", () => {
  const expiry =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000;

  const result = evaluateEstimatedCorridor(
    "CadRemit", "CAD", "CAD", 1000, expiry + 1
  );

  assert.equal(result.status, "provisional");
  assert.equal(result.eligible, false);
  assert.equal(result.allowEstimate, true);
});

test("reverse CadRemit USD-CAD corridor blocks estimates", () => {
  const result = evaluateEstimatedCorridor(
    "CadRemit", "USD", "CAD", 1000, now
  );

  assert.equal(result.status, "unsupported");
  assert.equal(result.eligible, false);
  assert.equal(result.allowEstimate, false);
});

test("CadRemit USD-EUR corridor blocks estimates", () => {
  const result = evaluateEstimatedCorridor(
    "CadRemit", "USD", "EUR", 1000, now
  );

  assert.equal(result.status, "unsupported");
  assert.equal(result.eligible, false);
  assert.equal(result.allowEstimate, false);
});

test("CadRemit USD-NGN corridor blocks estimates", () => {
  const result = evaluateEstimatedCorridor(
    "CadRemit", "USD", "NGN", 1000, now
  );

  assert.equal(result.status, "unsupported");
  assert.equal(result.eligible, false);
  assert.equal(result.allowEstimate, false);
});

test("CadRemit USD restrictions survive currency normalization", () => {
  for (const target of [" cad ", " eur ", " ngn "]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit", " usd ", target, 1000, now
    );

    assert.equal(result.status, "unsupported");
    assert.equal(result.eligible, false);
    assert.equal(result.allowEstimate, false);
  }
});

test("CadRemit USD-USD passes confirmed corridor filtering", () => {
  const result = evaluateEstimatedCorridor(
    "CadRemit", "USD", "USD", 1000, now
  );

  assert.equal(result.status, "eligible");
  assert.equal(result.eligible, true);
  assert.equal(result.allowEstimate, true);
});

test("CadRemit USD-GBP blocks unverified estimates", () => {
  const result = evaluateEstimatedCorridor(
    "CadRemit", "USD", "GBP", 1000, now
  );

  assert.equal(result.status, "unverified");
  assert.equal(result.eligible, false);
  assert.equal(result.allowEstimate, false);
});

test("CadRemit USD-USD corridor filtering survives normalization", () => {
  const result = evaluateEstimatedCorridor(
    "CadRemit", " usd ", " usd ", 1000, now
  );

  assert.equal(result.fromCurrency, "USD");
  assert.equal(result.toCurrency, "USD");
  assert.equal(result.status, "eligible");
  assert.equal(result.eligible, true);
  assert.equal(result.allowEstimate, true);
});

test("CadRemit USD-USD expired evidence permits only provisional estimates", () => {
  const expiry =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000;

  const result = evaluateEstimatedCorridor(
    "CadRemit", "USD", "USD", 1000, expiry + 1
  );

  assert.equal(result.status, "provisional");
  assert.equal(result.eligible, false);
  assert.equal(result.allowEstimate, true);
});

test("CadRemit USD-USD future-dated evidence cannot establish confirmed eligibility", () => {
  const result = evaluateEstimatedCorridor(
    "CadRemit",
    "USD",
    "USD",
    1000,
    Date.parse("2026-12-30T23:59:59Z")
  );

  assert.equal(result.status, "provisional");
  assert.equal(result.eligible, false);
  assert.equal(result.allowEstimate, true);
});

test("CadRemit EUR corridor filtering survives normalization", () => {
  for (const target of [" eur ", " usd ", " ngn "]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit", " eur ", target, 1000, now
    );

    assert.equal(result.fromCurrency, "EUR");
    assert.equal(
      result.toCurrency,
      target.trim().toUpperCase()
    );
    assert.equal(result.status, "eligible");
    assert.equal(result.eligible, true);
    assert.equal(result.allowEstimate, true);
  }
});

test("CadRemit EUR unverified corridor filtering survives normalization", () => {
  for (const target of [" cad ", " gbp "]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit", " eur ", target, 1000, now
    );

    assert.equal(result.fromCurrency, "EUR");
    assert.equal(
      result.toCurrency,
      target.trim().toUpperCase()
    );
    assert.equal(result.status, "unverified");
    assert.equal(result.eligible, false);
    assert.equal(result.allowEstimate, false);
  }
});

test("CadRemit EUR expired evidence permits only provisional estimates", () => {
  const expiry =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000;

  for (const target of ["EUR", "USD", "NGN"]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit", "EUR", target, 1000, expiry + 1
    );

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
    assert.equal(result.allowEstimate, true);
  }
});

test("CadRemit EUR future-dated evidence cannot establish confirmed eligibility", () => {
  const beforeVerification =
    Date.parse("2026-12-30T23:59:59Z");

  for (const target of ["EUR", "USD", "NGN"]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit",
      "EUR",
      target,
      1000,
      beforeVerification
    );

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
    assert.equal(result.allowEstimate, true);
  }
});

test("CadRemit NGN corridor filtering survives normalization", () => {
  for (const target of [" ngn ", " usd "]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit", " ngn ", target, 1000, now
    );

    assert.equal(result.fromCurrency, "NGN");
    assert.equal(
      result.toCurrency,
      target.trim().toUpperCase()
    );
    assert.equal(result.status, "eligible");
    assert.equal(result.eligible, true);
    assert.equal(result.allowEstimate, true);
  }
});

test("CadRemit NGN unverified corridor filtering survives normalization", () => {
  for (const target of [" cad ", " eur ", " gbp "]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit", " ngn ", target, 1000, now
    );

    assert.equal(result.fromCurrency, "NGN");
    assert.equal(
      result.toCurrency,
      target.trim().toUpperCase()
    );
    assert.equal(result.status, "unverified");
    assert.equal(result.eligible, false);
    assert.equal(result.allowEstimate, false);
  }
});

test("CadRemit NGN expired evidence permits only provisional estimates", () => {
  const expiry =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000;

  for (const target of ["NGN", "USD"]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit", "NGN", target, 1000, expiry + 1
    );

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
    assert.equal(result.allowEstimate, true);
  }
});

test("CadRemit NGN future-dated evidence cannot establish confirmed eligibility", () => {
  const beforeVerification =
    Date.parse("2026-12-30T23:59:59Z");

  for (const target of ["NGN", "USD"]) {
    const result = evaluateEstimatedCorridor(
      "CadRemit",
      "NGN",
      target,
      1000,
      beforeVerification
    );

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
    assert.equal(result.allowEstimate, true);
  }
});
