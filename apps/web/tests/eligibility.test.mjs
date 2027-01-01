import "./register-ts-resolver.mjs";

import test from "node:test";
import assert from "node:assert/strict";

const { evaluateProviderEligibility } = await import(
  "../app/lib/providers/eligibility.ts"
);

const {
  providerRoutes,
  additionalProviderRoutes,
  cadRemitRoutes
} = await import(
  "../app/lib/providers/route-config.ts"
);

const now = Date.parse("2026-12-31T23:59:59Z");

function evaluate(
  provider = "Remitly",
  from = "CAD",
  to = "NGN",
  amount = 1000,
  time = now
) {
  return evaluateProviderEligibility(
    provider, from, to, amount, time
  );
}

const confirmedPairs = new Set([
  "CAD-CAD",
  "CAD-USD",
  "CAD-NGN",
  "USD-USD",
  "EUR-EUR",
  "EUR-USD",
  "EUR-NGN",
  "NGN-NGN",
  "NGN-USD"
]);

function isConfirmedRoute(route) {
  return (
    route.provider === "CadRemit" &&
    confirmedPairs.has(
      route.fromCurrency + "-" + route.toCurrency
    )
  );
}

for (const pair of confirmedPairs) {
  const [from, to] = pair.split("-");

  test("CadRemit " + pair + " is eligible", () => {
    const result = evaluate("CadRemit", from, to);

    assert.equal(result.status, "eligible");
    assert.equal(result.eligible, true);
  });
}

const provisionalRoutes = [
  ["Remitly", "CAD", "NGN"],
  ["Western Union", "CAD", "NGN"],
  ["WorldRemit", "CAD", "NGN"],
  ["LemFi", "CAD", "NGN"],
  ["LemFi", "USD", "NGN"],
  ["Xe Money Transfer", "CAD", "NGN"],
  ["Remitly", "CAD", "USD"],
  ["Western Union", "CAD", "USD"],
  ["WorldRemit", "CAD", "USD"],
  ["Xe Money Transfer", "CAD", "USD"],
  ["MoneyGram", "CAD", "USD"]
];

for (const [provider, from, to] of provisionalRoutes) {
  test(provider + " " + from + "-" + to + " remains provisional", () => {
    const result = evaluate(provider, from, to);

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
  });
}

const unverifiedRoutes = [
  ["MoneyGram", "CAD", "NGN"],
  ["CurrencyFair", "CAD", "NGN"],
  ["CadRemit", "GBP", "NGN"],
  ["CadRemit", "NGN", "GBP"],
  ["CadRemit", "NGN", "CAD"],
  ["CadRemit", "NGN", "EUR"],
  ["CadRemit", "EUR", "CAD"],
  ["CadRemit", "EUR", "GBP"],
  ["Remitly", "NGN", "CAD"],
  ["Unknown Provider", "CAD", "USD"]
];

for (const [provider, from, to] of unverifiedRoutes) {
  test(provider + " " + from + "-" + to + " remains unverified", () => {
    const result = evaluate(provider, from, to);

    assert.equal(result.status, "unverified");
    assert.equal(result.eligible, false);
  });
}

test("normalizes currency codes and whitespace", () => {
  const result = evaluate("Remitly", " cad ", " ngn ");

  assert.equal(result.fromCurrency, "CAD");
  assert.equal(result.toCurrency, "NGN");
  assert.equal(result.status, "provisional");
});

test("preserves provider identity", () => {
  assert.equal(evaluate().provider, "Remitly");
});

test("rejects unsupported source currencies", () => {
  assert.equal(
    evaluate("Remitly", "JPY", "NGN").status,
    "invalid_request"
  );
});

test("rejects unsupported target currencies", () => {
  assert.equal(
    evaluate("Remitly", "CAD", "AUD").status,
    "invalid_request"
  );
});

test("rejects empty currency codes", () => {
  assert.equal(
    evaluate("Remitly", "", "NGN").status,
    "invalid_request"
  );
});

test("rejects non-string currency inputs", () => {
  for (const currency of [null, 123, {}, []]) {
    assert.equal(
      evaluate("Remitly", currency, "NGN").status,
      "invalid_request"
    );

    assert.equal(
      evaluate("Remitly", "CAD", currency).status,
      "invalid_request"
    );
  }
});

test("rejects empty provider names", () => {
  for (const provider of ["", " "]) {
    assert.equal(
      evaluate(provider).status,
      "invalid_request"
    );
  }
});

