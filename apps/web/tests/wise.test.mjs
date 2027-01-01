import "./register-ts-resolver.mjs";

import {
    test,
    beforeEach,
    afterEach,
} from "node:test";

import assert from "node:assert/strict";

const {
    getWiseQuote,
    WiseUnsupportedCorridorError,
} = await import(
    "../app/lib/providers/wise.ts"
);

const originalFetch = globalThis.fetch;

let fetchCalls;
let lastRequest;

function createValidQuote(overrides = {}) {
    return {
        rate: 1010,
        sourceCurrency: "CAD",
        targetCurrency: "NGN",
        sourceAmount: 1000,
        rateTimestamp: new Date().toISOString(),
        paymentOptions: [
            {
                disabled: false,
                payIn: "BANK_TRANSFER",
                sourceCurrency: "CAD",
                targetCurrency: "NGN",
                sourceAmount: 1000,
                targetAmount: 1004950,
                formattedEstimatedDelivery: "Within minutes",
                fee: {
                    total: 5,
                },
            },
        ],
        ...overrides,
    };
}

function mockWiseResponse(data, status = 200) {
    globalThis.fetch = async (url, options) => {
        fetchCalls += 1;

        lastRequest = {
            url,
            options,
        };

        return new Response(JSON.stringify(data), {
            status,
            headers: {
                "Content-Type": "application/json",
            },
        });
    };
}

beforeEach(() => {
    fetchCalls = 0;
    lastRequest = null;

    mockWiseResponse(createValidQuote());
});

afterEach(() => {
    globalThis.fetch = originalFetch;
});

test("Wise returns a valid live provider quote", async () => {
    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.provider, "Wise");
    assert.equal(quote.rate, 1010);
    assert.equal(quote.fee, 5);
    assert.equal(quote.recipientReceives, 1004950);
    assert.equal(quote.deliveryTime, "Within minutes");
    assert.equal(quote.paymentMethod, "Bank Transfer");
    assert.equal(quote.isLive, true);
    assert.equal(quote.quoteType, "live");
    assert.equal(quote.source, "Wise display quote");

    assert.equal(fetchCalls, 1);
});

test("Wise normalizes lowercase and padded currency codes", async () => {
    const quote = await getWiseQuote(
        " cad ",
        " ngn ",
        1000
    );

    const requestBody = JSON.parse(
        lastRequest.options.body
    );

    assert.equal(requestBody.sourceCurrency, "CAD");
    assert.equal(requestBody.targetCurrency, "NGN");
    assert.equal(requestBody.sourceAmount, 1000);
    assert.equal(quote.provider, "Wise");
    assert.equal(fetchCalls, 1);
});
test("Wise rejects invalid transfer amounts", async () => {
    const invalidAmounts = [
        0,
        -1000,
        NaN,
        Infinity,
        -Infinity,
        "1000",
        null,
        undefined,
    ];

    for (const amount of invalidAmounts) {
        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", amount),
            /Invalid Wise quote request/
        );
    }

    assert.equal(fetchCalls, 0);
});

test("Wise rejects invalid source currency codes", async () => {
    const invalidCurrencies = [
        "",
        "CA",
        "CAD123",
        "123",
        "C@D",
        "   ",
    ];

    for (const currency of invalidCurrencies) {
        await assert.rejects(
            () => getWiseQuote(currency, "NGN", 1000),
            /Invalid Wise currency codes/
        );
    }

    assert.equal(fetchCalls, 0);
});

test("Wise rejects invalid target currency codes", async () => {
    const invalidCurrencies = [
        "",
        "NG",
        "NGN123",
        "123",
        "N@N",
        "   ",
    ];

    for (const currency of invalidCurrencies) {
        await assert.rejects(
            () => getWiseQuote("CAD", currency, 1000),
            /Invalid Wise currency codes/
        );
    }

    assert.equal(fetchCalls, 0);
});

