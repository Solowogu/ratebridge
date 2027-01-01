import test from "node:test";
import assert from "node:assert/strict";

import {
  providerPricingDefaults,
  routePricingRules,
  getProviderPricingDefault,
  getRoutePricingRule
} from "../app/lib/providers/pricing-config.ts";

const expected = [
  ["Remitly", 0.99, 3.99, "Minutes to 2 days"],
  ["Western Union", 0.98, 0, "Minutes to 3 days"],
  ["WorldRemit", 0.988, 3.49, "Minutes to 2 days"],
  ["Xe Money Transfer", 0.991, 2.99, "1 to 3 business days"],
  ["MoneyGram", 0.982, 4.99, "Minutes to 2 days"],
  ["CurrencyFair", 0.989, 4, "1 to 3 business days"],
  ["LemFi", 0.996, 0, "Usually within minutes"],
  ["CadRemit", 0.994, 0, "Instant to 2 days"]
];

test("registers all eight estimated providers", () => {
  assert.equal(providerPricingDefaults.length, 8);
});

test("provider pricing profiles are unique", () => {
  const names = providerPricingDefaults.map(
    rule => rule.provider
  );

  assert.equal(new Set(names).size, names.length);
});

for (const [provider, multiplier, fee, delivery] of expected) {
  test(provider + " preserves legacy pricing assumptions", () => {
    const rule = getProviderPricingDefault(provider);

    assert.ok(rule);
    assert.equal(rule.rateMultiplier, multiplier);
    assert.equal(rule.fee.type, "fixed");
    assert.equal(rule.fee.amount, fee);
    assert.equal(rule.fee.currency, "source");
    assert.equal(rule.deliveryTime, delivery);
  });
}

test("all legacy pricing remains estimated", () => {
  for (const rule of providerPricingDefaults) {
    assert.equal(rule.evidenceStatus, "estimated");
  }
});

test("legacy pricing has no verified commercial source", () => {
  for (const rule of providerPricingDefaults) {
    assert.equal(rule.sourceUrl, null);
    assert.equal(rule.verifiedAt, null);
  }
});

test("all legacy pricing uses standard classification", () => {
  for (const rule of providerPricingDefaults) {
    assert.equal(rule.pricingType, "standard");
  }
});

test("legacy pricing does not claim corridor-specific support", () => {
  for (const rule of providerPricingDefaults) {
    assert.equal(rule.fromCurrency, undefined);
    assert.equal(rule.toCurrency, undefined);
  }
});

test("all legacy multipliers are finite and positive", () => {
  for (const rule of providerPricingDefaults) {
    assert.ok(Number.isFinite(rule.rateMultiplier));
    assert.ok(rule.rateMultiplier > 0);
    assert.ok(rule.rateMultiplier <= 1);
  }
});

test("all legacy fees are finite and nonnegative", () => {
  for (const rule of providerPricingDefaults) {
    assert.equal(rule.fee.type, "fixed");
    assert.ok(Number.isFinite(rule.fee.amount));
    assert.ok(rule.fee.amount >= 0);
  }
});

test("legacy profiles explicitly disclose unverified pricing", () => {
  for (const rule of providerPricingDefaults) {
    assert.match(rule.notes, /Not verified provider pricing/);
  }
});

test("unknown providers have no default pricing", () => {
  assert.equal(
    getProviderPricingDefault("Unknown Provider"),
    undefined
  );
});

test("Wise remains outside estimated pricing configuration", () => {
  assert.equal(
    getProviderPricingDefault("Wise"),
    undefined
  );
});

test("route-specific pricing registry contains CadRemit CAD-CAD", () => {
  assert.equal(routePricingRules.length, 9);

  const rule = getRoutePricingRule(
    "CadRemit", "CAD", "CAD"
  );

  assert.ok(rule);
  assert.equal(rule.rateMultiplier, 1);
  assert.equal(rule.fee.type, "fixed");
  assert.equal(rule.fee.amount, 3);
  assert.equal(rule.fee.currency, "CAD");
  assert.equal(rule.evidenceStatus, "estimated");
  assert.equal(rule.pricingType, "standard");
  assert.equal(rule.verifiedAt, null);
});

