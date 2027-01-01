import "./register-ts-resolver.mjs";

import test from "node:test";
import assert from "node:assert/strict";

const {
  hasConfirmedExternalTransfer,
  hasDocumentedPricing,
  EVIDENCE_MAX_AGE_MS
} = await import(
  "../app/lib/providers/route-evidence.ts"
);

const now = Date.parse("2026-12-28T00:00:00Z");

const confirmed = {
  provider: "Synthetic Provider",
  fromCurrency: "CAD",
  toCurrency: "NGN",
  evidenceStatus: "confirmed",
  transactionType: "external_transfer",
  pricingStatus: "documented",
  sourceUrl: "https://example.com/pricing",
  verifiedAt: "2026-12-28",
  reviewRequired: false
};

function check(changes = {}, time = now) {
  return hasConfirmedExternalTransfer(
    { ...confirmed, ...changes },
    time
  );
}

test("uses a 90-day evidence review period", () => {
  assert.equal(
    EVIDENCE_MAX_AGE_MS,
    90 * 24 * 60 * 60 * 1000
  );
});

test("accepts valid confirmed evidence", () => {
  assert.equal(check(), true);
});

test("rejects malformed verification dates", () => {
  assert.equal(
    check({ verifiedAt: "invalid" }),
    false
  );
});

test("rejects impossible calendar dates", () => {
  assert.equal(
    check({ verifiedAt: "2026-11-31" }),
    false
  );
});

test("rejects future verification dates", () => {
  assert.equal(
    check({ verifiedAt: "2026-12-29" }),
    false
  );
});

test("accepts the exact 90-day boundary", () => {
  assert.equal(
    check({}, now + EVIDENCE_MAX_AGE_MS),
    true
  );
});

test("rejects expired commercial evidence", () => {
  assert.equal(
    check({}, now + EVIDENCE_MAX_AGE_MS + 1),
    false
  );
});

test("rejects insecure source URLs", () => {
  assert.equal(
    check({ sourceUrl: "http://example.com" }),
    false
  );
});

test("rejects missing source URLs", () => {
  assert.equal(
    check({ sourceUrl: null }),
    false
  );
});

test("rejects malformed source URLs", () => {
  assert.equal(
    check({ sourceUrl: "not-a-url" }),
    false
  );
});

test("rejects invalid evaluation times", () => {
  assert.equal(check({}, NaN), false);
});

test("expired evidence cannot establish documented pricing", () => {
  assert.equal(
    hasDocumentedPricing(
      confirmed,
      now + EVIDENCE_MAX_AGE_MS + 1
    ),
    false
  );
});

test("fresh confirmed evidence permits documented pricing", () => {
  assert.equal(
    hasDocumentedPricing(confirmed, now),
    true
  );
});

test("conflicting pricing remains ineligible", () => {
  assert.equal(
    hasDocumentedPricing(
      { ...confirmed, pricingStatus: "conflicting" },
      now
    ),
    false
  );
});