test("rejects non-string provider names", () => {
  for (const provider of [null, 123, {}, []]) {
    assert.equal(
      evaluate(provider).status,
      "invalid_request"
    );
  }
});

test("rejects zero transfer amounts", () => {
  assert.equal(
    evaluate("Remitly", "CAD", "NGN", 0).status,
    "invalid_request"
  );
});

test("rejects negative transfer amounts", () => {
  assert.equal(
    evaluate("Remitly", "CAD", "NGN", -100).status,
    "invalid_request"
  );
});

test("rejects nonfinite transfer amounts", () => {
  for (const amount of [NaN, Infinity, -Infinity]) {
    assert.equal(
      evaluate("Remitly", "CAD", "NGN", amount).status,
      "invalid_request"
    );
  }
});

test("rejects string transfer amounts", () => {
  assert.equal(
    evaluate("Remitly", "CAD", "NGN", "1000").status,
    "invalid_request"
  );
});

test("rejects invalid evaluation times", () => {
  for (const time of [NaN, Infinity, -Infinity]) {
    assert.equal(
      evaluate("Remitly", "CAD", "NGN", 1000, time).status,
      "invalid_request"
    );
  }
});

test("same-currency availability is not automatically assumed", () => {
  assert.equal(
    evaluate("Remitly", "CAD", "CAD").status,
    "unverified"
  );
});

test("CadRemit NGN-NGN has confirmed corridor eligibility", () => {
  const result = evaluate("CadRemit", "NGN", "NGN");

  assert.equal(result.status, "eligible");
  assert.equal(result.eligible, true);
});

test("Wise is not automatically approved by the estimated route registry", () => {
  assert.equal(
    evaluate("Wise", "CAD", "NGN").status,
    "unverified"
  );
});

test("all registered routes have consistent eligibility classifications", () => {
  const routes = [
    ...providerRoutes,
    ...additionalProviderRoutes,
    ...cadRemitRoutes
  ];

  for (const route of routes) {
    const result = evaluate(
      route.provider,
      route.fromCurrency,
      route.toCurrency
    );

    const expected =
      route.status === "unsupported"
        ? "unsupported"
        : route.status === "unverified"
          ? "unverified"
          : isConfirmedRoute(route)
            ? "eligible"
            : "provisional";

    assert.equal(result.status, expected);
    assert.equal(
      result.eligible,
      expected === "eligible"
    );
  }
});

test("only confirmed registered routes are eligible", () => {
  const routes = [
    ...providerRoutes,
    ...additionalProviderRoutes,
    ...cadRemitRoutes
  ];

  for (const route of routes) {
    assert.equal(
      evaluate(
        route.provider,
        route.fromCurrency,
        route.toCurrency
      ).eligible,
      isConfirmedRoute(route)
    );
  }
});

test("eligibility results include an explanatory reason", () => {
  const results = [
    evaluate(),
    evaluate("Unknown Provider"),
    evaluate("Remitly", "CAD", "NGN", 0)
  ];

  for (const result of results) {
    assert.equal(typeof result.reason, "string");
    assert.ok(result.reason.trim().length > 0);
  }
});


test("expired CadRemit evidence returns provisional eligibility", () => {
  const result = evaluate(
    "CadRemit",
    "CAD",
    "CAD",
    1000,
    Date.parse("2026-12-31T00:00:00Z") +
      90 * 24 * 60 * 60 * 1000 + 1
  );

  assert.equal(result.status, "provisional");
  assert.equal(result.eligible, false);
});

test("reverse CadRemit USD-CAD corridor is unsupported", () => {
  const result = evaluate(
    "CadRemit", "USD", "CAD"
  );

  assert.equal(result.status, "unsupported");
  assert.equal(result.eligible, false);
});

test("CadRemit USD-EUR corridor is unsupported", () => {
  const result = evaluate(
    "CadRemit", "USD", "EUR"
  );

  assert.equal(result.status, "unsupported");
  assert.equal(result.eligible, false);
});

test("CadRemit USD-NGN corridor is unsupported", () => {
  const result = evaluate(
    "CadRemit", "USD", "NGN"
  );

  assert.equal(result.status, "unsupported");
  assert.equal(result.eligible, false);
});

test("CadRemit USD restrictions survive currency normalization", () => {
  for (const target of [" cad ", " eur ", " ngn "]) {
    const result = evaluate(
      "CadRemit", " usd ", target
    );

    assert.equal(result.status, "unsupported");
    assert.equal(result.eligible, false);
  }
});