test("CadRemit route pricing normalizes currencies", () => {
  const rule = getRoutePricingRule(
    "CadRemit", " cad ", "cad"
  );

  assert.ok(rule);
  assert.equal(rule.fee.amount, 3);
});

test("CadRemit does not fabricate unconfigured cross-currency pricing", () => {
  for (const target of ["EUR", "GBP"]) {
    assert.equal(
      getRoutePricingRule("CadRemit", "CAD", target),
      undefined
    );
  }
});

test("missing route pricing does not fabricate a rule", () => {
  assert.equal(
    getRoutePricingRule("Remitly", "CAD", "NGN"),
    undefined
  );
});

test("unknown route pricing does not imply reverse support", () => {
  assert.equal(
    getRoutePricingRule("Remitly", "NGN", "CAD"),
    undefined
  );
});


test("all legacy profiles contain independent fee evidence", () => {
  for (const rule of providerPricingDefaults) {
    assert.ok(rule.feeEvidence);
    assert.equal(rule.feeEvidence.status, "estimated");
    assert.equal(rule.feeEvidence.sourceUrl, null);
    assert.equal(rule.feeEvidence.verifiedAt, null);
    assert.match(rule.feeEvidence.notes, /Not verified provider pricing/);
  }
});

test("all legacy profiles contain independent exchange-rate evidence", () => {
  for (const rule of providerPricingDefaults) {
    assert.ok(rule.exchangeRateEvidence);
    assert.equal(rule.exchangeRateEvidence.status, "estimated");
    assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
    assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
    assert.match(rule.exchangeRateEvidence.notes, /Not a verified provider exchange-rate margin/);
  }
});

test("CadRemit CAD-CAD retains documented fee evidence", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "CAD");

  assert.ok(rule);
  assert.ok(rule.feeEvidence);
  assert.equal(rule.feeEvidence.status, "documented");
  assert.equal(
    rule.feeEvidence.sourceUrl,
    "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
  );
  assert.equal(rule.feeEvidence.verifiedAt, "2026-12-31");
  assert.equal(rule.fee.amount, 3);
  assert.equal(rule.fee.currency, "CAD");
});

test("CadRemit CAD-CAD identifies mathematical exchange-rate identity", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "CAD");

  assert.ok(rule);
  assert.equal(rule.rateMultiplier, 1);
  assert.ok(rule.exchangeRateEvidence);
  assert.equal(rule.exchangeRateEvidence.status, "estimated");
  assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
  assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
  assert.match(
    rule.exchangeRateEvidence.notes,
    /Same-currency mathematical identity/
  );
});

test("CadRemit CAD-CAD overall pricing remains estimated", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "CAD");

  assert.ok(rule);
  assert.equal(rule.evidenceStatus, "estimated");
  assert.equal(rule.verifiedAt, null);
  assert.match(rule.notes, /Not a live provider quote/);
});

test("CadRemit CAD-CAD discloses unverified fee application", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "CAD");

  assert.ok(rule);
  assert.match(
    rule.notes,
    /assumes the fee is deducted from the transfer budget/
  );
  assert.match(
    rule.notes,
    /Fee application remains unverified/
  );
});


test("CadRemit CAD-NGN has dedicated corridor pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "NGN");

  assert.ok(rule);
  assert.equal(rule.provider, "CadRemit");
  assert.equal(rule.fromCurrency, "CAD");
  assert.equal(rule.toCurrency, "NGN");
  assert.equal(rule.pricingType, "standard");
  assert.equal(rule.rateMultiplier, 0.994);
});

