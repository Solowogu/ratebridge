import test from "node:test";
import assert from "node:assert/strict";

import { validateProviderQuote } from "../app/lib/providers/validation.ts";

function createValidQuote(overrides = {}) {
  return {
    provider: "Wise",
    rate: 1000,
    fee: 5,
    recipientReceives: 995000,
    deliveryTime: "Within minutes",
    paymentMethod: "Bank Transfer",
    isLive: true,
    quoteType: "live",
    updatedAt: new Date().toISOString(),
    source: "Wise display quote",
    ...overrides,
  };
}

test("accepts a valid live provider quote", () => {
  const quote = createValidQuote();

  assert.deepEqual(
    validateProviderQuote(quote, "Wise", "live"),
    quote
  );
});

test("accepts a valid estimated provider quote", () => {
  const quote = createValidQuote({
    provider: "Remitly",
    isLive: false,
    quoteType: "estimated",
    source: "PagoSync estimate",
  });

  assert.deepEqual(
    validateProviderQuote(quote, "Remitly", "estimated"),
    quote
  );
});

test("rejects a missing provider quote", () => {
  assert.throws(
    () => validateProviderQuote(null, "Wise", "live"),
    /Invalid provider quote/
  );
});

test("rejects an incorrect provider identity", () => {
  assert.throws(
    () => validateProviderQuote(createValidQuote(), "XE", "live"),
    /Provider identity mismatch/
  );
});

for (const rate of [0, -1, "1000", NaN, Infinity]) {
  test(`rejects invalid exchange rate: ${rate}`, () => {
    assert.throws(
      () =>
        validateProviderQuote(
          createValidQuote({ rate }),
          "Wise",
          "live"
        ),
      /Invalid provider exchange rate/
    );
  });
}

test("accepts a zero transfer fee", () => {
  const quote = createValidQuote({ fee: 0 });

  assert.deepEqual(
    validateProviderQuote(quote, "Wise", "live"),
    quote
  );
});

for (const fee of [-1, "5", NaN, Infinity]) {
  test(`rejects invalid transfer fee: ${fee}`, () => {
    assert.throws(
      () =>
        validateProviderQuote(
          createValidQuote({ fee }),
          "Wise",
          "live"
        ),
      /Invalid provider transfer fee/
    );
  });
}

for (const recipientReceives of [0, -1, "995000", NaN, Infinity]) {
  test(`rejects invalid recipient amount: ${recipientReceives}`, () => {
    assert.throws(
      () =>
        validateProviderQuote(
          createValidQuote({ recipientReceives }),
          "Wise",
          "live"
        ),
      /Invalid recipient amount/
    );
  });
}

test("rejects an invalid quote classification", () => {
  assert.throws(
    () =>
      validateProviderQuote(
        createValidQuote({ quoteType: "unknown" }),
        "Wise",
        "live"
      ),
    /Invalid provider quote classification/
  );
});

test("rejects inconsistent live quote status", () => {
  assert.throws(
    () =>
      validateProviderQuote(
        createValidQuote({ isLive: false }),
        "Wise",
        "live"
      ),
    /Inconsistent provider quote classification/
  );
});

test("rejects a missing timestamp", () => {
  assert.throws(
    () =>
      validateProviderQuote(
        createValidQuote({ updatedAt: "" }),
        "Wise",
        "live"
      ),
    /Missing provider quote timestamp/
  );
});

test("rejects an invalid timestamp", () => {
  assert.throws(
    () =>
      validateProviderQuote(
        createValidQuote({ updatedAt: "invalid-date" }),
        "Wise",
        "live"
      ),
    /Invalid provider quote timestamp/
  );
});

test("rejects a future timestamp", () => {
  const futureDate = new Date(
    Date.now() + 86400000
  ).toISOString();

  assert.throws(
    () =>
      validateProviderQuote(
        createValidQuote({ updatedAt: futureDate }),
        "Wise",
        "live"
      ),
    /Provider quote timestamp is in the future/
  );
});

test("rejects missing delivery information", () => {
  assert.throws(
    () =>
      validateProviderQuote(
        createValidQuote({ deliveryTime: "" }),
        "Wise",
        "live"
      ),
    /Invalid provider delivery information/
  );
});

test("rejects a missing quote source", () => {
  assert.throws(
    () =>
      validateProviderQuote(
        createValidQuote({ source: "" }),
        "Wise",
        "live"
      ),
    /Invalid provider quote source/
  );
});

test("rejects an unauthorized live quote from an estimated adapter", () => {
  const quote = createValidQuote({
    provider: "CadRemit",
    quoteType: "live",
    isLive: true,
  });

  assert.throws(
    () => validateProviderQuote(
      quote,
      "CadRemit",
      "estimated"
    ),
    /Unauthorized provider quote classification/
  );
});

test("rejects an unauthorized estimated quote from a live adapter", () => {
  const quote = createValidQuote({
    provider: "Wise",
    quoteType: "estimated",
    isLive: false,
    source: "PagoSync estimate",
  });

  assert.throws(
    () => validateProviderQuote(
      quote,
      "Wise",
      "live"
    ),
    /Unauthorized provider quote classification/
  );
});

for (const expectedQuoteType of [
  undefined,
  null,
  "",
  "unknown",
  "LIVE",
  true,
]) {
  test(
    "rejects invalid expected classification: " +
      String(expectedQuoteType),
    () => {
      assert.throws(
        () => validateProviderQuote(
          createValidQuote(),
          "Wise",
          expectedQuoteType
        ),
        /Invalid expected quote classification/
      );
    }
  );
}