test("Wise rejects non-string currency inputs", async () => {
    const invalidCurrencies = [
        null,
        undefined,
        123,
        {},
        [],
    ];

    for (const currency of invalidCurrencies) {
        await assert.rejects(
            () => getWiseQuote(currency, "NGN", 1000),
            /Invalid Wise quote request/
        );

        await assert.rejects(
            () => getWiseQuote("CAD", currency, 1000),
            /Invalid Wise quote request/
        );
    }

    assert.equal(fetchCalls, 0);
});

test("Wise rejects invalid exchange rates", async () => {
    const invalidRates = [
        0,
        -1010,
        "1010",
        NaN,
        Infinity,
        -Infinity,
        null,
        undefined,
    ];

    for (const rate of invalidRates) {
        globalThis.fetch = async () => ({
            ok: true,
            json: async () => createValidQuote({ rate }),
        });

        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            /Wise returned an invalid exchange rate/
        );
    }
});

test("Wise rejects invalid response structures", async () => {
    const invalidResponses = [
        null,
        [],
        "invalid response",
        123,
        true,
    ];

    for (const data of invalidResponses) {
        mockWiseResponse(data);

        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            /Wise returned an invalid response structure/
        );
    }
});

test("Wise rejects invalid payment options structures", async () => {
    const invalidOptions = [
        null,
        undefined,
        {},
        "invalid options",
        123,
    ];

    for (const paymentOptions of invalidOptions) {
        mockWiseResponse(
            createValidQuote({ paymentOptions })
        );

        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            /Wise returned invalid payment options/
        );
    }
});

test("Wise rejects empty payment options", async () => {
    mockWiseResponse(
        createValidQuote({
            paymentOptions: [],
        })
    );

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise returned no available payment options/
    );
});

test("Wise rejects disabled payment options", async () => {
    const data = createValidQuote();

    data.paymentOptions[0].disabled = true;

    mockWiseResponse(data);

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise returned no available payment options/
    );
});

test("Wise ignores malformed payment options", async () => {
    const data = createValidQuote();

    data.paymentOptions = [
        null,
        "invalid",
        123,
        [],
        { disabled: "false" },
        ...data.paymentOptions,
    ];

    mockWiseResponse(data);

    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.paymentMethod, "Bank Transfer");
    assert.equal(quote.fee, 5);
});

test("Wise prioritizes Bank Transfer over Interac", async () => {
    const data = createValidQuote();
    const bankOption = data.paymentOptions[0];

    data.paymentOptions = [
        {
            ...bankOption,
            payIn: "INTERAC",
            fee: { total: 7 },
        },
        bankOption,
    ];

    mockWiseResponse(data);

    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.paymentMethod, "Bank Transfer");
    assert.equal(quote.fee, 5);
});

test("Wise selects Interac when Bank Transfer is unavailable", async () => {
    const data = createValidQuote();
    const bankOption = data.paymentOptions[0];

    data.paymentOptions = [
        {
            ...bankOption,
            disabled: true,
        },
        {
            ...bankOption,
            payIn: "INTERAC",
            fee: { total: 7 },
        },
    ];

    mockWiseResponse(data);

    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.paymentMethod, "Interac");
    assert.equal(quote.fee, 7);
});

test("Wise accepts an available alternative payment method", async () => {
    const data = createValidQuote();

    data.paymentOptions[0].payIn = "DEBIT_CARD";

    mockWiseResponse(data);

    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.paymentMethod, "DEBIT_CARD");
});

test("Wise rejects a mismatched source currency", async () => {
    mockWiseResponse(
        createValidQuote({
            sourceCurrency: "USD",
        })
    );

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise returned a mismatched currency pair/
    );
});

test("Wise rejects a mismatched target currency", async () => {
    mockWiseResponse(
        createValidQuote({
            targetCurrency: "GBP",
        })
    );

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise returned a mismatched currency pair/
    );
});

test("Wise rejects a mismatched payment option source currency", async () => {
    const data = createValidQuote();

    data.paymentOptions[0].sourceCurrency = "USD";

    mockWiseResponse(data);

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise returned a mismatched currency pair/
    );
});

