import "./register-ts-resolver.mjs";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const { getProviderQuotes } = await import(
    "../app/lib/providers/engine.ts"
);

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.EXCHANGE_RATE_API_KEY;

const estimatedProviders = [
    "Xe Money Transfer",
    "Remitly",
    "WorldRemit",
    "LemFi",
    "CadRemit",
    "CurrencyFair",
    "MoneyGram",
    "Western Union",
];

const pricing = {
    "Xe Money Transfer": { multiplier: 0.991, fee: 2.99 },
    Remitly: { multiplier: 0.99, fee: 3.99 },
    WorldRemit: { multiplier: 0.988, fee: 3.49 },
    LemFi: { multiplier: 0.996, fee: 0 },
    CadRemit: { multiplier: 0.994, fee: 0 },
    CurrencyFair: { multiplier: 0.989, fee: 4 },
    MoneyGram: { multiplier: 0.982, fee: 4.99 },
    "Western Union": { multiplier: 0.98, fee: 0 },
};

let referenceCalls;
let wiseCalls;
let referenceFailure;
let wiseFailure;

beforeEach(() => {
    referenceCalls = 0;
    wiseCalls = 0;
    referenceFailure = false;
    wiseFailure = false;

    process.env.EXCHANGE_RATE_API_KEY = "test-api-key";

    globalThis.fetch = async (url, options) => {
        const requestUrl = new URL(String(url));

        if (
            requestUrl.hostname === "v6.exchangerate-api.com"
        ) {
            referenceCalls++;

            if (referenceFailure) {
                return Response.json(
                    {
                        result: "error",
                        "error-type": "simulated-failure",
                    },
                    { status: 503 }
                );
            }

            const [, from, to] =
                requestUrl.pathname.split("/").slice(-3);

            return Response.json({
                result: "success",
                base_code: from,
                target_code: to,
                conversion_rate: to === "NGN" ? 1000 : 0.75,
            });
        }

        if (requestUrl.hostname === "api.wise.com") {
            wiseCalls++;

            if (wiseFailure) {
                return new Response("Simulated Wise failure", {
                    status: 503,
                });
            }

            const body = JSON.parse(options.body);

            const rate =
                body.targetCurrency === "NGN" ? 1010 : 0.76;

            return Response.json({
                rate,
                sourceCurrency: body.sourceCurrency,
                targetCurrency: body.targetCurrency,
                sourceAmount: body.sourceAmount,
                rateTimestamp: new Date().toISOString(),
                paymentOptions: [
                    {
                        disabled: false,
                        payIn: "BANK_TRANSFER",
                        payOut: "BANK_TRANSFER",
                        sourceAmount: body.sourceAmount,
                        targetAmount:
                            (body.sourceAmount - 5) * rate,
                        sourceCurrency: body.sourceCurrency,
                        targetCurrency: body.targetCurrency,
                        formattedEstimatedDelivery: "Within minutes",
                        fee: {
                            total: 5,
                        },
                    },
                ],
            });
        }

        throw new Error("Unexpected external API request");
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

test("returns quotes from all nine active providers", async () => {
    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 9);
    assert.equal(result.unavailableProviders.length, 0);

    const names = result.quotes
        .map((quote) => quote.provider)
        .sort();

    assert.deepEqual(
        names,
        ["Wise", ...estimatedProviders].sort()
    );
});

test("uses exactly one shared reference-rate API request", async () => {
    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 9);
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("preserves Wise as an independent live quote", async () => {
    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    const wise = result.quotes.find(
        (quote) => quote.provider === "Wise"
    );

    assert.ok(wise);
    assert.equal(wise.isLive, true);
    assert.equal(wise.quoteType, "live");
    assert.equal(wise.rate, 1010);
    assert.equal(wise.fee, 5);
    assert.equal(wise.recipientReceives, 1004950);
    assert.equal(wiseCalls, 1);
});

test("preserves all estimated provider pricing calculations", async () => {
    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    const estimates = result.quotes.filter(
        (quote) => quote.quoteType === "estimated"
    );

    assert.equal(estimates.length, 8);

    for (const quote of estimates) {
        const expected = pricing[quote.provider];

        assert.ok(expected);
        assert.equal(quote.isLive, false);
        assert.equal(quote.fee, expected.fee);

        const expectedRate =
            1000 * expected.multiplier;

        const expectedRecipient =
            (1000 - expected.fee) * expectedRate;

        assert.ok(
            Math.abs(quote.rate - expectedRate) < 0.000001
        );

        assert.ok(
            Math.abs(
                quote.recipientReceives - expectedRecipient
            ) < 0.000001
        );
    }

    assert.equal(referenceCalls, 1);
});

test("preserves Wise when the reference-rate service fails", async () => {
    referenceFailure = true;

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 1);
    assert.equal(result.quotes[0].provider, "Wise");

    assert.deepEqual(
        [...result.unavailableProviders].sort(),
        [...estimatedProviders].sort()
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("preserves estimated providers when Wise fails", async () => {
    wiseFailure = true;

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 8);

    assert.deepEqual(
        result.unavailableProviders,
        ["Wise"]
    );

    assert.ok(
        result.quotes.every(
            (quote) => quote.quoteType === "estimated"
        )
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("reports all providers unavailable when both services fail", async () => {
    referenceFailure = true;
    wiseFailure = true;

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 0);

    assert.deepEqual(
        [...result.unavailableProviders].sort(),
        ["Wise", ...estimatedProviders].sort()
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("isolates reference rates across concurrent comparisons", async () => {
    const [ngnResult, usdResult] = await Promise.all([
        getProviderQuotes("CAD", "NGN", 1000),
        getProviderQuotes("CAD", "USD", 1000),
    ]);

    assert.equal(ngnResult.quotes.length, 9);
    assert.equal(usdResult.quotes.length, 9);

    const ngnLemFi = ngnResult.quotes.find(
        (quote) => quote.provider === "LemFi"
    );

    const usdLemFi = usdResult.quotes.find(
        (quote) => quote.provider === "LemFi"
    );

    assert.ok(ngnLemFi);
    assert.ok(usdLemFi);

    assert.ok(
        Math.abs(ngnLemFi.rate - 996) < 0.000001
    );

    assert.ok(
        Math.abs(usdLemFi.rate - 0.747) < 0.000001
    );

    assert.equal(referenceCalls, 2);
    assert.equal(wiseCalls, 2);
});

test("starts Wise without waiting for the shared reference rate", async () => {
    const mockFetch = globalThis.fetch;

    let releaseReference;

    const referenceGate = new Promise((resolve) => {
        releaseReference = resolve;
    });

    globalThis.fetch = async (url, options) => {
        if (
            new URL(String(url)).hostname ===
            "v6.exchangerate-api.com"
        ) {
            await referenceGate;
        }

        return mockFetch(url, options);
    };

    const comparison = getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    try {
        assert.equal(wiseCalls, 1);
        assert.equal(referenceCalls, 0);
    } finally {
        releaseReference();
        await comparison;
    }

    const result = await comparison;

    assert.equal(result.quotes.length, 9);
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

const wiseFailureScenarios = [
    {
        name: "network failure",
        respond: async () => {
            throw new TypeError(
                "Simulated Wise network failure"
            );
        },
    },
    {
        name: "API timeout",
        respond: async () => {
            throw new DOMException(
                "Simulated Wise timeout",
                "TimeoutError"
            );
        },
    },
    {
        name: "malformed JSON",
        respond: async () =>
            new Response("{invalid JSON", {
                status: 200,
            }),
    },
    {
        name: "response body timeout",
        respond: async () => ({
            ok: true,
            json: async () => {
                throw new DOMException(
                    "Simulated response timeout",
                    "TimeoutError"
                );
            },
        }),
    },
    {
        name: "invalid exchange rate",
        respond: async () =>
            Response.json({
                rate: 0,
                paymentOptions: [],
            }),
    },
    {
        name: "invalid response structure",
        respond: async () =>
            Response.json(null),
    },
];

for (const scenario of wiseFailureScenarios) {
    test(
        `preserves all estimated quotes during Wise ${scenario.name}`,
        async () => {
            const existingMockFetch = globalThis.fetch;

            globalThis.fetch = async (url, options) => {
                const requestUrl = new URL(String(url));

                if (requestUrl.hostname === "api.wise.com") {
                    wiseCalls++;

                    return scenario.respond();
                }

                return existingMockFetch(url, options);
            };

            const result = await getProviderQuotes(
                "CAD",
                "NGN",
                1000
            );

            assert.equal(result.quotes.length, 8);

            assert.deepEqual(
                result.unavailableProviders,
                ["Wise"]
            );

            assert.deepEqual(
                result.quotes
                    .map((quote) => quote.provider)
                    .sort(),
                [...estimatedProviders].sort()
            );

            for (const quote of result.quotes) {
                assert.equal(quote.isLive, false);
                assert.equal(quote.quoteType, "estimated");

                assert.ok(
                    Number.isFinite(quote.rate) &&
                    quote.rate > 0
                );

                assert.ok(
                    Number.isFinite(quote.recipientReceives) &&
                    quote.recipientReceives > 0
                );
            }

            assert.equal(referenceCalls, 1);
            assert.equal(wiseCalls, 1);
        }
    );
}

// Reference-rate metadata integration tests.

const METADATA_HOUR_MS = 60 * 60 * 1000;

function mockReferenceMetadata(metadata) {
    const existingFetch = globalThis.fetch;

    globalThis.fetch = async (url, options) => {
        const response = await existingFetch(url, options);

        if (
            new URL(String(url)).hostname !==
            "v6.exchangerate-api.com"
        ) {
            return response;
        }

        const data = await response.json();

        return Response.json({
            ...data,
            ...(typeof metadata === "function"
                ? metadata(data)
                : metadata),
        });
    };
}

function assertEngineMetadata(
    result,
    expectedUpdatedAt,
    expectedStatus,
    startedAt,
    expectedSource = "ExchangeRate-API"
) {
    const estimates = result.quotes.filter(
        (quote) => quote.quoteType === "estimated"
    );

    assert.equal(estimates.length, 8);

    assert.deepEqual(
        estimates.map((quote) => quote.provider).sort(),
        [...estimatedProviders].sort()
    );

    const sharedRetrievedAt =
        estimates[0].referenceRateRetrievedAt;

    const retrievedAt = Date.parse(sharedRetrievedAt);

    assert.ok(Number.isFinite(retrievedAt));
    assert.ok(retrievedAt >= startedAt);
    assert.ok(retrievedAt <= Date.now());

    for (const quote of estimates) {
        assert.equal(quote.isLive, false);

        assert.equal(
            quote.referenceRateUpdatedAt,
            expectedUpdatedAt
        );

        assert.equal(
            quote.referenceRateSource,
            expectedSource
        );

        assert.equal(
            quote.referenceRateRetrievedAt,
            sharedRetrievedAt
        );

        assert.equal(
            quote.freshnessStatus,
            expectedStatus
        );

        assert.equal(
            quote.updatedAt,
            quote.calculatedAt
        );

        const calculatedAt = Date.parse(
            quote.calculatedAt
        );

        assert.ok(Number.isFinite(calculatedAt));
        assert.ok(calculatedAt >= retrievedAt);
        assert.ok(calculatedAt <= Date.now());
    }
}

test("distributes fresh reference metadata to all estimated providers", async () => {
    const startedAt = Date.now();

    const updatedAtUnix =
        Math.floor(startedAt / 1000) - 3600;

    mockReferenceMetadata({
        time_last_update_unix: updatedAtUnix,
        time_next_update_unix: updatedAtUnix + 86400,
    });

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 9);
    assert.deepEqual(result.unavailableProviders, []);

    assertEngineMetadata(
        result,
        new Date(updatedAtUnix * 1000).toISOString(),
        "fresh",
        startedAt
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("distributes stale reference metadata to all estimated providers", async () => {
    const startedAt = Date.now();

    const updatedAtUnix =
        Math.floor(startedAt / 1000) - 25 * 3600;

    mockReferenceMetadata({
        time_last_update_unix: updatedAtUnix,
    });

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 9);
    assert.deepEqual(result.unavailableProviders, []);

    assertEngineMetadata(
        result,
        new Date(updatedAtUnix * 1000).toISOString(),
        "stale",
        startedAt
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("classifies missing reference timestamps as unknown", async () => {
    const startedAt = Date.now();

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 9);
    assert.deepEqual(result.unavailableProviders, []);

    assertEngineMetadata(
        result,
        null,
        "unknown",
        startedAt
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("classifies invalid reference timestamps as unknown", async () => {
    const startedAt = Date.now();

    mockReferenceMetadata({
        time_last_update_unix: -1,
        time_last_update_utc: "invalid-date",
    });

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 9);
    assert.deepEqual(result.unavailableProviders, []);

    assertEngineMetadata(
        result,
        null,
        "unknown",
        startedAt
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("classifies future reference timestamps as unknown", async () => {
    const startedAt = Date.now();

    mockReferenceMetadata({
        time_last_update_unix:
            Math.floor(startedAt / 1000) + 3600,
    });

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 9);
    assert.deepEqual(result.unavailableProviders, []);

    assertEngineMetadata(
        result,
        null,
        "unknown",
        startedAt
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("preserves independent Wise and estimated rate metadata", async () => {
    const startedAt = Date.now();

    const referenceUpdatedAtUnix =
        Math.floor(startedAt / 1000) - 3600;

    const referenceUpdatedAt = new Date(
        referenceUpdatedAtUnix * 1000
    ).toISOString();

    const wiseUpdatedAt = new Date(
        startedAt - 30 * 1000
    ).toISOString();

    mockReferenceMetadata({
        time_last_update_unix: referenceUpdatedAtUnix,
    });

    const existingFetch = globalThis.fetch;

    globalThis.fetch = async (url, options) => {
        const response = await existingFetch(url, options);

        if (
            new URL(String(url)).hostname !==
            "api.wise.com"
        ) {
            return response;
        }

        const data = await response.json();

        return Response.json({
            ...data,
            rateTimestamp: wiseUpdatedAt,
        });
    };

    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 9);
    assert.deepEqual(result.unavailableProviders, []);

    const wise = result.quotes.find(
        (quote) => quote.provider === "Wise"
    );

    assert.ok(wise);
    assert.equal(wise.isLive, true);
    assert.equal(wise.quoteType, "live");
    assert.equal(wise.freshnessStatus, "fresh");

    assert.equal(
        wise.providerRateUpdatedAt,
        wiseUpdatedAt
    );

    assert.equal(wise.updatedAt, wiseUpdatedAt);

    assert.ok(
        Date.parse(wise.retrievedAt) >= startedAt
    );

    assert.ok(
        Date.parse(wise.retrievedAt) <= Date.now()
    );

    assert.equal(
        wise.referenceRateUpdatedAt,
        undefined
    );

    assert.notEqual(
        wise.providerRateUpdatedAt,
        referenceUpdatedAt
    );

    assertEngineMetadata(
        result,
        referenceUpdatedAt,
        "fresh",
        startedAt
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("isolates reference metadata across concurrent comparisons", async () => {
    const startedAt = Date.now();

    const ngnUpdatedAtUnix =
        Math.floor(startedAt / 1000) - 3600;

    const usdUpdatedAtUnix =
        Math.floor(startedAt / 1000) - 25 * 3600;

    mockReferenceMetadata((data) => ({
        time_last_update_unix:
            data.target_code === "NGN"
                ? ngnUpdatedAtUnix
                : usdUpdatedAtUnix,
    }));

    const [ngnResult, usdResult] = await Promise.all([
        getProviderQuotes("CAD", "NGN", 1000),
        getProviderQuotes("CAD", "USD", 1000),
    ]);

    assert.equal(ngnResult.quotes.length, 9);
    assert.equal(usdResult.quotes.length, 9);

    assert.deepEqual(
        ngnResult.unavailableProviders,
        []
    );

    assert.deepEqual(
        usdResult.unavailableProviders,
        []
    );

    assertEngineMetadata(
        ngnResult,
        new Date(ngnUpdatedAtUnix * 1000).toISOString(),
        "fresh",
        startedAt
    );

    assertEngineMetadata(
        usdResult,
        new Date(usdUpdatedAtUnix * 1000).toISOString(),
        "stale",
        startedAt
    );

    assert.equal(referenceCalls, 2);
    assert.equal(wiseCalls, 2);
});

test("uses same-currency conversion without an external reference request", async () => {
    const startedAt = Date.now();

    const result = await getProviderQuotes(
        "CAD",
        "CAD",
        1000
    );

    assertEngineMetadata(
        result,
        null,
        "unknown",
        startedAt,
        "PagoSync same-currency conversion"
    );

    const estimates = result.quotes.filter(
        (quote) => quote.quoteType === "estimated"
    );

    for (const quote of estimates) {
        const expected = pricing[quote.provider];

        assert.ok(expected);

        assert.ok(
            Math.abs(
                quote.rate - expected.multiplier
            ) < 0.000001
        );
    }

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});