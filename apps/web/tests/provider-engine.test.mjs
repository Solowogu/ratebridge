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
    "Western Union",
];

const usdEstimatedProviders = [
    "Xe Money Transfer",
    "Remitly",
    "WorldRemit",
    "MoneyGram",
    "Western Union",
];

const sameCurrencyEstimatedProviders = [
    "CadRemit",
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
                body.sourceCurrency === body.targetCurrency
                    ? 1
                    : body.targetCurrency === "NGN"
                        ? 1010
                        : 0.76;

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

test("returns quotes from Wise and six permitted CAD-NGN providers", async () => {
    const result = await getProviderQuotes(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(result.quotes.length, 7);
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

    assert.equal(result.quotes.length, 7);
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

    assert.equal(estimates.length, 6);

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

    assert.equal(result.quotes.length, 6);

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

test("reports all attempted providers unavailable when both services fail", async () => {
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

    assert.equal(ngnResult.quotes.length, 7);
    assert.equal(usdResult.quotes.length, 6);

    assert.deepEqual(ngnResult.unavailableProviders, []);
    assert.deepEqual(usdResult.unavailableProviders, ["CadRemit"]);

    assert.ok(
        !usdResult.quotes.some(
            (quote) => quote.provider === "CadRemit"
        )
    );

    const ngnRemitly = ngnResult.quotes.find(
        (quote) => quote.provider === "Remitly"
    );

    const usdRemitly = usdResult.quotes.find(
        (quote) => quote.provider === "Remitly"
    );

    assert.ok(ngnRemitly);
    assert.ok(usdRemitly);

    assert.ok(
        Math.abs(ngnRemitly.rate - 990) < 0.000001
    );

    assert.ok(
        Math.abs(usdRemitly.rate - 0.7425) < 0.000001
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

    assert.equal(result.quotes.length, 7);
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

            assert.equal(result.quotes.length, 6);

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
    expectedSource = "ExchangeRate-API",
    expectedProviders = estimatedProviders
) {
    const estimates = result.quotes.filter(
        (quote) => quote.quoteType === "estimated"
    );

    assert.equal(
        estimates.length,
        expectedProviders.length
    );

    assert.deepEqual(
        estimates.map((quote) => quote.provider).sort(),
        [...expectedProviders].sort()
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

    assert.equal(result.quotes.length, 7);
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

    assert.equal(result.quotes.length, 7);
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

    assert.equal(result.quotes.length, 7);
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

    assert.equal(result.quotes.length, 7);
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

    assert.equal(result.quotes.length, 7);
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

    assert.equal(result.quotes.length, 7);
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

    assert.equal(ngnResult.quotes.length, 7);
    assert.equal(usdResult.quotes.length, 6);

    assert.deepEqual(
        ngnResult.unavailableProviders,
        []
    );

    assert.deepEqual(
        usdResult.unavailableProviders,
        ["CadRemit"]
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
        startedAt,
        "ExchangeRate-API",
        usdEstimatedProviders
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
        "fresh",
        startedAt,
        "PagoSync same-currency conversion",
        sameCurrencyEstimatedProviders
    );

    const estimates = result.quotes.filter(
        (quote) => quote.quoteType === "estimated"
    );

    for (const quote of estimates) {
        const expected = pricing[quote.provider];

        assert.ok(expected);

        const expectedFee =
            quote.provider === "CadRemit"
                ? 3
                : expected.fee;

        assert.equal(quote.rate, 1);
        assert.equal(quote.fee, expectedFee);
        assert.equal(quote.isLive, false);
        assert.equal(quote.quoteType, "estimated");

        assert.ok(
            Math.abs(
                quote.recipientReceives - (1000 - expectedFee)
            ) < 0.000001
        );
    }

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});
// Corridor filtering integration tests.

const corridorScenarios = [
    {
        from: "CAD",
        to: "NGN",
        permitted: estimatedProviders,
        excluded: ["CurrencyFair", "MoneyGram"],
        referenceRequests: 1,
    },
    {
        from: "CAD",
        to: "USD",
        permitted: usdEstimatedProviders,
        excluded: ["CurrencyFair", "LemFi"],
        unavailable: ["CadRemit"],
        referenceRequests: 1,
    },
    {
        from: "CAD",
        to: "CAD",
        permitted: sameCurrencyEstimatedProviders,
        excluded: [
            "Xe Money Transfer",
            "Remitly",
            "WorldRemit",
            "LemFi",
            "CurrencyFair",
            "MoneyGram",
            "Western Union",
        ],
        referenceRequests: 0,
    },
    {
        from: "GBP",
        to: "NGN",
        permitted: [],
        excluded: [
            "Xe Money Transfer",
            "Remitly",
            "WorldRemit",
            "LemFi",
            "CadRemit",
            "CurrencyFair",
            "MoneyGram",
            "Western Union",
        ],
        referenceRequests: 0,
    },
];

for (const scenario of corridorScenarios) {
    test(
        `filters providers correctly for ${scenario.from}-${scenario.to}`,
        async () => {
            const result = await getProviderQuotes(
                scenario.from,
                scenario.to,
                1000
            );

            assert.deepEqual(
                result.quotes
                    .map((quote) => quote.provider)
                    .sort(),
                ["Wise", ...scenario.permitted].sort()
            );

            assert.deepEqual(
                result.excludedProviders
                    .map((decision) => decision.provider)
                    .sort(),
                [...scenario.excluded].sort()
            );

            assert.deepEqual(
                result.unavailableProviders,
                scenario.unavailable ?? []
            );

            for (const decision of result.excludedProviders) {
                assert.equal(decision.status, "unverified");
                assert.equal(decision.allowEstimate, false);
                assert.equal(decision.eligible, false);
                assert.equal(decision.fromCurrency, scenario.from);
                assert.equal(decision.toCurrency, scenario.to);
                assert.ok(decision.reason.trim());
            }

            assert.equal(
                referenceCalls,
                scenario.referenceRequests
            );

            assert.equal(wiseCalls, 1);
        }
    );
}

test("preserves estimated corridor eligibility metadata", async () => {
    const startedAt = Date.now();

    const result = await getProviderQuotes(
        "CAD", "NGN", 1000
    );

    const estimates = result.quotes.filter(
        (quote) => quote.quoteType === "estimated"
    );

    assert.equal(estimates.length, 6);

    for (const quote of estimates) {
        const verifiedAt = Date.parse(
            "2026-12-31T00:00:00Z"
        );

        const expiry =
            verifiedAt + 90 * 24 * 60 * 60 * 1000;

        const evaluationTime = Date.parse(
            quote.eligibilityCheckedAt
        );

        const expectedStatus =
            quote.provider === "CadRemit" &&
            evaluationTime >= verifiedAt &&
            evaluationTime <= expiry
                ? "eligible"
                : "provisional";

        assert.equal(
            quote.eligibilityStatus,
            expectedStatus
        );

        assert.equal(quote.isLive, false);
        assert.equal(quote.quoteType, "estimated");

        assert.ok(quote.eligibilityReason.trim());

        const checkedAt = Date.parse(
            quote.eligibilityCheckedAt
        );

        assert.ok(Number.isFinite(checkedAt));
        assert.ok(checkedAt >= startedAt);
        assert.ok(checkedAt <= Date.now());
    }
});

test("preserves independent live quote eligibility metadata", async () => {
    const result = await getProviderQuotes(
        "CAD", "NGN", 1000
    );

    const wise = result.quotes.find(
        (quote) => quote.provider === "Wise"
    );

    assert.ok(wise);
    assert.equal(wise.isLive, true);

    assert.equal(
        wise.eligibilityStatus,
        "live_quote_available"
    );

    assert.ok(
        wise.eligibilityReason.includes(
            "Individual transfer eligibility is not guaranteed"
        )
    );

    assert.ok(
        Number.isFinite(
            Date.parse(wise.eligibilityCheckedAt)
        )
    );
});

test("distinguishes excluded providers from failed adapters", async () => {
    referenceFailure = true;
    wiseFailure = true;

    const result = await getProviderQuotes(
        "CAD", "NGN", 1000
    );

    assert.equal(result.quotes.length, 0);

    assert.deepEqual(
        [...result.unavailableProviders].sort(),
        ["Wise", ...estimatedProviders].sort()
    );

    assert.deepEqual(
        result.excludedProviders
            .map((decision) => decision.provider)
            .sort(),
        ["CurrencyFair", "MoneyGram"]
    );

    for (const decision of result.excludedProviders) {
        assert.ok(
            !result.unavailableProviders.includes(
                decision.provider
            )
        );
    }

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("avoids reference requests when all estimated providers are excluded", async () => {
    referenceFailure = true;
    wiseFailure = true;

    const result = await getProviderQuotes(
        "GBP", "NGN", 1000
    );

    assert.deepEqual(result.quotes, []);
    assert.deepEqual(result.unavailableProviders, ["Wise"]);
    assert.equal(result.excludedProviders.length, 8);
    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});


test("engine normalizes lowercase and padded currencies", async () => {
    const result = await getProviderQuotes(
        " cad ",
        " ngn ",
        1000
    );

    assert.equal(result.quotes.length, 7);
    assert.equal(result.unavailableProviders.length, 0);
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);

    const wise = result.quotes.find(
        (quote) => quote.provider === "Wise"
    );

    assert.ok(wise);
    assert.equal(wise.quoteType, "live");
    assert.equal(wise.isLive, true);
});

for (const currency of [
    null,
    undefined,
    123,
    true,
]) {
    test(
        "engine rejects non-string source currency: " +
            String(currency),
        async () => {
            await assert.rejects(
                () => getProviderQuotes(currency, "NGN", 1000),
                /Invalid comparison currency/
            );

            assert.equal(referenceCalls, 0);
            assert.equal(wiseCalls, 0);
        }
    );

    test(
        "engine rejects non-string target currency: " +
            String(currency),
        async () => {
            await assert.rejects(
                () => getProviderQuotes("CAD", currency, 1000),
                /Invalid comparison currency/
            );

            assert.equal(referenceCalls, 0);
            assert.equal(wiseCalls, 0);
        }
    );
}

for (const currency of ["XYZ", ""]) {
    test(
        "engine rejects unsupported source currency: " +
            JSON.stringify(currency),
        async () => {
            await assert.rejects(
                () => getProviderQuotes(currency, "NGN", 1000),
                /Unsupported comparison currency/
            );

            assert.equal(referenceCalls, 0);
            assert.equal(wiseCalls, 0);
        }
    );

    test(
        "engine rejects unsupported target currency: " +
            JSON.stringify(currency),
        async () => {
            await assert.rejects(
                () => getProviderQuotes("CAD", currency, 1000),
                /Unsupported comparison currency/
            );

            assert.equal(referenceCalls, 0);
            assert.equal(wiseCalls, 0);
        }
    );
}

for (const amount of [
    0,
    -100,
    NaN,
    Infinity,
    -Infinity,
    "1000",
    null,
    true,
]) {
    test(
        "engine rejects invalid amount: " + String(amount),
        async () => {
            await assert.rejects(
                () => getProviderQuotes("CAD", "NGN", amount),
                /Invalid comparison amount/
            );

            assert.equal(referenceCalls, 0);
            assert.equal(wiseCalls, 0);
        }
    );
}

for (const target of ["CAD", "EUR", "NGN"]) {
    test(
        "engine excludes restricted CadRemit USD-" + target + " corridor",
        async () => {
            const result = await getProviderQuotes(
                "USD", target, 1000
            );

            assert.ok(
                !result.quotes.some(
                    quote => quote.provider === "CadRemit"
                )
            );

            const exclusions = result.excludedProviders.filter(
                decision => decision.provider === "CadRemit"
            );

            assert.equal(exclusions.length, 1);

            const exclusion = exclusions[0];

            assert.equal(exclusion.status, "unsupported");
            assert.equal(exclusion.eligible, false);
            assert.equal(exclusion.allowEstimate, false);
            assert.equal(exclusion.fromCurrency, "USD");
            assert.equal(exclusion.toCurrency, target);
            assert.ok(exclusion.reason.trim());

            assert.ok(
                !result.unavailableProviders.includes("CadRemit")
            );

            const wise = result.quotes.find(
                quote => quote.provider === "Wise"
            );

            assert.ok(wise);
            assert.equal(wise.isLive, true);
            assert.equal(wise.quoteType, "live");
            assert.equal(wiseCalls, 1);

            for (const quote of result.quotes) {
                if (quote.provider !== "Wise") {
                    assert.equal(quote.isLive, false);
                    assert.equal(quote.quoteType, "estimated");
                }
            }
        }
    );
}

test("engine preserves USD-NGN LemFi estimate when CadRemit is restricted", async () => {
    const result = await getProviderQuotes(
        "USD", "NGN", 1000
    );

    const lemfi = result.quotes.find(
        quote => quote.provider === "LemFi"
    );

    assert.ok(lemfi);
    assert.equal(lemfi.isLive, false);
    assert.equal(lemfi.quoteType, "estimated");
    assert.equal(lemfi.eligibilityStatus, "provisional");

    assert.ok(
        !result.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("engine blocks restricted CadRemit corridors after normalization", async () => {
    const result = await getProviderQuotes(
        " usd ", " ngn ", 1000
    );

    const exclusion = result.excludedProviders.find(
        decision => decision.provider === "CadRemit"
    );

    assert.ok(exclusion);
    assert.equal(exclusion.status, "unsupported");
    assert.equal(exclusion.fromCurrency, "USD");
    assert.equal(exclusion.toCurrency, "NGN");
    assert.equal(exclusion.allowEstimate, false);
    assert.equal(exclusion.eligible, false);

    assert.ok(
        !result.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );
});

test("engine withholds unresolved CadRemit USD-USD pricing", async () => {
    const result = await getProviderQuotes(
        "USD", "USD", 1000
    );

    assert.ok(
        !result.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );

    assert.equal(
        result.unavailableProviders.filter(
            provider => provider === "CadRemit"
        ).length,
        1
    );

    assert.ok(
        !result.excludedProviders.some(
            decision => decision.provider === "CadRemit"
        )
    );
});

test("engine preserves independent Wise USD-USD live quote", async () => {
    const result = await getProviderQuotes(
        "USD", "USD", 1000
    );

    const wise = result.quotes.find(
        quote => quote.provider === "Wise"
    );

    assert.ok(wise);
    assert.equal(wise.rate, 1);
    assert.equal(wise.fee, 5);
    assert.equal(wise.recipientReceives, 995);
    assert.equal(wise.isLive, true);
    assert.equal(wise.quoteType, "live");
    assert.equal(
        wise.eligibilityStatus,
        "live_quote_available"
    );

    assert.equal(wiseCalls, 1);
    assert.equal(referenceCalls, 0);
});

test("engine preserves unresolved USD-USD pricing after normalization", async () => {
    const result = await getProviderQuotes(
        " usd ", " usd ", 1000
    );

    assert.ok(
        !result.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );

    assert.ok(
        result.unavailableProviders.includes("CadRemit")
    );

    assert.ok(
        !result.excludedProviders.some(
            decision => decision.provider === "CadRemit"
        )
    );

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("engine does not restore CadRemit USD-USD fallback when Wise fails", async () => {
    wiseFailure = true;

    const result = await getProviderQuotes(
        "USD", "USD", 1000
    );

    assert.ok(
        !result.quotes.some(
            quote =>
                quote.provider === "CadRemit" ||
                quote.provider === "Wise"
        )
    );

    assert.ok(
        result.unavailableProviders.includes("CadRemit")
    );

    assert.ok(
        result.unavailableProviders.includes("Wise")
    );

    assert.ok(
        !result.excludedProviders.some(
            decision => decision.provider === "CadRemit"
        )
    );

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

function assertEurEngineWiseLive(result) {
    const wise = result.quotes.find(
        quote => quote.provider === "Wise"
    );

    assert.ok(wise);
    assert.equal(wise.isLive, true);
    assert.equal(wise.quoteType, "live");
    assert.equal(
        wise.eligibilityStatus,
        "live_quote_available"
    );

    for (const quote of result.quotes) {
        if (quote.provider !== "Wise") {
            assert.equal(quote.isLive, false);
            assert.equal(quote.quoteType, "estimated");
        }
    }
}

function assertEurEngineCadRemitEstimate(
    result, amount, expectedFee
) {
    const quotes = result.quotes.filter(
        quote => quote.provider === "CadRemit"
    );

    assert.equal(quotes.length, 1);

    const quote = quotes[0];

    assert.equal(quote.rate, 1);

    assert.ok(
        Math.abs(quote.fee - expectedFee) < 0.000001
    );

    assert.ok(
        Math.abs(
            quote.recipientReceives -
            (amount - expectedFee)
        ) < 0.000001
    );

    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(quote.source, "PagoSync estimate");
    assert.equal(quote.freshnessStatus, "fresh");

    assert.equal(
        quote.deliveryTime,
        "Instant, subject to recipient bank processing"
    );

    assert.ok(
        !result.unavailableProviders.includes("CadRemit")
    );

    assert.ok(
        !result.excludedProviders.some(
            decision => decision.provider === "CadRemit"
        )
    );

    return quote;
}

function assertEurEngineCadRemitUnavailable(result) {
    assert.ok(
        !result.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );

    assert.equal(
        result.unavailableProviders.filter(
            provider => provider === "CadRemit"
        ).length,
        1
    );

    assert.ok(
        !result.excludedProviders.some(
            decision => decision.provider === "CadRemit"
        )
    );
}

function assertEurEngineCadRemitExcluded(result, target) {
    assert.ok(
        !result.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );

    const exclusions = result.excludedProviders.filter(
        decision => decision.provider === "CadRemit"
    );

    assert.equal(exclusions.length, 1);

    const exclusion = exclusions[0];

    assert.equal(exclusion.status, "unverified");
    assert.equal(exclusion.eligible, false);
    assert.equal(exclusion.allowEstimate, false);
    assert.equal(exclusion.fromCurrency, "EUR");
    assert.equal(exclusion.toCurrency, target);
    assert.ok(exclusion.reason.trim());

    assert.ok(
        !result.unavailableProviders.includes("CadRemit")
    );
}

test("engine generates dedicated CadRemit EUR-EUR estimated pricing", async () => {
    const result = await getProviderQuotes(
        "EUR", "EUR", 1000
    );

    assertEurEngineCadRemitEstimate(result, 1000, 9);
    assertEurEngineWiseLive(result);

    const wise = result.quotes.find(
        quote => quote.provider === "Wise"
    );

    assert.equal(wise.rate, 1);
    assert.equal(wise.fee, 5);
    assert.equal(wise.recipientReceives, 995);

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("engine applies CadRemit EUR-EUR minimum transfer fee", async () => {
    const result = await getProviderQuotes(
        "EUR", "EUR", 100
    );

    assertEurEngineCadRemitEstimate(result, 100, 3);
    assertEurEngineWiseLive(result);

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("engine applies CadRemit EUR-EUR percentage transfer fees", async () => {
    for (const [amount, fee] of [
        [500, 4.5],
        [1000, 9],
        [5000, 45],
        [10000, 90]
    ]) {
        const result = await getProviderQuotes(
            "EUR", "EUR", amount
        );

        assertEurEngineCadRemitEstimate(
            result, amount, fee
        );

        assertEurEngineWiseLive(result);
    }

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 4);
});

test("engine rejects insufficient CadRemit EUR-EUR budgets", async () => {
    wiseFailure = true;

    for (const amount of [0.01, 1, 2.99, 3]) {
        const result = await getProviderQuotes(
            "EUR", "EUR", amount
        );

        assertEurEngineCadRemitUnavailable(result);
        assert.ok(
            result.unavailableProviders.includes("Wise")
        );
    }

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 4);
});

test("engine preserves CadRemit EUR-EUR evidence and freshness metadata", async () => {
    const startedAt = Date.now();

    const result = await getProviderQuotes(
        "EUR", "EUR", 1000
    );

    const quote = assertEurEngineCadRemitEstimate(
        result, 1000, 9
    );

    const verifiedAt = Date.parse(
        "2026-12-31T00:00:00Z"
    );

    const expiry =
        verifiedAt + 90 * 24 * 60 * 60 * 1000;

    const checkedAt = Date.parse(
        quote.eligibilityCheckedAt
    );

    assert.ok(Number.isFinite(checkedAt));
    assert.ok(checkedAt >= startedAt);
    assert.ok(checkedAt <= Date.now());

    assert.equal(
        quote.eligibilityStatus,
        checkedAt >= verifiedAt && checkedAt <= expiry
            ? "eligible"
            : "provisional"
    );

    assert.ok(quote.eligibilityReason.trim());

    assert.equal(
        quote.referenceRateSource,
        "PagoSync same-currency conversion"
    );

    assert.equal(quote.referenceRateUpdatedAt, null);
    assert.equal(quote.updatedAt, quote.calculatedAt);

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("engine withholds unresolved CadRemit EUR-USD pricing", async () => {
    const result = await getProviderQuotes(
        "EUR", "USD", 1000
    );

    assertEurEngineCadRemitUnavailable(result);
    assertEurEngineWiseLive(result);

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("engine withholds unresolved CadRemit EUR-NGN pricing", async () => {
    const result = await getProviderQuotes(
        "EUR", "NGN", 1000
    );

    assertEurEngineCadRemitUnavailable(result);
    assertEurEngineWiseLive(result);

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("engine excludes unverified CadRemit EUR-CAD corridor", async () => {
    const result = await getProviderQuotes(
        "EUR", "CAD", 1000
    );

    assertEurEngineCadRemitExcluded(result, "CAD");
    assertEurEngineWiseLive(result);

    assert.equal(wiseCalls, 1);
});

test("engine excludes unverified CadRemit EUR-GBP corridor", async () => {
    const result = await getProviderQuotes(
        "EUR", "GBP", 1000
    );

    assertEurEngineCadRemitExcluded(result, "GBP");
    assertEurEngineWiseLive(result);

    assert.equal(wiseCalls, 1);
});

test("engine preserves all CadRemit EUR safeguards after normalization", async () => {
    const domestic = await getProviderQuotes(
        " eur ", " eur ", 1000
    );

    assertEurEngineCadRemitEstimate(domestic, 1000, 9);
    assertEurEngineWiseLive(domestic);

    for (const target of ["USD", "NGN", "CAD", "GBP"]) {
        const result = await getProviderQuotes(
            " eur ",
            " " + target.toLowerCase() + " ",
            1000
        );

        if (target === "USD" || target === "NGN") {
            assertEurEngineCadRemitUnavailable(result);
        } else {
            assertEurEngineCadRemitExcluded(
                result, target
            );
        }

        assertEurEngineWiseLive(result);
    }

    assert.equal(wiseCalls, 5);
});

test("engine preserves CadRemit EUR-EUR estimate when Wise fails", async () => {
    wiseFailure = true;
    referenceFailure = true;

    const result = await getProviderQuotes(
        "EUR", "EUR", 1000
    );

    assertEurEngineCadRemitEstimate(result, 1000, 9);

    assert.ok(
        result.unavailableProviders.includes("Wise")
    );

    assert.ok(
        !result.quotes.some(
            quote => quote.provider === "Wise"
        )
    );

    assert.ok(
        result.quotes.every(
            quote =>
                quote.isLive === false &&
                quote.quoteType === "estimated"
        )
    );

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("engine does not restore unresolved or unverified CadRemit EUR quotes during service failures", async () => {
    wiseFailure = true;
    referenceFailure = true;

    for (const target of ["USD", "NGN", "CAD", "GBP"]) {
        const result = await getProviderQuotes(
            "EUR", target, 1000
        );

        if (target === "USD" || target === "NGN") {
            assertEurEngineCadRemitUnavailable(result);
        } else {
            assertEurEngineCadRemitExcluded(
                result, target
            );
        }

        assert.ok(
            result.unavailableProviders.includes("Wise")
        );

        assert.ok(
            !result.quotes.some(
                quote => quote.provider === "Wise"
            )
        );
    }

    assert.equal(wiseCalls, 4);
});

function assertNgnEngineCadRemitUnavailable(result) {
    assertEurEngineCadRemitUnavailable(result);
}

function assertNgnEngineCadRemitExcluded(result, target) {
    assert.ok(
        !result.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );

    const exclusions = result.excludedProviders.filter(
        decision => decision.provider === "CadRemit"
    );

    assert.equal(exclusions.length, 1);

    const exclusion = exclusions[0];

    assert.equal(exclusion.status, "unverified");
    assert.equal(exclusion.eligible, false);
    assert.equal(exclusion.allowEstimate, false);
    assert.equal(exclusion.fromCurrency, "NGN");
    assert.equal(exclusion.toCurrency, target);
    assert.ok(exclusion.reason.trim());

    assert.ok(
        !result.unavailableProviders.includes("CadRemit")
    );
}

test("engine withholds conflicting CadRemit NGN-NGN pricing", async () => {
    const result = await getProviderQuotes(
        "NGN", "NGN", 100000
    );

    assertNgnEngineCadRemitUnavailable(result);
    assertEurEngineWiseLive(result);

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("engine withholds unknown CadRemit NGN-USD pricing", async () => {
    const result = await getProviderQuotes(
        "NGN", "USD", 100000
    );

    assertNgnEngineCadRemitUnavailable(result);
    assertEurEngineWiseLive(result);

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("engine excludes unverified CadRemit NGN-CAD corridor", async () => {
    const result = await getProviderQuotes(
        "NGN", "CAD", 100000
    );

    assertNgnEngineCadRemitExcluded(result, "CAD");
    assertEurEngineWiseLive(result);

    assert.equal(wiseCalls, 1);
});

test("engine excludes unverified CadRemit NGN-EUR corridor", async () => {
    const result = await getProviderQuotes(
        "NGN", "EUR", 100000
    );

    assertNgnEngineCadRemitExcluded(result, "EUR");
    assertEurEngineWiseLive(result);

    assert.equal(wiseCalls, 1);
});

test("engine excludes unverified CadRemit NGN-GBP corridor", async () => {
    const result = await getProviderQuotes(
        "NGN", "GBP", 100000
    );

    assertNgnEngineCadRemitExcluded(result, "GBP");
    assertEurEngineWiseLive(result);

    assert.equal(wiseCalls, 1);
});

test("engine prevents disputed CadRemit NGN-NGN fees across transfer amounts", async () => {
    const amounts = [
        200, 1000, 100000,
        399999, 400000, 400001,
        3999999, 4000000, 4000001
    ];

    for (const amount of amounts) {
        const result = await getProviderQuotes(
            "NGN", "NGN", amount
        );

        assertNgnEngineCadRemitUnavailable(result);
        assertEurEngineWiseLive(result);
    }

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, amounts.length);
});

test("engine prevents CadRemit NGN-USD legacy pricing across transfer amounts", async () => {
    const amounts = [
        1000, 10000, 100000,
        1000000, 10000000
    ];

    for (const amount of amounts) {
        const result = await getProviderQuotes(
            "NGN", "USD", amount
        );

        assertNgnEngineCadRemitUnavailable(result);
        assertEurEngineWiseLive(result);
    }

    assert.equal(referenceCalls, amounts.length);
    assert.equal(wiseCalls, amounts.length);
});

test("engine preserves independent Wise NGN-NGN live quote", async () => {
    const result = await getProviderQuotes(
        "NGN", "NGN", 100000
    );

    assertNgnEngineCadRemitUnavailable(result);
    assertEurEngineWiseLive(result);

    const wise = result.quotes.find(
        quote => quote.provider === "Wise"
    );

    assert.equal(wise.rate, 1);
    assert.equal(wise.fee, 5);
    assert.equal(wise.recipientReceives, 99995);
    assert.equal(wise.freshnessStatus, "fresh");

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("engine preserves all CadRemit NGN safeguards after normalization", async () => {
    for (const target of [
        "NGN", "USD", "CAD", "EUR", "GBP"
    ]) {
        const result = await getProviderQuotes(
            " ngn ",
            " " + target.toLowerCase() + " ",
            100000
        );

        if (target === "NGN" || target === "USD") {
            assertNgnEngineCadRemitUnavailable(result);
        } else {
            assertNgnEngineCadRemitExcluded(
                result, target
            );
        }

        assertEurEngineWiseLive(result);
    }

    assert.equal(wiseCalls, 5);
});

test("engine preserves Wise NGN-USD live quote when reference retrieval fails", async () => {
    referenceFailure = true;

    const result = await getProviderQuotes(
        "NGN", "USD", 100000
    );

    assertNgnEngineCadRemitUnavailable(result);
    assertEurEngineWiseLive(result);

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("engine does not restore unresolved or unverified CadRemit NGN quotes during service failures", async () => {
    wiseFailure = true;
    referenceFailure = true;

    for (const target of [
        "NGN", "USD", "CAD", "EUR", "GBP"
    ]) {
        const result = await getProviderQuotes(
            "NGN", target, 100000
        );

        if (target === "NGN" || target === "USD") {
            assertNgnEngineCadRemitUnavailable(result);
        } else {
            assertNgnEngineCadRemitExcluded(
                result, target
            );
        }

        assert.ok(
            result.unavailableProviders.includes("Wise")
        );

        assert.ok(
            !result.quotes.some(
                quote => quote.provider === "Wise"
            )
        );

        assert.ok(
            result.quotes.every(
                quote =>
                    quote.isLive === false &&
                    quote.quoteType === "estimated"
            )
        );
    }

    assert.equal(wiseCalls, 5);
});

test("engine NGN safeguards preserve existing CadRemit corridor estimates", async () => {
    for (const [
        from, to, expectedRate,
        expectedFee, expectedRecipient
    ] of [
        ["CAD", "CAD", 1, 3, 997],
        ["CAD", "NGN", 994, 0, 994000],
        ["EUR", "EUR", 1, 9, 991]
    ]) {
        const result = await getProviderQuotes(
            from, to, 1000
        );

        const quote = result.quotes.find(
            item => item.provider === "CadRemit"
        );

        assert.ok(quote);

        assert.ok(
            Math.abs(quote.rate - expectedRate) < 0.000001
        );

        assert.ok(
            Math.abs(quote.fee - expectedFee) < 0.000001
        );

        assert.ok(
            Math.abs(
                quote.recipientReceives - expectedRecipient
            ) < 0.000001
        );

        assert.equal(quote.isLive, false);
        assert.equal(quote.quoteType, "estimated");
        assert.equal(quote.source, "PagoSync estimate");

        assert.ok(
            !result.unavailableProviders.includes("CadRemit")
        );

        assert.ok(
            !result.excludedProviders.some(
                decision => decision.provider === "CadRemit"
            )
        );

        assertEurEngineWiseLive(result);
    }

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 3);
});


for (const target of ["CAD", "USD", "GBP", "EUR"]) {
    test(
        "engine excludes Wise after explicit route rejection for NGN-" + target,
        async () => {
            const defaultFetch = globalThis.fetch;

            globalThis.fetch = async (url, options) => {
                if (new URL(String(url)).hostname === "api.wise.com") {
                    wiseCalls++;

                    return Response.json({
                        errors: [{
                            code: "error.route.not.supported",
                            arguments: [{
                                source: "NGN",
                                target,
                            }],
                        }],
                    }, { status: 422 });
                }

                return defaultFetch(url, options);
            };

            const result = await getProviderQuotes(
                "NGN", target, 1000000
            );

            const exclusions = result.excludedProviders.filter(
                (item) => item.provider === "Wise"
            );

            assert.equal(exclusions.length, 1);

            assert.deepEqual(exclusions[0], {
                provider: "Wise",
                fromCurrency: "NGN",
                toCurrency: target,
                status: "unsupported",
                eligible: false,
                allowEstimate: false,
                reason:
                    "Wise does not currently support this currency corridor.",
            });

            assert.ok(
                !result.unavailableProviders.includes("Wise")
            );

            assert.ok(
                !result.quotes.some(
                    (quote) => quote.provider === "Wise"
                )
            );

            assert.equal(wiseCalls, 1);
        }
    );
}

const wiseGenericFailureScenarios = [
    ["unrelated HTTP 422", 422, {
        errors: [{ code: "error.amount.invalid" }],
    }],
    ["empty HTTP 422 errors", 422, { errors: [] }],
    ["HTTP 400", 400, {
        code: "error.route.not.supported",
    }],
    ["HTTP 429", 429, {
        code: "error.route.not.supported",
    }],
    ["HTTP 500", 500, {
        code: "error.route.not.supported",
    }],
    ["HTTP 503", 503, {
        code: "error.route.not.supported",
    }],
];

for (const [label, status, body] of wiseGenericFailureScenarios) {
    test(
        "engine keeps Wise unavailable for " + label,
        async () => {
            const defaultFetch = globalThis.fetch;

            globalThis.fetch = async (url, options) => {
                if (new URL(String(url)).hostname === "api.wise.com") {
                    wiseCalls++;
                    return Response.json(body, { status });
                }

                return defaultFetch(url, options);
            };

            const result = await getProviderQuotes(
                "NGN", "CAD", 1000000
            );

            assert.ok(
                result.unavailableProviders.includes("Wise")
            );

            assert.ok(
                !result.excludedProviders.some(
                    (item) => item.provider === "Wise"
                )
            );

            assert.ok(
                !result.quotes.some(
                    (quote) => quote.provider === "Wise"
                )
            );

            assert.equal(wiseCalls, 1);
        }
    );
}

test("engine keeps Wise unavailable after malformed HTTP 422 JSON", async () => {
    const defaultFetch = globalThis.fetch;

    globalThis.fetch = async (url, options) => {
        if (new URL(String(url)).hostname === "api.wise.com") {
            wiseCalls++;
            return new Response("Invalid JSON", {
                status: 422,
            });
        }

        return defaultFetch(url, options);
    };

    const result = await getProviderQuotes(
        "NGN", "CAD", 1000000
    );

    assert.ok(
        result.unavailableProviders.includes("Wise")
    );

    assert.ok(
        !result.excludedProviders.some(
            (item) => item.provider === "Wise"
        )
    );

    assert.ok(
        !result.quotes.some(
            (quote) => quote.provider === "Wise"
        )
    );

    assert.equal(wiseCalls, 1);
});

test("engine restores Wise when a rejected corridor becomes supported", async () => {
    const defaultFetch = globalThis.fetch;

    globalThis.fetch = async (url, options) => {
        if (new URL(String(url)).hostname === "api.wise.com") {
            wiseCalls++;

            return Response.json({
                errors: [{
                    code: "error.route.not.supported",
                }],
            }, { status: 422 });
        }

        return defaultFetch(url, options);
    };

    const rejected = await getProviderQuotes(
        "NGN", "CAD", 1000000
    );

    assert.ok(
        rejected.excludedProviders.some(
            (item) =>
                item.provider === "Wise" &&
                item.status === "unsupported"
        )
    );

    assert.ok(
        !rejected.quotes.some(
            (quote) => quote.provider === "Wise"
        )
    );

    globalThis.fetch = defaultFetch;

    const recovered = await getProviderQuotes(
        "NGN", "CAD", 1000000
    );

    const quote = recovered.quotes.find(
        (item) => item.provider === "Wise"
    );

    assert.ok(quote);
    assert.equal(quote.isLive, true);
    assert.equal(quote.quoteType, "live");
    assert.equal(quote.freshnessStatus, "fresh");
    assert.equal(
        quote.eligibilityStatus,
        "live_quote_available"
    );

    assert.ok(
        !recovered.excludedProviders.some(
            (item) => item.provider === "Wise"
        )
    );

    assert.ok(
        !recovered.unavailableProviders.includes("Wise")
    );

    assert.equal(wiseCalls, 2);
});