test("Wise rejects a mismatched payment option target currency", async () => {
    const data = createValidQuote();

    data.paymentOptions[0].targetCurrency = "GBP";

    mockWiseResponse(data);

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise returned a mismatched currency pair/
    );
});

test("Wise rejects mismatched and invalid source amounts", async () => {
    const invalidAmounts = [
        999,
        1001,
        0,
        -1000,
        "1000",
        NaN,
        Infinity,
        null,
    ];

    for (const sourceAmount of invalidAmounts) {
        globalThis.fetch = async () => ({
            ok: true,
            json: async () =>
                createValidQuote({ sourceAmount }),
        });

        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            /Wise returned a mismatched source amount/
        );
    }
});

test("Wise accepts minor floating-point amount differences", async () => {
    mockWiseResponse(
        createValidQuote({
            sourceAmount: 1000.0000001,
        })
    );

    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.provider, "Wise");
    assert.equal(quote.rate, 1010);
});

test("Wise accepts missing optional currency and amount fields", async () => {
    const data = createValidQuote();

    delete data.sourceCurrency;
    delete data.targetCurrency;
    delete data.sourceAmount;

    delete data.paymentOptions[0].sourceCurrency;
    delete data.paymentOptions[0].targetCurrency;
    delete data.paymentOptions[0].sourceAmount;

    mockWiseResponse(data);

    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.provider, "Wise");
    assert.equal(quote.rate, 1010);
    assert.equal(quote.isLive, true);
});

test("Wise rejects invalid transfer fees", async () => {
    const invalidFees = [
        -5,
        "5",
        NaN,
        Infinity,
        -Infinity,
        null,
        undefined,
    ];

    for (const fee of invalidFees) {
        const data = createValidQuote();

        data.paymentOptions[0].fee = {
            total: fee,
        };

        globalThis.fetch = async () => ({
            ok: true,
            json: async () => data,
        });

        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            /Wise returned an invalid transfer fee/
        );
    }
});

test("Wise accepts a zero transfer fee", async () => {
    const data = createValidQuote();

    data.paymentOptions[0].fee.total = 0;
    data.paymentOptions[0].targetAmount = 1010000;

    mockWiseResponse(data);

    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.fee, 0);
    assert.equal(quote.recipientReceives, 1010000);
});

test("Wise accepts the alternative fee structure", async () => {
    const data = createValidQuote();

    delete data.paymentOptions[0].fee;

    data.paymentOptions[0].price = {
        total: {
            value: {
                amount: 5,
            },
        },
    };

    mockWiseResponse(data);

    const quote = await getWiseQuote(
        "CAD",
        "NGN",
        1000
    );

    assert.equal(quote.fee, 5);
});

test("Wise rejects missing transfer fee information", async () => {
    const data = createValidQuote();

    delete data.paymentOptions[0].fee;
    delete data.paymentOptions[0].price;

    mockWiseResponse(data);

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise returned an invalid transfer fee/
    );
});

test("Wise rejects invalid recipient amounts", async () => {
    const invalidAmounts = [
        0,
        -1004950,
        "1004950",
        NaN,
        Infinity,
        -Infinity,
        null,
        undefined,
    ];

    for (const targetAmount of invalidAmounts) {
        const data = createValidQuote();

        data.paymentOptions[0].targetAmount =
            targetAmount;

        globalThis.fetch = async () => ({
            ok: true,
            json: async () => data,
        });

        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            /Wise returned an invalid recipient amount/
        );
    }
});

test("Wise handles unsuccessful HTTP responses", async () => {
    const errorStatuses = [
        400,
        401,
        403,
        429,
        500,
        502,
        503,
        504,
    ];

    for (const status of errorStatuses) {
        mockWiseResponse(
            { error: "Simulated API failure" },
            status
        );

        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            new RegExp(`HTTP ${status}`)
        );
    }
});