test("CadRemit CAD-NGN has documented zero transfer fee", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "NGN");

  assert.ok(rule);
  assert.equal(rule.fee.type, "fixed");
  assert.equal(rule.fee.amount, 0);
  assert.equal(rule.fee.currency, "NGN");
  assert.ok(rule.feeEvidence);
  assert.equal(rule.feeEvidence.status, "documented");
  assert.equal(
    rule.feeEvidence.sourceUrl,
    "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
  );
  assert.equal(rule.feeEvidence.verifiedAt, "2026-12-31");
});

test("CadRemit CAD-NGN retains estimated exchange-rate evidence", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "NGN");

  assert.ok(rule);
  assert.ok(rule.exchangeRateEvidence);
  assert.equal(rule.exchangeRateEvidence.status, "estimated");
  assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
  assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
  assert.match(
    rule.exchangeRateEvidence.notes,
    /Not a verified provider exchange-rate margin/
  );
});

test("CadRemit CAD-NGN overall pricing remains estimated", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "NGN");

  assert.ok(rule);
  assert.equal(rule.evidenceStatus, "estimated");
  assert.equal(rule.verifiedAt, null);
  assert.match(rule.notes, /Not a live provider quote/);
});

test("CadRemit CAD-NGN delivery is provider-reported", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "NGN");

  assert.ok(rule);
  assert.equal(
    rule.deliveryTime,
    "Instant, according to CadRemit"
  );
  assert.match(rule.notes, /not guaranteed/);
});

test("CadRemit CAD-NGN pricing does not imply reverse pricing", () => {
  assert.equal(
    getRoutePricingRule("CadRemit", "NGN", "CAD"),
    undefined
  );
});

test("CadRemit CAD-NGN pricing normalizes currency codes", () => {
  const rule = getRoutePricingRule(
    "CadRemit", " cad ", " ngn "
  );

  assert.ok(rule);
  assert.equal(rule.fromCurrency, "CAD");
  assert.equal(rule.toCurrency, "NGN");
  assert.equal(rule.fee.amount, 0);
});

test("CadRemit domestic and cross-currency pricing remain independent", () => {
  const domestic = getRoutePricingRule("CadRemit", "CAD", "CAD");
  const crossCurrency = getRoutePricingRule("CadRemit", "CAD", "NGN");

  assert.ok(domestic);
  assert.ok(crossCurrency);

  assert.equal(domestic.fee.amount, 3);
  assert.equal(domestic.fee.currency, "CAD");
  assert.equal(domestic.rateMultiplier, 1);

  assert.equal(crossCurrency.fee.amount, 0);
  assert.equal(crossCurrency.fee.currency, "NGN");
  assert.equal(crossCurrency.rateMultiplier, 0.994);
});


test("CadRemit CAD-USD has dedicated conditional pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "USD");

  assert.ok(rule);
  assert.equal(rule.provider, "CadRemit");
  assert.equal(rule.fromCurrency, "CAD");
  assert.equal(rule.toCurrency, "USD");
  assert.equal(rule.pricingType, "standard");
});

test("CadRemit CAD-USD does not assume a fixed transfer fee", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "USD");

  assert.ok(rule);
  assert.equal(rule.fee.type, "unknown");
  assert.equal(rule.fee.amount, undefined);
  assert.equal(rule.evidenceStatus, "unknown");
  assert.equal(rule.verifiedAt, null);
});

test("CadRemit CAD-USD records both published fee conditions", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "USD");

  assert.ok(rule);
  assert.ok(rule.feeEvidence);
  assert.equal(rule.feeEvidence.status, "unknown");
  assert.equal(rule.feeEvidence.verifiedAt, null);
  assert.equal(
    rule.feeEvidence.sourceUrl,
    "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
  );
  assert.match(rule.feeEvidence.notes, /zero transfer fee/);
  assert.match(rule.feeEvidence.notes, /20 USD domestic wire/);
  assert.match(rule.feeEvidence.notes, /depends on the transfer method/);
});

