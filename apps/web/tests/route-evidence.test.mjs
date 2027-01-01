import "./register-ts-resolver.mjs";

import test from "node:test";
import assert from "node:assert/strict";

import {
  providerRoutes,
  additionalProviderRoutes,
  cadRemitRoutes,
  getProviderRoute
} from "../app/lib/providers/route-config.ts";

const {
  getRouteEvidence,
  hasConfirmedExternalTransfer: checkExternalTransfer,
  hasDocumentedPricing: checkDocumentedPricing
} = await import("../app/lib/providers/route-evidence.ts");

const evaluationTime =
  Date.parse("2026-12-31T23:59:59Z");

function hasConfirmedExternalTransfer(evidence) {
  return checkExternalTransfer(
    evidence,
    evaluationTime
  );
}

function hasDocumentedPricing(evidence) {
  return checkDocumentedPricing(
    evidence,
    evaluationTime
  );
}

const routes = [
  ...providerRoutes,
  ...additionalProviderRoutes,
  ...cadRemitRoutes
];

const confirmed = {
  provider: "Test Provider",
  fromCurrency: "CAD",
  toCurrency: "USD",
  evidenceStatus: "confirmed",
  transactionType: "external_transfer",
  pricingStatus: "documented",
  sourceUrl: "https://example.com",
  verifiedAt: "2026-12-28",
  reviewRequired: false
};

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

test("unconfirmed routes require evidence review", () => {
  for (const route of routes) {
    assert.equal(
      getRouteEvidence(route).reviewRequired,
      !isConfirmedRoute(route)
    );
  }
});

test("supported routes have correct evidence classifications", () => {
  for (const route of routes.filter(
    r => r.status === "supported"
  )) {
    assert.equal(
      getRouteEvidence(route).evidenceStatus,
      isConfirmedRoute(route)
        ? "confirmed"
        : "provisional"
    );
  }
});

test("unverified routes retain unverified evidence", () => {
  for (const route of routes.filter(
    r => r.status === "unverified"
  )) {
    assert.equal(
      getRouteEvidence(route).evidenceStatus,
      "unverified"
    );
  }
});

test("unconfirmed evidence has no verification date", () => {
  for (const route of routes) {
    assert.equal(
      getRouteEvidence(route).verifiedAt,
      isConfirmedRoute(route)
        ? "2026-12-31"
        : null
    );
  }
});

test("CadRemit NGN pricing conflict is preserved", () => {
  const route = getProviderRoute(
    "CadRemit", "NGN", "NGN"
  );

  assert.equal(
    getRouteEvidence(route).pricingStatus,
    "conflicting"
  );
});

test("other route pricing remains unknown", () => {
  const route = getProviderRoute(
    "CadRemit", "CAD", "NGN"
  );

  assert.equal(
    getRouteEvidence(route).pricingStatus,
    "unknown"
  );
});

test("confirmed external transfer passes safeguard", () => {
  assert.equal(
    hasConfirmedExternalTransfer(confirmed),
    true
  );
});

test("provisional evidence fails safeguard", () => {
  assert.equal(
    hasConfirmedExternalTransfer({
      ...confirmed,
      evidenceStatus: "provisional"
    }),
    false
  );
});

test("unverified evidence fails safeguard", () => {
  assert.equal(
    hasConfirmedExternalTransfer({
      ...confirmed,
      evidenceStatus: "unverified"
    }),
    false
  );
});

test("wallet conversions fail external transfer safeguard", () => {
  assert.equal(
    hasConfirmedExternalTransfer({
      ...confirmed,
      transactionType: "wallet_conversion"
    }),
    false
  );
});

test("internal transfers fail external transfer safeguard", () => {
  assert.equal(
    hasConfirmedExternalTransfer({
      ...confirmed,
      transactionType: "internal_transfer"
    }),
    false
  );
});

test("unknown transaction types fail safeguard", () => {
  assert.equal(
    hasConfirmedExternalTransfer({
      ...confirmed,
      transactionType: "unknown"
    }),
    false
  );
});

test("pending review prevents confirmation", () => {
  assert.equal(
    hasConfirmedExternalTransfer({
      ...confirmed,
      reviewRequired: true
    }),
    false
  );
});

