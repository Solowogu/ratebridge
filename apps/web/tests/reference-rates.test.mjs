import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
    getReferenceRate,
    getReferenceRateDetails,
} from "../app/lib/exchange-rates.ts";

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

test("returns complete reference rate metadata", async () => {
    const updatedAt = "2026-01-01T00:00:00.000Z";
    const nextUpdateAt = "2026-01-02T00:00:00.000Z";

    globalThis.fetch = async () => {
        fetchCalls++;

        return Response.json({
            ...validResponse,
            time_last_update_unix: Date.parse(updatedAt) / 1000,
            time_next_update_unix: Date.parse(nextUpdateAt) / 1000,
        });
    };

    const before = Date.now();

    const reference = await getReferenceRateDetails(
        "CAD",
        "NGN"
    );

    const after = Date.now();

    assert.equal(reference.rate, 1000);
    assert.equal(reference.source, "ExchangeRate-API");
    assert.equal(reference.updatedAt, updatedAt);
    assert.equal(reference.nextUpdateAt, nextUpdateAt);

    assert.ok(Date.parse(reference.retrievedAt) >= before);
    assert.ok(Date.parse(reference.retrievedAt) <= after);

    assert.notEqual(reference.retrievedAt, reference.updatedAt);
    assert.equal(fetchCalls, 1);
});

test("prioritizes Unix timestamps over UTC timestamps", async () => {
    globalThis.fetch = async () => {
        fetchCalls++;

        return Response.json({
            ...validResponse,
            time_last_update_unix:
                Date.parse("2026-01-01T00:00:00.000Z") / 1000,
            time_last_update_utc:
                "Wed, 31 Dec 2025 00:00:00 +0000",
            time_next_update_unix:
                Date.parse("2026-01-02T00:00:00.000Z") / 1000,
            time_next_update_utc:
                "Sat, 03 Jan 2026 00:00:00 +0000",
        });
    };

    const reference = await getReferenceRateDetails(
        "CAD",
        "NGN"
    );

    assert.equal(
        reference.updatedAt,
        "2026-01-01T00:00:00.000Z"
    );

    assert.equal(
        reference.nextUpdateAt,
        "2026-01-02T00:00:00.000Z"
    );

    assert.equal(fetchCalls, 1);
});

test("uses UTC timestamps when Unix timestamps are missing", async () => {
    globalThis.fetch = async () => {
        fetchCalls++;

        return Response.json({
            ...validResponse,
            time_last_update_utc:
                "Thu, 01 Jan 2026 00:00:00 +0000",
            time_next_update_utc:
                "Fri, 02 Jan 2026 00:00:00 +0000",
        });
    };

    const reference = await getReferenceRateDetails(
        "CAD",
        "NGN"
    );

    assert.equal(
        reference.updatedAt,
        "2026-01-01T00:00:00.000Z"
    );

    assert.equal(
        reference.nextUpdateAt,
        "2026-01-02T00:00:00.000Z"
    );

    assert.equal(fetchCalls, 1);
});

test("uses UTC timestamps when Unix timestamps are invalid", async () => {
    globalThis.fetch = async () => {
        fetchCalls++;

        return Response.json({
            ...validResponse,
            time_last_update_unix: -1,
            time_last_update_utc:
                "Thu, 01 Jan 2026 00:00:00 +0000",
            time_next_update_unix: "invalid",
            time_next_update_utc:
                "Fri, 02 Jan 2026 00:00:00 +0000",
        });
    };

    const reference = await getReferenceRateDetails(
        "CAD",
        "NGN"
    );

    assert.equal(
        reference.updatedAt,
        "2026-01-01T00:00:00.000Z"
    );

    assert.equal(
        reference.nextUpdateAt,
        "2026-01-02T00:00:00.000Z"
    );

    assert.equal(fetchCalls, 1);
});

test("returns null when reference timestamps are missing", async () => {
    const reference = await getReferenceRateDetails(
        "CAD",
        "NGN"
    );

    assert.equal(reference.rate, 1000);
    assert.equal(reference.source, "ExchangeRate-API");
    assert.equal(reference.updatedAt, null);
    assert.equal(reference.nextUpdateAt, null);
    assert.ok(Number.isFinite(Date.parse(reference.retrievedAt)));
    assert.equal(fetchCalls, 1);
});

test("returns null when reference timestamps are invalid", async () => {
    globalThis.fetch = async () => {
        fetchCalls++;

        return Response.json({
            ...validResponse,
            time_last_update_unix: -1,
            time_last_update_utc: "invalid-date",
            time_next_update_unix: 0,
            time_next_update_utc: "invalid-date",
        });
    };

    const reference = await getReferenceRateDetails(
        "CAD",
        "NGN"
    );

    assert.equal(reference.rate, 1000);
    assert.equal(reference.updatedAt, null);
    assert.equal(reference.nextUpdateAt, null);
    assert.ok(Number.isFinite(Date.parse(reference.retrievedAt)));
    assert.equal(fetchCalls, 1);
});

test("rejects future last-update timestamps without rejecting the rate", async () => {
    const futureTimestamp =
        Math.floor(Date.now() / 1000) + 3600;

    globalThis.fetch = async () => {
        fetchCalls++;

        return Response.json({
            ...validResponse,
            time_last_update_unix: futureTimestamp,
            time_next_update_unix: futureTimestamp + 3600,
        });
    };

    const reference = await getReferenceRateDetails(
        "CAD",
        "NGN"
    );

    assert.equal(reference.rate, 1000);
    assert.equal(reference.updatedAt, null);

    assert.equal(
        reference.nextUpdateAt,
        new Date(
            (futureTimestamp + 3600) * 1000
        ).toISOString()
    );

    assert.equal(fetchCalls, 1);
});

test("returns same-currency metadata without an API request", async () => {
    delete process.env.EXCHANGE_RATE_API_KEY;

    const before = Date.now();

    const reference = await getReferenceRateDetails(
        " cad ",
        "CAD"
    );

    const after = Date.now();

    assert.equal(reference.rate, 1);

    assert.equal(
        reference.source,
        "PagoSync same-currency conversion"
    );

    assert.equal(reference.updatedAt, null);
    assert.equal(reference.nextUpdateAt, null);

    assert.ok(Date.parse(reference.retrievedAt) >= before);
    assert.ok(Date.parse(reference.retrievedAt) <= after);

    assert.equal(fetchCalls, 0);
});

test("preserves numerical return compatibility with metadata responses", async () => {
    globalThis.fetch = async () => {
        fetchCalls++;

        return Response.json({
            ...validResponse,
            time_last_update_unix:
                Date.parse("2026-01-01T00:00:00.000Z") / 1000,
            time_next_update_unix:
                Date.parse("2026-01-02T00:00:00.000Z") / 1000,
        });
    };

    const rate = await getReferenceRate("CAD", "NGN");

    assert.equal(typeof rate, "number");
    assert.equal(rate, 1000);
    assert.equal(fetchCalls, 1);
});