test("CadRemit CAD-USD preserves estimated FX evidence", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "USD");

  assert.ok(rule);
  assert.equal(rule.rateMultiplier, 0.994);
  assert.ok(rule.exchangeRateEvidence);
  assert.equal(rule.exchangeRateEvidence.status, "estimated");
  assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
  assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
  assert.match(
    rule.exchangeRateEvidence.notes,
    /Not a verified provider exchange-rate margin/
  );
});

test("CadRemit CAD-USD requires pricing to be withheld", () => {
  const rule = getRoutePricingRule("CadRemit", "CAD", "USD");

  assert.ok(rule);
  assert.equal(
    rule.deliveryTime,
    "Depends on the transfer method"
  );
  assert.match(rule.notes, /Numerical pricing must be withheld/);
  assert.match(rule.notes, /Not a live provider quote/);
});

test("CadRemit CAD-USD conditional pricing normalizes currencies", () => {
  const rule = getRoutePricingRule("CadRemit", " cad ", " usd ");

  assert.ok(rule);
  assert.equal(rule.fromCurrency, "CAD");
  assert.equal(rule.toCurrency, "USD");
  assert.equal(rule.fee.type, "unknown");
});

test("CadRemit CAD-USD conditional pricing does not imply reverse pricing", () => {
  assert.equal(
    getRoutePricingRule("CadRemit", "USD", "CAD"),
    undefined
  );
});

test("CadRemit conditional USD pricing preserves other corridor rules", () => {
  const domestic = getRoutePricingRule("CadRemit", "CAD", "CAD");
  const nigeria = getRoutePricingRule("CadRemit", "CAD", "NGN");
  const usa = getRoutePricingRule("CadRemit", "CAD", "USD");

  assert.ok(domestic);
  assert.ok(nigeria);
  assert.ok(usa);

  assert.equal(domestic.fee.amount, 3);
  assert.equal(nigeria.fee.amount, 0);
  assert.equal(usa.fee.type, "unknown");

  assert.equal(domestic.evidenceStatus, "estimated");
  assert.equal(nigeria.evidenceStatus, "estimated");
  assert.equal(usa.evidenceStatus, "unknown");
});

test("CadRemit USD-USD has dedicated pricing", () => {
    const rule = getRoutePricingRule("CadRemit", "USD", "USD");

    assert.ok(rule);
    assert.equal(rule.provider, "CadRemit");
    assert.equal(rule.fromCurrency, "USD");
    assert.equal(rule.toCurrency, "USD");
    assert.equal(rule.pricingType, "standard");
});

test("CadRemit USD-USD overrides the legacy zero-fee assumption", () => {
    const rule = getRoutePricingRule("CadRemit", "USD", "USD");

    assert.ok(rule);
    assert.equal(rule.fee.type, "unknown");
    assert.equal(rule.fee.amount, undefined);
    assert.equal(rule.evidenceStatus, "unknown");
    assert.equal(rule.verifiedAt, null);
});

test("CadRemit USD-USD records published standard fee conditions", () => {
    const rule = getRoutePricingRule("CadRemit", "USD", "USD");

    assert.ok(rule.feeEvidence);
    assert.equal(rule.feeEvidence.status, "unknown");
    assert.equal(rule.feeEvidence.verifiedAt, null);
    assert.equal(
        rule.feeEvidence.sourceUrl,
        "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
    );
    assert.ok(rule.feeEvidence.notes.includes("0.9%"));
    assert.match(rule.feeEvidence.notes, /minimum of 3 USD/);
    assert.match(rule.feeEvidence.notes, /remain unverified/);
});

test("CadRemit USD-USD preserves mathematical exchange-rate identity", () => {
    const rule = getRoutePricingRule("CadRemit", "USD", "USD");

    assert.equal(rule.rateMultiplier, 1);
    assert.ok(rule.exchangeRateEvidence);
    assert.equal(rule.exchangeRateEvidence.status, "estimated");
    assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
    assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
    assert.match(
        rule.exchangeRateEvidence.notes,
        /Same-currency mathematical identity/
    );
});