test("missing verification date prevents confirmation", () => {
  for (const verifiedAt of [null, "", " "]) {
    assert.equal(
      hasConfirmedExternalTransfer({
        ...confirmed,
        verifiedAt
      }),
      false
    );
  }
});

test("documented pricing passes pricing safeguard", () => {
  assert.equal(
    hasDocumentedPricing(confirmed),
    true
  );
});

test("unknown and conflicting pricing fail safeguard", () => {
  for (const pricingStatus of [
    "unknown",
    "conflicting"
  ]) {
    assert.equal(
      hasDocumentedPricing({
        ...confirmed,
        pricingStatus
      }),
      false
    );
  }
});

test("provisional evidence cannot establish documented pricing", () => {
  assert.equal(
    hasDocumentedPricing({
      ...confirmed,
      evidenceStatus: "provisional"
    }),
    false
  );
});

test("only verified registry routes pass confirmation safeguards", () => {
  for (const route of routes) {
    const evidence = getRouteEvidence(route);

    assert.equal(
      hasConfirmedExternalTransfer(evidence),
      isConfirmedRoute(route)
    );

    assert.equal(
      hasDocumentedPricing(evidence),
      isConfirmedRoute(route) &&
        (
          (route.fromCurrency === "CAD" &&
            route.toCurrency === "CAD") ||
          (route.fromCurrency === "EUR" &&
            route.toCurrency === "EUR")
        )
    );
  }
});


test("exactly nine registered routes are confirmed", () => {
  const confirmedRoutes = routes.filter(
    route => hasConfirmedExternalTransfer(
      getRouteEvidence(route)
    )
  );

  assert.equal(confirmedRoutes.length, 9);

  assert.deepEqual(
    confirmedRoutes.map(route =>
      route.fromCurrency + "-" + route.toCurrency
    ).sort(),
    [
        "CAD-CAD",
        "CAD-NGN",
        "CAD-USD",
        "EUR-EUR",
        "EUR-NGN",
        "EUR-USD",
      "NGN-NGN",
      "NGN-USD",
      "USD-USD"
      ]
  );

  assert.ok(
    confirmedRoutes.every(
      route => route.provider === "CadRemit"
    )
  );
});

test("CadRemit confirmation expires after 90 days", () => {
  const evidence = getRouteEvidence(
    getProviderRoute("CadRemit", "CAD", "CAD")
  );

  const verifiedAt = Date.parse(
    "2026-12-31T00:00:00Z"
  );

  const expiry =
    verifiedAt + 90 * 24 * 60 * 60 * 1000;

  assert.equal(
    checkExternalTransfer(evidence, expiry),
    true
  );

  assert.equal(
    checkExternalTransfer(evidence, expiry + 1),
    false
  );
});

test("CadRemit evidence cannot be used before verification", () => {
  const evidence = getRouteEvidence(
    getProviderRoute("CadRemit", "CAD", "CAD")
  );

  assert.equal(
    checkExternalTransfer(
      evidence,
      Date.parse("2026-12-30T23:59:59Z")
    ),
    false
  );
});

test("CadRemit restricted USD routes retain unsupported status", () => {
  for (const target of ["CAD", "EUR", "NGN"]) {
    const route = getProviderRoute("CadRemit", "USD", target);

    assert.ok(route);
    assert.equal(route.status, "unsupported");
  }
});

test("unsupported routes receive unverified evidence", () => {
  const unsupported = routes.filter(
    route => route.status === "unsupported"
  );

  assert.ok(unsupported.length >= 3);

  for (const route of unsupported) {
    const evidence = getRouteEvidence(route);

    assert.equal(evidence.evidenceStatus, "unverified");
    assert.equal(evidence.transactionType, "unknown");
    assert.equal(evidence.verifiedAt, null);
    assert.equal(evidence.reviewRequired, true);
  }
});

test("restricted CadRemit USD routes fail external transfer safeguards", () => {
  for (const target of ["CAD", "EUR", "NGN"]) {
    const route = getProviderRoute("CadRemit", "USD", target);
    const evidence = getRouteEvidence(route);

    assert.equal(hasConfirmedExternalTransfer(evidence), false);
    assert.equal(hasDocumentedPricing(evidence), false);
  }
});