test("Wise handles network connection failures", async () => {
    globalThis.fetch = async () => {
        throw new TypeError("Simulated network failure");
    };

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Unable to connect to the Wise API/
    );
});

test("Wise handles API timeout errors", async () => {
    globalThis.fetch = async () => {
        throw new DOMException(
            "Simulated timeout",
            "TimeoutError"
        );
    };

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise quote request timed out/
    );
});

test("Wise configures an eight-second API timeout", async () => {
    const originalTimeout = AbortSignal.timeout;

    let configuredTimeout;
    let configuredSignal;

    AbortSignal.timeout = function (milliseconds) {
        configuredTimeout = milliseconds;

        configuredSignal = originalTimeout.call(
            AbortSignal,
            milliseconds
        );

        return configuredSignal;
    };

    try {
        await getWiseQuote("CAD", "NGN", 1000);

        assert.equal(configuredTimeout, 8000);

        assert.ok(
            lastRequest.options.signal instanceof AbortSignal
        );

        assert.equal(
            lastRequest.options.signal,
            configuredSignal
        );

        assert.equal(
            lastRequest.options.cache,
            "no-store"
        );

        assert.equal(
            lastRequest.options.method,
            "POST"
        );
    } finally {
        AbortSignal.timeout = originalTimeout;
    }
});

test("Wise handles cancellation when the timeout signal aborts", async () => {
    const originalTimeout = AbortSignal.timeout;
    const controller = new AbortController();

    AbortSignal.timeout = () => controller.signal;

    globalThis.fetch = async (url, options) => {
        controller.abort();

        throw options.signal.reason;
    };

    try {
        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            /Wise quote request timed out/
        );

        assert.equal(controller.signal.aborted, true);
    } finally {
        AbortSignal.timeout = originalTimeout;
    }
});

test("Wise handles malformed JSON responses", async () => {
    globalThis.fetch = async () =>
        new Response("{invalid JSON", {
            status: 200,
            headers: {
                "Content-Type": "application/json",
            },
        });

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Unable to read the Wise quote response/
    );
});

test("Wise handles empty response bodies", async () => {
    globalThis.fetch = async () =>
        new Response("", {
            status: 200,
        });

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Unable to read the Wise quote response/
    );
});

test("Wise handles interrupted response bodies", async () => {
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => {
            throw new TypeError(
                "Simulated response interruption"
            );
        },
    });

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Unable to read the Wise quote response/
    );
});

test("Wise handles response body timeout errors", async () => {
    globalThis.fetch = async () => ({
        ok: true,
        json: async () => {
            throw new DOMException(
                "Simulated response timeout",
                "TimeoutError"
            );
        },
    });

    await assert.rejects(
        () => getWiseQuote("CAD", "NGN", 1000),
        /Wise quote response timed out/
    );
});

test("Wise handles timeout cancellation during response reading", async () => {
    const originalTimeout = AbortSignal.timeout;
    const controller = new AbortController();

    AbortSignal.timeout = () => controller.signal;

    globalThis.fetch = async (url, options) => ({
        ok: true,
        json: async () => {
            assert.equal(
                options.signal,
                controller.signal
            );

            controller.abort();

            throw options.signal.reason;
        },
    });

    try {
        await assert.rejects(
            () => getWiseQuote("CAD", "NGN", 1000),
            /Wise quote response timed out/
        );

        assert.equal(controller.signal.aborted, true);
    } finally {
        AbortSignal.timeout = originalTimeout;
    }
});

test("Wise preserves a fresh provider rate timestamp", async () => {
    const rateTimestamp = new Date(
        Date.now() - 30000
    ).toISOString();

    mockWiseResponse(
        createValidQuote({ rateTimestamp })
    );

    const quote = await getWiseQuote("CAD", "NGN", 1000);

    assert.equal(quote.providerRateUpdatedAt, rateTimestamp);
    assert.equal(quote.updatedAt, rateTimestamp);
    assert.equal(quote.freshnessStatus, "fresh");
    assert.equal(quote.isLive, true);
    assert.equal(fetchCalls, 1);
});