test("CadRemit USD-USD withholds unresolved numerical pricing", () => {
    const rule = getRoutePricingRule("CadRemit", "USD", "USD");

    assert.equal(rule.deliveryTime, "Depends on the transfer method");
    assert.match(rule.notes, /Numerical pricing is withheld/);
    assert.match(rule.notes, /US-domiciled USD accounts/);
    assert.match(rule.notes, /Not a live provider quote/);
});

test("CadRemit USD-USD pricing normalizes currencies", () => {
    const rule = getRoutePricingRule("CadRemit", " usd ", " usd ");

    assert.ok(rule);
    assert.equal(rule.fromCurrency, "USD");
    assert.equal(rule.toCurrency, "USD");
    assert.equal(rule.fee.type, "unknown");
});

test("CadRemit USD-USD pricing does not imply cross-currency pricing", () => {
    for (const target of ["CAD", "EUR", "NGN", "GBP"]) {
        assert.equal(
            getRoutePricingRule("CadRemit", "USD", target),
            undefined
        );
    }
});

test("CadRemit USD-USD pricing preserves existing CAD rules", () => {
    const cad = getRoutePricingRule("CadRemit", "CAD", "CAD");
    const ngn = getRoutePricingRule("CadRemit", "CAD", "NGN");
    const usd = getRoutePricingRule("CadRemit", "CAD", "USD");

    assert.equal(cad.fee.amount, 3);
    assert.equal(cad.evidenceStatus, "estimated");
    assert.equal(ngn.fee.amount, 0);
    assert.equal(ngn.evidenceStatus, "estimated");
    assert.equal(usd.fee.type, "unknown");
    assert.equal(usd.evidenceStatus, "unknown");
});

test("CadRemit EUR routes have dedicated pricing rules", () => {
  for (const target of ["EUR", "USD", "NGN"]) {
    const rule = getRoutePricingRule("CadRemit", "EUR", target);

    assert.ok(rule);
    assert.equal(rule.provider, "CadRemit");
    assert.equal(rule.fromCurrency, "EUR");
    assert.equal(rule.toCurrency, target);
    assert.equal(rule.pricingType, "standard");
  }
});

test("CadRemit EUR-EUR uses the documented percentage fee", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  assert.ok(rule);
  assert.equal(rule.fee.type, "percentage");
  assert.equal(rule.fee.rate, 0.009);
  assert.equal(rule.fee.minimum, 3);
  assert.equal(rule.fee.maximum, undefined);
  assert.equal(rule.fee.currency, "EUR");
});

test("CadRemit EUR-EUR retains documented fee evidence", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  assert.ok(rule.feeEvidence);
  assert.equal(rule.feeEvidence.status, "documented");
  assert.equal(
    rule.feeEvidence.sourceUrl,
    "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
  );
  assert.equal(rule.feeEvidence.verifiedAt, "2026-12-31");
});

test("CadRemit EUR-EUR preserves mathematical exchange-rate identity", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  assert.equal(rule.rateMultiplier, 1);
  assert.ok(rule.exchangeRateEvidence);
  assert.equal(rule.exchangeRateEvidence.status, "estimated");
  assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
  assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
});

test("CadRemit EUR-EUR overall pricing remains estimated", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "EUR");

  assert.equal(rule.evidenceStatus, "estimated");
  assert.equal(rule.verifiedAt, null);
  assert.match(rule.notes, /not a live provider quote/i);
});

test("CadRemit EUR-USD retains the documented standard zero fee", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "USD");

  assert.ok(rule);
  assert.equal(rule.fee.type, "fixed");
  assert.equal(rule.fee.amount, 0);
  assert.equal(rule.fee.currency, "USD");
  assert.ok(rule.feeEvidence);
  assert.equal(rule.feeEvidence.status, "documented");
  assert.equal(
    rule.feeEvidence.sourceUrl,
    "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
  );
  assert.equal(rule.feeEvidence.verifiedAt, "2026-12-31");
});