test("CadRemit USD-USD has confirmed external transfer evidence", () => {
  const route = getProviderRoute("CadRemit", "USD", "USD");
  const evidence = getRouteEvidence(route);

  assert.equal(route.status, "supported");
  assert.equal(evidence.evidenceStatus, "confirmed");
  assert.equal(evidence.transactionType, "external_transfer");
  assert.equal(evidence.reviewRequired, false);
  assert.equal(evidence.verifiedAt, "2026-12-31");
  assert.equal(hasConfirmedExternalTransfer(evidence), true);
});

test("CadRemit USD-GBP retains unverified evidence", () => {
  const route = getProviderRoute("CadRemit", "USD", "GBP");
  const evidence = getRouteEvidence(route);

  assert.equal(route.status, "unverified");
  assert.equal(evidence.evidenceStatus, "unverified");
  assert.equal(hasConfirmedExternalTransfer(evidence), false);
});

test("CadRemit USD restrictions preserve confirmed CAD evidence", () => {
  for (const target of ["CAD", "USD", "NGN"]) {
    const route = getProviderRoute("CadRemit", "CAD", target);
    const evidence = getRouteEvidence(route);

    assert.equal(route.status, "supported");
    assert.equal(evidence.evidenceStatus, "confirmed");
    assert.equal(hasConfirmedExternalTransfer(evidence), true);
  }
});

test("CadRemit USD-USD uses the USD Transactions source", () => {
  const route = getProviderRoute("CadRemit", "USD", "USD");
  const evidence = getRouteEvidence(route);

  const expectedSource =
    "https://support.cadremit.com/portal/en/kb/articles/usd-transactions";

  assert.equal(route.sourceUrl, expectedSource);
  assert.equal(evidence.sourceUrl, expectedSource);
});

test("CadRemit USD-USD records the US destination restriction", () => {
  const route = getProviderRoute("CadRemit", "USD", "USD");

  assert.equal(route.destinationCountry, "US");
  assert.equal(route.sourceCountry, undefined);
  assert.match(route.notes, /US-domiciled USD accounts/i);
});

test("CadRemit USD-USD external transfer confirmation does not establish documented pricing", () => {
  const evidence = getRouteEvidence(
    getProviderRoute("CadRemit", "USD", "USD")
  );

  assert.equal(evidence.pricingStatus, "unknown");
  assert.equal(hasConfirmedExternalTransfer(evidence), true);
  assert.equal(hasDocumentedPricing(evidence), false);
});

test("CadRemit restricted USD routes use the USD Transactions source", () => {
  const expectedSource =
    "https://support.cadremit.com/portal/en/kb/articles/usd-transactions";

  for (const target of ["CAD", "EUR", "NGN"]) {
    const route = getProviderRoute("CadRemit", "USD", target);
    const evidence = getRouteEvidence(route);

    assert.equal(route.sourceUrl, expectedSource);
    assert.equal(evidence.sourceUrl, expectedSource);
    assert.equal(route.status, "unsupported");
    assert.equal(evidence.evidenceStatus, "unverified");
    assert.equal(hasConfirmedExternalTransfer(evidence), false);
    assert.equal(hasDocumentedPricing(evidence), false);
  }
});

test("CadRemit USD-USD confirmation expires after 90 days", () => {
  const evidence = getRouteEvidence(
    getProviderRoute("CadRemit", "USD", "USD")
  );

  const expiry =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000;

  assert.equal(checkExternalTransfer(evidence, expiry), true);
  assert.equal(checkExternalTransfer(evidence, expiry + 1), false);
});

test("CadRemit USD-USD evidence cannot be used before verification", () => {
  const evidence = getRouteEvidence(
    getProviderRoute("CadRemit", "USD", "USD")
  );

  assert.equal(
    checkExternalTransfer(
      evidence,
      Date.parse("2026-12-30T23:59:59Z")
    ),
    false
  );
});

test("CadRemit EUR routes have confirmed external transfer evidence", () => {
  for (const target of ["EUR", "USD", "NGN"]) {
    const route = getProviderRoute("CadRemit", "EUR", target);
    const evidence = getRouteEvidence(route);

    assert.equal(route.status, "supported");
    assert.equal(evidence.provider, "CadRemit");
    assert.equal(evidence.fromCurrency, "EUR");
    assert.equal(evidence.toCurrency, target);
    assert.equal(evidence.evidenceStatus, "confirmed");
    assert.equal(evidence.transactionType, "external_transfer");
    assert.equal(evidence.reviewRequired, false);
    assert.equal(evidence.verifiedAt, "2026-12-31");
    assert.equal(hasConfirmedExternalTransfer(evidence), true);
  }
});

