import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { getReferenceRate } from "../app/lib/exchange-rates.ts";

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.EXCHANGE_RATE_API_KEY;

const validResponse = {
  result: "success",
  base_code: "CAD",
  target_code: "NGN",
  conversion_rate: 1000,
};

let fetchCalls;

beforeEach(() => {
  fetchCalls = 0;
  process.env.EXCHANGE_RATE_API_KEY = "test-api-key";

  globalThis.fetch = async () => {
    fetchCalls++;
    return Response.json(validResponse);
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;

  if (originalApiKey === undefined) {
    delete process.env.EXCHANGE_RATE_API_KEY;
  } else {
    process.env.EXCHANGE_RATE_API_KEY = originalApiKey;
  }
});

test("returns a valid reference exchange rate", async () => {
  const rate = await getReferenceRate("CAD", "NGN");

  assert.equal(rate, 1000);
  assert.equal(fetchCalls, 1);
});

test("normalizes currency codes and whitespace", async () => {
  globalThis.fetch = async (url) => {
    assert.ok(url.endsWith("/pair/CAD/NGN"));
    return Response.json(validResponse);
  };

  const rate = await getReferenceRate(" cad ", " ngn ");

  assert.equal(rate, 1000);
});

test("rejects an invalid source currency code", async () => {
  await assert.rejects(
    getReferenceRate("CAD123", "NGN"),
    /Invalid reference exchange-rate currency codes/
  );

  assert.equal(fetchCalls, 0);
});

test("rejects an invalid target currency code", async () => {
  await assert.rejects(
    getReferenceRate("CAD", "12"),
    /Invalid reference exchange-rate currency codes/
  );

  assert.equal(fetchCalls, 0);
});

test("returns one for same-currency conversions", async () => {
  const rate = await getReferenceRate("CAD", "CAD");

  assert.equal(rate, 1);
  assert.equal(fetchCalls, 0);
});

test("rejects requests when the API key is missing", async () => {
  delete process.env.EXCHANGE_RATE_API_KEY;

  await assert.rejects(
    getReferenceRate("CAD", "NGN"),
    /API key is not configured/
  );

  assert.equal(fetchCalls, 0);
});

test("rejects a mismatched source currency", async () => {
  globalThis.fetch = async () =>
    Response.json({
      ...validResponse,
      base_code: "USD",
    });

  await assert.rejects(
    getReferenceRate("CAD", "NGN"),
    /currency pair mismatch/
  );
});

test("rejects a mismatched target currency", async () => {
  globalThis.fetch = async () =>
    Response.json({
      ...validResponse,
      target_code: "EUR",
    });

  await assert.rejects(
    getReferenceRate("CAD", "NGN"),
    /currency pair mismatch/
  );
});

test("rejects missing currency pair information", async () => {
  globalThis.fetch = async () =>
    Response.json({
      result: "success",
      conversion_rate: 1000,
    });

  await assert.rejects(
    getReferenceRate("CAD", "NGN"),
    /currency pair mismatch/
  );
});

for (const [label, value] of [
  ["zero", 0],
  ["negative", -1000],
  ["string", "1000"],
  ["NaN", NaN],
  ["Infinity", Infinity],
  ["null", null],
  ["undefined", undefined],
]) {
  test(`rejects a ${label} exchange rate`, async () => {
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({
        ...validResponse,
        conversion_rate: value,
      }),
    });

    await assert.rejects(
      getReferenceRate("CAD", "NGN"),
      /Invalid reference exchange rate/
    );
  });
}

test("rejects an unsuccessful HTTP response", async () => {
  globalThis.fetch = async () =>
    Response.json(
      {
        result: "error",
        "error-type": "quota-reached",
      },
      { status: 429 }
    );

  await assert.rejects(
    getReferenceRate("CAD", "NGN"),
    /Unable to retrieve reference exchange rate/
  );
});

test("rejects an API error response", async () => {
  globalThis.fetch = async () =>
    Response.json({
      result: "error",
      "error-type": "unsupported-code",
    });

  await assert.rejects(
    getReferenceRate("CAD", "NGN"),
    /Unable to retrieve reference exchange rate/
  );
});

test("handles network failures", async () => {
  globalThis.fetch = async () => {
    throw new Error("Simulated network failure");
  };

  await assert.rejects(
    getReferenceRate("CAD", "NGN"),
    /Simulated network failure/
  );
});

test("rejects malformed JSON responses", async () => {
  globalThis.fetch = async () =>
    new Response("Invalid JSON");

  await assert.rejects(
    getReferenceRate("CAD", "NGN"),
    SyntaxError
  );
});

test("disables caching and configures a five-second timeout", async () => {
  const originalTimeout = AbortSignal.timeout;
  let timeoutDuration;

  AbortSignal.timeout = (duration) => {
    timeoutDuration = duration;
    return originalTimeout.call(AbortSignal, duration);
  };

  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(options.cache, "no-store");
      assert.ok(options.signal instanceof AbortSignal);
      assert.equal(options.signal.aborted, false);

      return Response.json(validResponse);
    };

    const rate = await getReferenceRate("CAD", "NGN");

    assert.equal(rate, 1000);
    assert.equal(timeoutDuration, 5000);
  } finally {
    AbortSignal.timeout = originalTimeout;
  }
});