test("CadRemit EUR-USD does not inherit legacy FX assumptions", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "USD");

  assert.equal(rule.rateMultiplier, null);
  assert.ok(rule.exchangeRateEvidence);
  assert.equal(rule.exchangeRateEvidence.status, "unknown");
  assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
  assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
  assert.equal(rule.evidenceStatus, "unknown");
  assert.equal(rule.verifiedAt, null);
});

test("CadRemit EUR-NGN does not assume a zero transfer fee", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "NGN");

  assert.ok(rule);
  assert.equal(rule.fee.type, "unknown");
  assert.equal(rule.fee.amount, undefined);
  assert.ok(rule.feeEvidence);
  assert.equal(rule.feeEvidence.status, "unknown");
  assert.equal(rule.feeEvidence.verifiedAt, null);
});

test("CadRemit EUR-NGN withholds unresolved FX pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "EUR", "NGN");

  assert.equal(rule.rateMultiplier, null);
  assert.ok(rule.exchangeRateEvidence);
  assert.equal(rule.exchangeRateEvidence.status, "unknown");
  assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
  assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
  assert.equal(rule.evidenceStatus, "unknown");
  assert.equal(rule.verifiedAt, null);
});

test("CadRemit EUR pricing normalizes currency codes", () => {
  for (const target of [" eur ", " usd ", " ngn "]) {
    const rule = getRoutePricingRule(
      "CadRemit", " eur ", target
    );

    assert.ok(rule);
    assert.equal(rule.fromCurrency, "EUR");
    assert.equal(
      rule.toCurrency,
      target.trim().toUpperCase()
    );
  }
});

test("CadRemit EUR-CAD and EUR-GBP have no dedicated pricing", () => {
  for (const target of ["CAD", "GBP"]) {
    assert.equal(
      getRoutePricingRule("CadRemit", "EUR", target),
      undefined
    );
  }
});

test("CadRemit EUR pricing preserves existing CAD and USD rules", () => {
  const cad = getRoutePricingRule("CadRemit", "CAD", "CAD");
  const cadNgn = getRoutePricingRule("CadRemit", "CAD", "NGN");
  const cadUsd = getRoutePricingRule("CadRemit", "CAD", "USD");
  const usd = getRoutePricingRule("CadRemit", "USD", "USD");

  assert.equal(cad.rateMultiplier, 1);
  assert.equal(cad.fee.amount, 3);
  assert.equal(cad.evidenceStatus, "estimated");

  assert.equal(cadNgn.rateMultiplier, 0.994);
  assert.equal(cadNgn.fee.amount, 0);
  assert.equal(cadNgn.evidenceStatus, "estimated");

  assert.equal(cadUsd.fee.type, "unknown");
  assert.equal(cadUsd.evidenceStatus, "unknown");

  assert.equal(usd.rateMultiplier, 1);
  assert.equal(usd.fee.type, "unknown");
  assert.equal(usd.evidenceStatus, "unknown");
});

test("CadRemit NGN routes have dedicated pricing rules", () => {
  for (const target of ["NGN", "USD"]) {
    const rule = getRoutePricingRule("CadRemit", "NGN", target);

    assert.ok(rule);
    assert.equal(rule.provider, "CadRemit");
    assert.equal(rule.fromCurrency, "NGN");
    assert.equal(rule.toCurrency, target);
    assert.equal(rule.pricingType, "standard");
  }
});

test("CadRemit NGN-NGN records the disputed percentage fee", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.ok(rule);
  assert.equal(rule.fee.type, "percentage");
  assert.equal(rule.fee.rate, 0.0005);
  assert.equal(rule.fee.minimum, 200);
  assert.equal(rule.fee.maximum, 2000);
  assert.equal(rule.fee.currency, "NGN");
});

test("CadRemit NGN-NGN retains conflicting fee evidence", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.ok(rule.feeEvidence);
  assert.equal(rule.feeEvidence.status, "conflicting");
  assert.equal(rule.feeEvidence.verifiedAt, null);
  assert.equal(
    rule.feeEvidence.sourceUrl,
    "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
  );
  assert.ok(rule.feeEvidence.notes.trim());
});