test("Wise classifies an older provider rate as stale", async () => {
    const rateTimestamp = new Date(
        Date.now() - 10 * 60 * 1000
    ).toISOString();

    mockWiseResponse(
        createValidQuote({ rateTimestamp })
    );

    const quote = await getWiseQuote("CAD", "NGN", 1000);

    assert.equal(quote.providerRateUpdatedAt, rateTimestamp);
    assert.equal(quote.updatedAt, rateTimestamp);
    assert.equal(quote.freshnessStatus, "stale");
    assert.equal(quote.isLive, true);
    assert.equal(fetchCalls, 1);
});

test("Wise records retrieval time separately from rate time", async () => {
    const rateTimestamp = new Date(
        Date.now() - 60000
    ).toISOString();

    mockWiseResponse(
        createValidQuote({ rateTimestamp })
    );

    const beforeRetrieval = Date.now();

    const quote = await getWiseQuote("CAD", "NGN", 1000);

    const afterRetrieval = Date.now();
    const retrievedAt = Date.parse(quote.retrievedAt);

    assert.ok(Number.isFinite(retrievedAt));
    assert.ok(retrievedAt >= beforeRetrieval);
    assert.ok(retrievedAt <= afterRetrieval);

    assert.notEqual(
        quote.retrievedAt,
        quote.providerRateUpdatedAt
    );
});

test("Wise classifies a missing rate timestamp as unknown", async () => {
    mockWiseResponse(
        createValidQuote({ rateTimestamp: undefined })
    );

    const quote = await getWiseQuote("CAD", "NGN", 1000);

    assert.equal(quote.providerRateUpdatedAt, null);
    assert.equal(quote.freshnessStatus, "unknown");
    assert.equal(quote.updatedAt, quote.retrievedAt);
});

test("Wise classifies a null rate timestamp as unknown", async () => {
    mockWiseResponse(
        createValidQuote({ rateTimestamp: null })
    );

    const quote = await getWiseQuote("CAD", "NGN", 1000);

    assert.equal(quote.providerRateUpdatedAt, null);
    assert.equal(quote.freshnessStatus, "unknown");
    assert.equal(quote.updatedAt, quote.retrievedAt);
});

test("Wise classifies invalid rate timestamps as unknown", async () => {
    const invalidTimestamps = [
        "",
        "   ",
        "invalid-date",
        123,
        true,
        {},
        [],
    ];

    for (const rateTimestamp of invalidTimestamps) {
        mockWiseResponse(
            createValidQuote({ rateTimestamp })
        );

        const quote = await getWiseQuote("CAD", "NGN", 1000);

        assert.equal(quote.providerRateUpdatedAt, null);
        assert.equal(quote.freshnessStatus, "unknown");
        assert.equal(quote.updatedAt, quote.retrievedAt);
    }
});

test("Wise classifies a future rate timestamp as unknown", async () => {
    const rateTimestamp = new Date(
        Date.now() + 60 * 60 * 1000
    ).toISOString();

    mockWiseResponse(
        createValidQuote({ rateTimestamp })
    );

    const quote = await getWiseQuote("CAD", "NGN", 1000);

    assert.equal(quote.providerRateUpdatedAt, null);
    assert.equal(quote.freshnessStatus, "unknown");
    assert.equal(quote.updatedAt, quote.retrievedAt);
});

test("Wise preserves pricing when rate freshness is unknown", async () => {
    mockWiseResponse(
        createValidQuote({ rateTimestamp: undefined })
    );

    const quote = await getWiseQuote("CAD", "NGN", 1000);

    assert.equal(quote.rate, 1010);
    assert.equal(quote.fee, 5);
    assert.equal(quote.recipientReceives, 1004950);
    assert.equal(quote.deliveryTime, "Within minutes");
    assert.equal(quote.paymentMethod, "Bank Transfer");
    assert.equal(quote.isLive, true);
    assert.equal(quote.quoteType, "live");
    assert.equal(quote.freshnessStatus, "unknown");
});