test("CadRemit USD-USD has confirmed corridor eligibility", () => {
  const result = evaluate(
    "CadRemit", "USD", "USD"
  );

  assert.equal(result.status, "eligible");
  assert.equal(result.eligible, true);
});

test("CadRemit USD-GBP remains unverified", () => {
  const result = evaluate(
    "CadRemit", "USD", "GBP"
  );

  assert.equal(result.status, "unverified");
  assert.equal(result.eligible, false);
});

test("CadRemit USD-USD confirmed eligibility survives normalization", () => {
  const result = evaluate(
    "CadRemit", " usd ", " usd "
  );

  assert.equal(result.fromCurrency, "USD");
  assert.equal(result.toCurrency, "USD");
  assert.equal(result.status, "eligible");
  assert.equal(result.eligible, true);
});

test("CadRemit USD-USD expired evidence returns provisional eligibility", () => {
  const result = evaluate(
    "CadRemit",
    "USD",
    "USD",
    1000,
    Date.parse("2026-12-31T00:00:00Z") +
      90 * 24 * 60 * 60 * 1000 + 1
  );

  assert.equal(result.status, "provisional");
  assert.equal(result.eligible, false);
});

test("CadRemit USD-USD evidence cannot establish eligibility before verification", () => {
  const result = evaluate(
    "CadRemit",
    "USD",
    "USD",
    1000,
    Date.parse("2026-12-30T23:59:59Z")
  );

  assert.equal(result.status, "provisional");
  assert.equal(result.eligible, false);
});

test("CadRemit EUR confirmed eligibility survives normalization", () => {
  for (const target of [" eur ", " usd ", " ngn "]) {
    const result = evaluate(
      "CadRemit", " eur ", target
    );

    assert.equal(result.fromCurrency, "EUR");
    assert.equal(
      result.toCurrency,
      target.trim().toUpperCase()
    );
    assert.equal(result.status, "eligible");
    assert.equal(result.eligible, true);
  }
});

test("CadRemit EUR unverified corridors survive normalization", () => {
  for (const target of [" cad ", " gbp "]) {
    const result = evaluate(
      "CadRemit", " eur ", target
    );

    assert.equal(result.fromCurrency, "EUR");
    assert.equal(
      result.toCurrency,
      target.trim().toUpperCase()
    );
    assert.equal(result.status, "unverified");
    assert.equal(result.eligible, false);
  }
});

test("CadRemit EUR expired evidence returns provisional eligibility", () => {
  const expiredAt =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000 + 1;

  for (const target of ["EUR", "USD", "NGN"]) {
    const result = evaluate(
      "CadRemit",
      "EUR",
      target,
      1000,
      expiredAt
    );

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
  }
});

test("CadRemit EUR evidence cannot establish eligibility before verification", () => {
  const beforeVerification =
    Date.parse("2026-12-30T23:59:59Z");

  for (const target of ["EUR", "USD", "NGN"]) {
    const result = evaluate(
      "CadRemit",
      "EUR",
      target,
      1000,
      beforeVerification
    );

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
  }
});

test("CadRemit NGN confirmed eligibility survives normalization", () => {
  for (const target of [" ngn ", " usd "]) {
    const result = evaluate(
      "CadRemit", " ngn ", target
    );

    assert.equal(result.fromCurrency, "NGN");
    assert.equal(
      result.toCurrency,
      target.trim().toUpperCase()
    );
    assert.equal(result.status, "eligible");
    assert.equal(result.eligible, true);
  }
});

test("CadRemit NGN unverified corridors survive normalization", () => {
  for (const target of [" cad ", " eur ", " gbp "]) {
    const result = evaluate(
      "CadRemit", " ngn ", target
    );

    assert.equal(result.fromCurrency, "NGN");
    assert.equal(
      result.toCurrency,
      target.trim().toUpperCase()
    );
    assert.equal(result.status, "unverified");
    assert.equal(result.eligible, false);
  }
});

test("CadRemit NGN expired evidence returns provisional eligibility", () => {
  const expiredAt =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000 + 1;

  for (const target of ["NGN", "USD"]) {
    const result = evaluate(
      "CadRemit",
      "NGN",
      target,
      1000,
      expiredAt
    );

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
  }
});

test("CadRemit NGN evidence cannot establish eligibility before verification", () => {
  const beforeVerification =
    Date.parse("2026-12-30T23:59:59Z");

  for (const target of ["NGN", "USD"]) {
    const result = evaluate(
      "CadRemit",
      "NGN",
      target,
      1000,
      beforeVerification
    );

    assert.equal(result.status, "provisional");
    assert.equal(result.eligible, false);
  }
});