test("CadRemit NGN-NGN preserves mathematical exchange-rate identity", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.equal(rule.rateMultiplier, 1);
  assert.ok(rule.exchangeRateEvidence);
  assert.equal(rule.exchangeRateEvidence.status, "estimated");
  assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
  assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
});

test("CadRemit NGN-NGN overall pricing remains conflicting", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.equal(rule.evidenceStatus, "conflicting");
  assert.equal(rule.verifiedAt, null);
  assert.match(rule.notes, /withheld/i);
  assert.match(rule.notes, /not a live provider quote/i);
});

test("CadRemit NGN-NGN delivery remains provider-reported", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "NGN");

  assert.equal(
    rule.deliveryTime,
    "Instant, according to CadRemit"
  );
});

test("CadRemit NGN-USD does not assume a zero transfer fee", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  assert.ok(rule);
  assert.equal(rule.fee.type, "unknown");
  assert.equal(rule.fee.amount, undefined);
  assert.ok(rule.feeEvidence);
  assert.equal(rule.feeEvidence.status, "unknown");
  assert.equal(rule.feeEvidence.verifiedAt, null);
  assert.equal(
    rule.feeEvidence.sourceUrl,
    "https://support.cadremit.com/portal/en/kb/articles/fees-and-limits"
  );
});

test("CadRemit NGN-USD does not inherit legacy FX assumptions", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  assert.equal(rule.rateMultiplier, null);
  assert.ok(rule.exchangeRateEvidence);
  assert.equal(rule.exchangeRateEvidence.status, "unknown");
  assert.equal(rule.exchangeRateEvidence.sourceUrl, null);
  assert.equal(rule.exchangeRateEvidence.verifiedAt, null);
});

test("CadRemit NGN-USD withholds unresolved numerical pricing", () => {
  const rule = getRoutePricingRule("CadRemit", "NGN", "USD");

  assert.equal(rule.evidenceStatus, "unknown");
  assert.equal(rule.verifiedAt, null);
  assert.equal(
    rule.deliveryTime,
    "Depends on the transfer method and recipient bank"
  );
  assert.match(rule.notes, /withheld/i);
  assert.match(rule.notes, /not a live provider quote/i);
});

test("CadRemit NGN pricing normalizes currency codes", () => {
  for (const target of [" ngn ", " usd "]) {
    const rule = getRoutePricingRule(
      "CadRemit", " ngn ", target
    );

    assert.ok(rule);
    assert.equal(rule.fromCurrency, "NGN");
    assert.equal(
      rule.toCurrency,
      target.trim().toUpperCase()
    );

    assert.equal(
      rule.evidenceStatus,
      target.trim() === "ngn" ? "conflicting" : "unknown"
    );
  }
});

test("CadRemit NGN-CAD, NGN-EUR and NGN-GBP have no dedicated pricing", () => {
  for (const target of ["CAD", "EUR", "GBP"]) {
    assert.equal(
      getRoutePricingRule("CadRemit", "NGN", target),
      undefined
    );
  }
});

test("CadRemit NGN pricing preserves existing CAD, USD and EUR rules", () => {
  const expectedRules = [
    ["CAD", "CAD", "estimated"],
    ["CAD", "NGN", "estimated"],
    ["CAD", "USD", "unknown"],
    ["USD", "USD", "unknown"],
    ["EUR", "EUR", "estimated"],
    ["EUR", "USD", "unknown"],
    ["EUR", "NGN", "unknown"]
  ];

  for (const [from, to, status] of expectedRules) {
    const rule = getRoutePricingRule("CadRemit", from, to);

    assert.ok(rule);
    assert.equal(rule.evidenceStatus, status);
  }

  const legacy = getProviderPricingDefault("CadRemit");

  assert.equal(legacy.rateMultiplier, 0.994);
  assert.equal(legacy.fee.amount, 0);
  assert.equal(legacy.evidenceStatus, "estimated");
});