test("CadRemit EUR routes use the EUR Transactions source", () => {
  const expectedSource =
    "https://support.cadremit.com/portal/en/kb/articles/eur-transactions";

  for (const target of ["EUR", "USD", "NGN", "CAD", "GBP"]) {
    const route = getProviderRoute("CadRemit", "EUR", target);
    const evidence = getRouteEvidence(route);

    assert.equal(route.sourceUrl, expectedSource);
    assert.equal(evidence.sourceUrl, expectedSource);
  }
});

test("CadRemit EUR cross-currency routes record destination restrictions", () => {
  const usd = getProviderRoute("CadRemit", "EUR", "USD");
  const ngn = getProviderRoute("CadRemit", "EUR", "NGN");

  assert.equal(usd.destinationCountry, "US");
  assert.equal(ngn.destinationCountry, "NG");
  assert.equal(usd.sourceCountry, undefined);
  assert.equal(ngn.sourceCountry, undefined);
});

test("CadRemit EUR-EUR has documented pricing evidence", () => {
  const evidence = getRouteEvidence(
    getProviderRoute("CadRemit", "EUR", "EUR")
  );

  assert.equal(evidence.pricingStatus, "documented");
  assert.equal(hasConfirmedExternalTransfer(evidence), true);
  assert.equal(hasDocumentedPricing(evidence), true);
});

test("CadRemit EUR cross-currency confirmation does not establish complete pricing", () => {
  for (const target of ["USD", "NGN"]) {
    const evidence = getRouteEvidence(
      getProviderRoute("CadRemit", "EUR", target)
    );

    assert.equal(evidence.pricingStatus, "unknown");
    assert.equal(hasConfirmedExternalTransfer(evidence), true);
    assert.equal(hasDocumentedPricing(evidence), false);
  }
});

test("CadRemit EUR-CAD and EUR-GBP retain unverified evidence", () => {
  for (const target of ["CAD", "GBP"]) {
    const route = getProviderRoute("CadRemit", "EUR", target);
    const evidence = getRouteEvidence(route);

    assert.equal(route.status, "unverified");
    assert.equal(evidence.evidenceStatus, "unverified");
    assert.equal(evidence.transactionType, "unknown");
    assert.equal(evidence.pricingStatus, "unknown");
    assert.equal(evidence.verifiedAt, null);
    assert.equal(evidence.reviewRequired, true);
    assert.equal(hasConfirmedExternalTransfer(evidence), false);
    assert.equal(hasDocumentedPricing(evidence), false);
  }
});

test("CadRemit EUR confirmation expires after 90 days", () => {
  const expiry =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000;

  for (const target of ["EUR", "USD", "NGN"]) {
    const evidence = getRouteEvidence(
      getProviderRoute("CadRemit", "EUR", target)
    );

    assert.equal(checkExternalTransfer(evidence, expiry), true);
    assert.equal(checkExternalTransfer(evidence, expiry + 1), false);

    assert.equal(
      checkDocumentedPricing(evidence, expiry),
      target === "EUR"
    );

    assert.equal(
      checkDocumentedPricing(evidence, expiry + 1),
      false
    );
  }
});

test("CadRemit EUR evidence cannot be used before verification", () => {
  const beforeVerification =
    Date.parse("2026-12-30T23:59:59Z");

  for (const target of ["EUR", "USD", "NGN"]) {
    const evidence = getRouteEvidence(
      getProviderRoute("CadRemit", "EUR", target)
    );

    assert.equal(
      checkExternalTransfer(evidence, beforeVerification),
      false
    );

    assert.equal(
      checkDocumentedPricing(evidence, beforeVerification),
      false
    );
  }
});