for (const target of ["CAD", "USD", "GBP", "EUR"]) {
    test(
        "Wise classifies explicit route rejection for NGN-" + target,
        async () => {
            mockWiseResponse({
                errors: [{
                    code: "error.route.not.supported",
                    message: "Unsupported route",
                    arguments: [{
                        source: "NGN",
                        target,
                    }],
                }],
            }, 422);

            await assert.rejects(
                () => getWiseQuote("NGN", target, 1000000),
                WiseUnsupportedCorridorError
            );

            assert.equal(fetchCalls, 1);
        }
    );
}

test("Wise recognizes a top-level unsupported route code", async () => {
    mockWiseResponse({
        code: "error.route.not.supported",
    }, 422);

    await assert.rejects(
        () => getWiseQuote("NGN", "CAD", 1000000),
        WiseUnsupportedCorridorError
    );
});

const genericWiseFailures = [
    ["unrelated validation error", 422, {
        errors: [{ code: "error.amount.invalid" }],
    }],
    ["similar but incorrect error code", 422, {
        errors: [{ code: "error.route.not.supported.extra" }],
    }],
    ["message without exact error code", 422, {
        errors: [{ message: "error.route.not.supported" }],
    }],
    ["empty error array", 422, { errors: [] }],
    ["malformed error entries", 422, {
        errors: [null, 123, "error.route.not.supported"],
    }],
    ["null response", 422, null],
    ["HTTP 400", 400, {
        code: "error.route.not.supported",
    }],
    ["HTTP 429", 429, {
        code: "error.route.not.supported",
    }],
    ["HTTP 503", 503, {
        code: "error.route.not.supported",
    }],
];

for (const [label, status, body] of genericWiseFailures) {
    test("Wise preserves generic failure for " + label, async () => {
        mockWiseResponse(body, status);

        await assert.rejects(
            () => getWiseQuote("NGN", "CAD", 1000000),
            (error) => {
                assert.ok(error instanceof Error);
                assert.ok(
                    !(error instanceof WiseUnsupportedCorridorError)
                );
                assert.match(error.message, /HTTP/);
                return true;
            }
        );
    });
}

test("Wise does not classify malformed HTTP 422 JSON as unsupported", async () => {
    globalThis.fetch = async () =>
        new Response("Invalid JSON", { status: 422 });

    await assert.rejects(
        () => getWiseQuote("NGN", "CAD", 1000000),
        (error) => {
            assert.ok(error instanceof Error);
            assert.ok(
                !(error instanceof WiseUnsupportedCorridorError)
            );
            assert.match(error.message, /HTTP 422/);
            return true;
        }
    );
});

test("Wise retries a previously unsupported corridor successfully", async () => {
    mockWiseResponse({
        errors: [{
            code: "error.route.not.supported",
        }],
    }, 422);

    await assert.rejects(
        () => getWiseQuote("NGN", "CAD", 1000000),
        WiseUnsupportedCorridorError
    );

    mockWiseResponse(createValidQuote({
        rate: 0.001,
        sourceCurrency: "NGN",
        targetCurrency: "CAD",
        sourceAmount: 1000000,
        paymentOptions: [{
            disabled: false,
            payIn: "BANK_TRANSFER",
            payOut: "BANK_TRANSFER",
            sourceCurrency: "NGN",
            targetCurrency: "CAD",
            sourceAmount: 1000000,
            targetAmount: 995,
            formattedEstimatedDelivery: "Within minutes",
            fee: { total: 5000 },
        }],
    }));

    const quote = await getWiseQuote(
        "NGN", "CAD", 1000000
    );

    assert.equal(quote.provider, "Wise");
    assert.equal(quote.quoteType, "live");
    assert.equal(quote.isLive, true);
    assert.equal(quote.recipientReceives, 995);
    assert.equal(quote.freshnessStatus, "fresh");
    assert.equal(fetchCalls, 2);
});