test("CadRemit NGN routes have confirmed external transfer evidence", () => {
  for (const target of ["NGN", "USD"]) {
    const route = getProviderRoute("CadRemit", "NGN", target);
    const evidence = getRouteEvidence(route);

    assert.equal(route.status, "supported");
    assert.equal(evidence.provider, "CadRemit");
    assert.equal(evidence.fromCurrency, "NGN");
    assert.equal(evidence.toCurrency, target);
    assert.equal(evidence.evidenceStatus, "confirmed");
    assert.equal(evidence.transactionType, "external_transfer");
    assert.equal(evidence.reviewRequired, false);
    assert.equal(evidence.verifiedAt, "2026-12-31");
    assert.equal(hasConfirmedExternalTransfer(evidence), true);
  }
});

test("CadRemit NGN routes use the Naira Transactions source", () => {
  const expectedSource =
    "https://support.cadremit.com/portal/en/kb/articles/naira-transactions";

  for (const target of ["NGN", "USD", "CAD", "EUR", "GBP"]) {
    const route = getProviderRoute("CadRemit", "NGN", target);
    const evidence = getRouteEvidence(route);

    assert.equal(route.sourceUrl, expectedSource);
    assert.equal(evidence.sourceUrl, expectedSource);
  }
});

test("CadRemit NGN routes record destination restrictions", () => {
  const ngn = getProviderRoute("CadRemit", "NGN", "NGN");
  const usd = getProviderRoute("CadRemit", "NGN", "USD");

  assert.equal(ngn.destinationCountry, "NG");
  assert.equal(usd.destinationCountry, "US");
  assert.equal(ngn.sourceCountry, undefined);
  assert.equal(usd.sourceCountry, undefined);
});

test("CadRemit NGN-NGN confirmed corridor retains conflicting pricing", () => {
  const evidence = getRouteEvidence(
    getProviderRoute("CadRemit", "NGN", "NGN")
  );

  assert.equal(evidence.pricingStatus, "conflicting");
  assert.equal(hasConfirmedExternalTransfer(evidence), true);
  assert.equal(hasDocumentedPricing(evidence), false);
});

test("CadRemit NGN-USD confirmation does not establish documented pricing", () => {
  const evidence = getRouteEvidence(
    getProviderRoute("CadRemit", "NGN", "USD")
  );

  assert.equal(evidence.pricingStatus, "unknown");
  assert.equal(hasConfirmedExternalTransfer(evidence), true);
  assert.equal(hasDocumentedPricing(evidence), false);
});

test("CadRemit NGN-CAD, NGN-EUR and NGN-GBP retain unverified evidence", () => {
  for (const target of ["CAD", "EUR", "GBP"]) {
    const route = getProviderRoute("CadRemit", "NGN", target);
    const evidence = getRouteEvidence(route);

    assert.equal(route.status, "unverified");
    assert.equal(evidence.evidenceStatus, "unverified");
    assert.equal(evidence.transactionType, "unknown");
    assert.equal(evidence.pricingStatus, "unknown");
    assert.equal(evidence.verifiedAt, null);
    assert.equal(evidence.reviewRequired, true);
    assert.equal(hasConfirmedExternalTransfer(evidence), false);
    assert.equal(hasDocumentedPricing(evidence), false);
  }
});

test("CadRemit NGN confirmation expires after 90 days", () => {
  const expiry =
    Date.parse("2026-12-31T00:00:00Z") +
    90 * 24 * 60 * 60 * 1000;

  for (const target of ["NGN", "USD"]) {
    const evidence = getRouteEvidence(
      getProviderRoute("CadRemit", "NGN", target)
    );

    assert.equal(checkExternalTransfer(evidence, expiry), true);
    assert.equal(checkExternalTransfer(evidence, expiry + 1), false);
    assert.equal(checkDocumentedPricing(evidence, expiry), false);
    assert.equal(checkDocumentedPricing(evidence, expiry + 1), false);
  }
});

test("CadRemit NGN evidence cannot be used before verification", () => {
  const beforeVerification =
    Date.parse("2026-12-30T23:59:59Z");

  for (const target of ["NGN", "USD"]) {
    const evidence = getRouteEvidence(
      getProviderRoute("CadRemit", "NGN", target)
    );

    assert.equal(
      checkExternalTransfer(evidence, beforeVerification),
      false
    );

    assert.equal(
      checkDocumentedPricing(evidence, beforeVerification),
      false
    );
  }
});
