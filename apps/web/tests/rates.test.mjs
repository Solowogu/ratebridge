import "./register-ts-resolver.mjs";


import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
const { GET } = await import(
  "../app/api/rates/route.ts"
);

const DAY_MS = 86400000;

function dateOffset(days) {
    return new Date(Date.now() + days * DAY_MS)
        .toISOString()
        .slice(0, 10);
}

const today = dateOffset(0);
const tomorrow = dateOffset(1);
const yesterday = dateOffset(-1);
const historicalDate = dateOffset(-7);
const outsideRange = dateOffset(-8);

function rateRecord(overrides = {}) {
    return {
        base: "CAD",
        quote: "USD",
        rate: 0.6959,
        date: today,
        ...overrides,
    };
}

function mockResponse(data) {
    return {
        ok: true,
        status: 200,
        json: async () => data,
    };
}

async function requestRate(from = "CAD", to = "USD") {
    const request = new NextRequest(
        `http://localhost:3000/api/rates?from=${from}&to=${to}`
    );

    const response = await GET(request);

    return {
        status: response.status,
        data: await response.json(),
    };
}

function mockFallback(t, historicalRecords, latestOverrides = {}) {
    const calls = [];

    t.mock.method(globalThis, "fetch", async (url) => {
        const parsed = new URL(url);
        calls.push(parsed);

        if (parsed.pathname === "/v2/rate/CAD/USD") {
            return mockResponse(
                rateRecord({
                    date: tomorrow,
                    ...latestOverrides,
                })
            );
        }

        if (parsed.pathname === "/v2/rates") {
            return mockResponse(historicalRecords);
        }

        throw new Error(`Unexpected request: ${url}`);
    });

    return calls;
}

// Original rate and date validation tests.

const cases = [
    {
        name: "Accepts a valid positive rate",
        rate: 0.6959,
        date: today,
        status: 200,
    },
    {
        name: "Rejects a zero rate",
        rate: 0,
        date: today,
        status: 500,
        error: /invalid exchange rate/i,
    },
    {
        name: "Rejects a negative rate",
        rate: -1,
        date: today,
        status: 500,
        error: /invalid exchange rate/i,
    },
    {
        name: "Rejects a non-numeric rate",
        rate: "0.6959",
        date: today,
        status: 500,
        error: /invalid exchange rate/i,
    },
    {
        name: "Rejects an infinite rate",
        rate: Infinity,
        date: today,
        status: 500,
        error: /invalid exchange rate/i,
    },
    {
        name: "Accepts a valid historical date",
        rate: 0.6959,
        date: historicalDate,
        status: 200,
    },
    {
        name: "Rejects a missing date",
        rate: 0.6959,
        date: undefined,
        status: 500,
        error: /invalid reference date/i,
    },
    {
        name: "Rejects an invalid date format",
        rate: 0.6959,
        date: "24/12/2026",
        status: 500,
        error: /invalid reference date/i,
    },
    {
        name: "Rejects an invalid calendar date",
        rate: 0.6959,
        date: "2026-02-30",
        status: 500,
        error: /invalid reference date/i,
    },
];

for (const scenario of cases) {
    test(scenario.name, async (t) => {
        let fetchCalls = 0;

        t.mock.method(globalThis, "fetch", async () => {
            fetchCalls++;

            return mockResponse(
                rateRecord({
                    rate: scenario.rate,
                    date: scenario.date,
                })
            );
        });

        const { status, data } = await requestRate();

        assert.equal(status, scenario.status);
        assert.equal(fetchCalls, 1);

        if (scenario.status === 200) {
            assert.equal(data.rate, scenario.rate);
            assert.equal(data.date, scenario.date);
            assert.equal(data.source, "Frankfurter");
            assert.equal(data.historicalFallback, false);
        } else {
            assert.match(data.error, scenario.error);
            assert.equal(data.rate, undefined);
        }
    });
}

// Historical fallback tests.

test("Recovers from a future-dated reference rate", async (t) => {
    const calls = mockFallback(t, [
        rateRecord({ rate: 0.69, date: yesterday }),
    ]);

    const { status, data } = await requestRate();

    assert.equal(status, 200);
    assert.equal(data.rate, 0.69);
    assert.equal(data.date, yesterday);
    assert.equal(data.historicalFallback, true);
    assert.equal(calls.length, 2);

    assert.equal(calls[1].searchParams.get("base"), "CAD");
    assert.equal(calls[1].searchParams.get("quotes"), "USD");
    assert.equal(
        calls[1].searchParams.get("from"),
        historicalDate
    );
    assert.equal(calls[1].searchParams.get("to"), today);
});

test("Selects the most recent valid historical rate", async (t) => {
    mockFallback(t, [
        rateRecord({ rate: 0.68, date: historicalDate }),
        rateRecord({ rate: 0.70, date: today }),
        rateRecord({ rate: 0.69, date: yesterday }),
    ]);

    const { status, data } = await requestRate();

    assert.equal(status, 200);
    assert.equal(data.rate, 0.70);
    assert.equal(data.date, today);
    assert.equal(data.historicalFallback, true);
});

test("Rejects future-dated historical records", async (t) => {
    mockFallback(t, [
        rateRecord({ rate: 0.99, date: tomorrow }),
        rateRecord({ rate: 0.69, date: yesterday }),
    ]);

    const { status, data } = await requestRate();

    assert.equal(status, 200);
    assert.equal(data.rate, 0.69);
    assert.equal(data.date, yesterday);
});

test("Rejects historical records outside the lookback window", async (t) => {
    mockFallback(t, [
        rateRecord({ rate: 0.99, date: outsideRange }),
    ]);

    const { status, data } = await requestRate();

    assert.equal(status, 500);
    assert.match(data.error, /no valid historical reference rate/i);
    assert.equal(data.rate, undefined);
});

test("Accepts the seven-day lookback boundary", async (t) => {
    mockFallback(t, [
        rateRecord({ rate: 0.68, date: historicalDate }),
    ]);

    const { status, data } = await requestRate();

    assert.equal(status, 200);
    assert.equal(data.date, historicalDate);
    assert.equal(data.historicalFallback, true);
});

test("Ignores invalid historical rates and dates", async (t) => {
    mockFallback(t, [
        rateRecord({ rate: 0 }),
        rateRecord({ rate: -1 }),
        rateRecord({ rate: Infinity }),
        rateRecord({ rate: NaN }),
        rateRecord({ rate: "0.99" }),
        rateRecord({ date: "invalid-date" }),
        rateRecord({ date: "2026-02-30" }),
        rateRecord({ date: undefined }),
        null,
        rateRecord({ rate: 0.69, date: yesterday }),
    ]);

    const { status, data } = await requestRate();

    assert.equal(status, 200);
    assert.equal(data.rate, 0.69);
    assert.equal(data.date, yesterday);
});

test("Rejects mismatched historical currency pairs", async (t) => {
    mockFallback(t, [
        rateRecord({ base: "EUR", rate: 0.99 }),
        rateRecord({ quote: "GBP", rate: 0.98 }),
        rateRecord({ rate: 0.69, date: yesterday }),
    ]);

    const { status, data } = await requestRate();

    assert.equal(status, 200);
    assert.equal(data.rate, 0.69);
    assert.equal(data.base, "CAD");
    assert.equal(data.target, "USD");
});

test("Rejects a mismatched latest currency pair", async (t) => {
    const calls = mockFallback(t, [], {
        base: "EUR",
        date: today,
    });

    const { status, data } = await requestRate();

    assert.equal(status, 500);
    assert.match(data.error, /currency pair mismatch/i);
    assert.equal(calls.length, 1);
});

test("Rejects a malformed historical response", async (t) => {
    mockFallback(t, rateRecord());

    const { status, data } = await requestRate();

    assert.equal(status, 500);
    assert.match(data.error, /invalid historical rate response/i);
    assert.equal(data.rate, undefined);
});

test("Fails safely when historical records are empty", async (t) => {
    mockFallback(t, []);

    const { status, data } = await requestRate();

    assert.equal(status, 500);
    assert.match(data.error, /no valid historical reference rate/i);
    assert.equal(data.rate, undefined);
});

test("Never returns a future rate when fallback also fails", async (t) => {
    const calls = mockFallback(t, [
        rateRecord({ date: tomorrow }),
    ]);

    const { status, data } = await requestRate();

    assert.equal(status, 500);
    assert.match(data.error, /no valid historical reference rate/i);
    assert.equal(data.rate, undefined);
    assert.equal(calls.length, 2);
});

test("Fails safely when historical API request fails", async (t) => {
    t.mock.method(globalThis, "fetch", async (url) => {
        const parsed = new URL(url);

        if (parsed.pathname === "/v2/rates") {
            return {
                ok: false,
                status: 503,
            };
        }

        return mockResponse(rateRecord({ date: tomorrow }));
    });

    const { status, data } = await requestRate();

    assert.equal(status, 500);
    assert.match(data.error, /unable to retrieve/i);
    assert.equal(data.rate, undefined);
});

// CBN provider restriction and cross-currency tests.

test("Preserves the CBN restriction during historical fallback", async (t) => {
    const calls = [];

    t.mock.method(globalThis, "fetch", async (url) => {
        const parsed = new URL(url);
        calls.push(parsed);

        const record = {
            base: "USD",
            quote: "NGN",
            rate: 1396.96,
            date: yesterday,
        };

        if (parsed.pathname === "/v2/rate/USD/NGN") {
            return mockResponse({
                ...record,
                date: tomorrow,
            });
        }

        if (parsed.pathname === "/v2/rates") {
            return mockResponse([record]);
        }

        throw new Error(`Unexpected request: ${url}`);
    });

    const { status, data } = await requestRate("USD", "NGN");

    assert.equal(status, 200);
    assert.equal(data.rate, 1396.96);
    assert.equal(data.source, "Central Bank of Nigeria");
    assert.equal(data.historicalFallback, true);
    assert.equal(calls.length, 2);

    for (const call of calls) {
        assert.equal(call.searchParams.get("providers"), "CBN");
    }

    assert.equal(calls[1].searchParams.get("base"), "USD");
    assert.equal(calls[1].searchParams.get("quotes"), "NGN");
    assert.equal(data.components[0].historicalFallback, true);
});

test("Propagates historical fallback through CAD to NGN conversion", async (t) => {
    t.mock.method(globalThis, "fetch", async (url) => {
        const parsed = new URL(url);

        if (parsed.pathname === "/v2/rate/USD/NGN") {
            assert.equal(parsed.searchParams.get("providers"), "CBN");

            return mockResponse({
                base: "USD",
                quote: "NGN",
                rate: 1396.96,
                date: historicalDate,
            });
        }

        if (parsed.pathname === "/v2/rate/USD/CAD") {
            return mockResponse(
                rateRecord({ base: "USD", quote: "CAD", rate: 1.44, date: tomorrow })
            );
        }

        if (parsed.pathname === "/v2/rates") {
            return mockResponse([
                rateRecord({ base: "USD", quote: "CAD", rate: 1.435, date: today }),
            ]);
        }

        throw new Error(`Unexpected request: ${url}`);
    });

    const { status, data } = await requestRate("CAD", "NGN");

    assert.equal(status, 200);
    assert.ok(
        Math.abs(data.rate - 1396.96 / 1.435) < 0.000001
    );
    assert.equal(data.date, historicalDate);
    assert.equal(data.historicalFallback, true);
    assert.equal(
        data.source,
        "Frankfurter and Central Bank of Nigeria"
    );

    assert.equal(data.components.length, 2);

    const cbn = data.components.find(
        (component) =>
            component.from === "USD" && component.to === "NGN"
    );

    const frankfurter = data.components.find(
        (component) =>
            component.from === "USD" && component.to === "CAD"
    );

    assert.equal(cbn.date, historicalDate);
    assert.equal(cbn.historicalFallback, false);
    assert.equal(frankfurter.date, today);
    assert.equal(frankfurter.historicalFallback, true);
});

test("Same-currency conversion requires no external API request", async (t) => {
    let fetchCalls = 0;

    t.mock.method(globalThis, "fetch", async () => {
        fetchCalls++;
        throw new Error("Unexpected external API request");
    });

    const { status, data } = await requestRate("CAD", "CAD");

    assert.equal(status, 200);
    assert.equal(data.rate, 1);
    assert.equal(data.date, today);
    assert.equal(data.historicalFallback, false);
    assert.equal(fetchCalls, 0);
});

test("Rejects invalid currency codes without external API requests", async (t) => {
    let fetchCalls = 0;

    t.mock.method(globalThis, "fetch", async () => {
        fetchCalls++;
        throw new Error("Unexpected external API request");
    });

    const { status, data } = await requestRate("INVALID", "USD");

    assert.equal(status, 400);
    assert.match(data.error, /invalid currency codes/i);
    assert.equal(fetchCalls, 0);
});

// ==========================================
// SIGNED REFERENCE-RATE API INTEGRATION
// ==========================================

const {
    verifyReferenceRateToken,
    REFERENCE_RATE_TOKEN_MAX_AGE_MS,
} = await import(
    "../app/lib/providers/reference-rate-token.ts"
);

const SNAPSHOT_TEST_SECRET = "ab".repeat(32);

function configureSnapshotSecret(
    t,
    secret = SNAPSHOT_TEST_SECRET
) {
    const original =
        process.env.COMPARISON_SIGNING_SECRET;

    if (secret === null) {
        delete process.env.COMPARISON_SIGNING_SECRET;
    } else {
        process.env.COMPARISON_SIGNING_SECRET =
            secret;
    }

    t.after(() => {
        if (original === undefined) {
            delete process.env.COMPARISON_SIGNING_SECRET;
        } else {
            process.env.COMPARISON_SIGNING_SECRET =
                original;
        }
    });
}

async function requestSignedRate(
    from = "CAD",
    to = "USD"
) {
    const request = new NextRequest(
        `http://localhost:3000/api/rates?from=${from}&to=${to}`
    );

    const response = await GET(request);

    return {
        status: response.status,
        headers: response.headers,
        data: await response.json(),
    };
}

function mockValidReferenceRate(t) {
    let fetchCalls = 0;

    t.mock.method(
        globalThis,
        "fetch",
        async () => {
            fetchCalls++;

            return mockResponse(
                rateRecord()
            );
        }
    );

    return () => fetchCalls;
}

function assertSignedSnapshot(
    data,
    from,
    to
) {
    assert.equal(
        typeof data.referenceRateToken,
        "string"
    );

    const payload = verifyReferenceRateToken(
        data.referenceRateToken,
        from,
        to
    );

    assert.ok(payload);
    assert.equal(payload.fromCurrency, from);
    assert.equal(payload.toCurrency, to);
    assert.equal(payload.rate, data.rate);
    assert.equal(payload.date, data.date);
    assert.equal(payload.source, data.source);

    assert.equal(
        payload.historicalFallback,
        data.historicalFallback
    );

    return payload;
}

test("26 - CAD to USD returns an authentic signed snapshot", async (t) => {
    configureSnapshotSecret(t);

    const fetchCount =
        mockValidReferenceRate(t);

    const { status, data } =
        await requestSignedRate();

    assert.equal(status, 200);
    assert.equal(data.rate, 0.6959);
    assert.equal(data.source, "Frankfurter");

    assertSignedSnapshot(data, "CAD", "USD");

    assert.equal(fetchCount(), 1);
});

test("27 - CAD to NGN signs the combined reference rate", async (t) => {
    configureSnapshotSecret(t);

    const calls = [];

    t.mock.method(
        globalThis,
        "fetch",
        async (url) => {
            const parsed = new URL(url);
            calls.push(parsed);

            if (
                parsed.pathname ===
                "/v2/rate/USD/NGN"
            ) {
                assert.equal(
                    parsed.searchParams.get("providers"),
                    "CBN"
                );

                return mockResponse({
                    base: "USD",
                    quote: "NGN",
                    rate: 1396.96,
                    date: yesterday,
                });
            }

            if (
                parsed.pathname ===
                "/v2/rate/USD/CAD"
            ) {
                return mockResponse(
                    rateRecord({ base: "USD", quote: "CAD", rate: 1.44 })
                );
            }

            throw new Error(
                `Unexpected request: ${url}`
            );
        }
    );

    const { status, data } =
        await requestSignedRate("CAD", "NGN");

    assert.equal(status, 200);

    assert.ok(
        Math.abs(
            data.rate - 1396.96 / 1.44
        ) < 0.000001
    );

    assert.equal(data.date, yesterday);

    assert.equal(
        data.source,
        "Frankfurter and Central Bank of Nigeria"
    );

    assertSignedSnapshot(data, "CAD", "NGN");

    assert.equal(calls.length, 2);
});

test("28 - Same-currency conversion issues a signed rate of one", async (t) => {
    configureSnapshotSecret(t);

    let fetchCalls = 0;

    t.mock.method(
        globalThis,
        "fetch",
        async () => {
            fetchCalls++;

            throw new Error(
                "Unexpected external API request"
            );
        }
    );

    const { status, data } =
        await requestSignedRate("CAD", "CAD");

    assert.equal(status, 200);
    assert.equal(data.rate, 1);
    assert.equal(data.source, "Same currency");

    assertSignedSnapshot(data, "CAD", "CAD");

    assert.equal(fetchCalls, 0);
});

test("29 - Historical fallback preserves the signed publication date", async (t) => {
    configureSnapshotSecret(t);

    const calls = mockFallback(t, [
        rateRecord({
            rate: 0.69,
            date: yesterday,
        }),
    ]);

    const { status, data } =
        await requestSignedRate();

    assert.equal(status, 200);
    assert.equal(data.date, yesterday);
    assert.equal(data.historicalFallback, true);

    const payload = assertSignedSnapshot(
        data,
        "CAD",
        "USD"
    );

    assert.equal(payload.date, yesterday);
    assert.equal(payload.historicalFallback, true);
    assert.equal(calls.length, 2);
});

test("30 - Missing signing secret preserves the reference rate", async (t) => {
    configureSnapshotSecret(t, null);

    const fetchCount =
        mockValidReferenceRate(t);

    const { status, data } =
        await requestSignedRate();

    assert.equal(status, 200);
    assert.equal(data.rate, 0.6959);
    assert.equal(data.referenceRateToken, null);
    assert.equal(fetchCount(), 1);
});

test("31 - Invalid signing secret preserves the reference rate", async (t) => {
    configureSnapshotSecret(
        t,
        "invalid-test-secret"
    );

    mockValidReferenceRate(t);

    const { status, data } =
        await requestSignedRate();

    assert.equal(status, 200);
    assert.equal(data.rate, 0.6959);
    assert.equal(data.referenceRateToken, null);
});

test("32 - Unsupported snapshot currency preserves existing rate functionality", async (t) => {
    configureSnapshotSecret(t);

    let fetchCalls = 0;

    t.mock.method(
        globalThis,
        "fetch",
        async () => {
            fetchCalls++;

            return mockResponse({
                base: "CAD",
                quote: "JPY",
                rate: 110,
                date: today,
            });
        }
    );

    const { status, data } =
        await requestSignedRate("CAD", "JPY");

    assert.equal(status, 200);
    assert.equal(data.rate, 110);
    assert.equal(data.referenceRateToken, null);
    assert.equal(fetchCalls, 1);
});

test("33 - Invalid exchange rates never receive signed snapshots", async (t) => {
    configureSnapshotSecret(t);

    t.mock.method(
        globalThis,
        "fetch",
        async () => {
            return mockResponse(
                rateRecord({ rate: -1 })
            );
        }
    );

    const { status, data } =
        await requestSignedRate();

    assert.equal(status, 500);
    assert.equal(data.rate, undefined);
    assert.equal(
        data.referenceRateToken,
        undefined
    );
});

test("34 - API-issued snapshot rejects a mismatched currency pair", async (t) => {
    configureSnapshotSecret(t);

    mockValidReferenceRate(t);

    const { status, data } =
        await requestSignedRate();

    assert.equal(status, 200);

    assertSignedSnapshot(data, "CAD", "USD");

    assert.equal(
        verifyReferenceRateToken(
            data.referenceRateToken,
            "CAD",
            "NGN"
        ),
        null
    );
});

test("35 - Signed external rate responses cannot be cached", async (t) => {
    configureSnapshotSecret(t);

    mockValidReferenceRate(t);

    const { status, headers, data } =
        await requestSignedRate();

    assert.equal(status, 200);

    assertSignedSnapshot(data, "CAD", "USD");

    assert.equal(
        headers.get("cache-control"),
        "no-store"
    );
});

test("36 - Signed same-currency responses cannot be cached", async (t) => {
    configureSnapshotSecret(t);

    t.mock.method(
        globalThis,
        "fetch",
        async () => {
            throw new Error(
                "Unexpected external API request"
            );
        }
    );

    const { status, headers, data } =
        await requestSignedRate("CAD", "CAD");

    assert.equal(status, 200);

    assertSignedSnapshot(data, "CAD", "CAD");

    assert.equal(
        headers.get("cache-control"),
        "no-store"
    );
});

test("37 - API-issued snapshot expires after five minutes", async (t) => {
    configureSnapshotSecret(t);

    mockValidReferenceRate(t);

    const beforeRequest = Date.now();

    const { status, data } =
        await requestSignedRate();

    const afterRequest = Date.now();

    assert.equal(status, 200);

    const payload = assertSignedSnapshot(
        data,
        "CAD",
        "USD"
    );

    assert.ok(
        payload.issuedAt >= beforeRequest
    );

    assert.ok(
        payload.issuedAt <= afterRequest
    );

    assert.equal(
        payload.expiresAt - payload.issuedAt,
        REFERENCE_RATE_TOKEN_MAX_AGE_MS
    );

    assert.equal(
        verifyReferenceRateToken(
            data.referenceRateToken,
            "CAD",
            "USD",
            payload.expiresAt
        ),
        null
    );
});


// ==========================================
// UNIFIED USD-BASED NGN RECIPROCAL TESTS
// ==========================================

const ngnReciprocalFixtures = [
    { currency: "CAD", usdRate: 1.44 },
    { currency: "USD", usdRate: 1 },
    { currency: "GBP", usdRate: 0.785 },
    { currency: "EUR", usdRate: 0.943 },
];

for (const { currency, usdRate } of ngnReciprocalFixtures) {
    for (const fallback of [false, true]) {
        test(
            `Unified NGN rates: ${currency} reciprocal consistency (${fallback ? "historical fallback" : "normal"})`,
            async (t) => {
                configureSnapshotSecret(t);

                const cbnRate = 1381.01;
                const calls = [];

                t.mock.method(globalThis, "fetch", async (url) => {
                    const parsed = new URL(url);
                    calls.push(parsed);

                    const cbnRecord = {
                        base: "USD",
                        quote: "NGN",
                        rate: cbnRate,
                        date: yesterday,
                    };

                    const foreignRecord = {
                        base: "USD",
                        quote: currency,
                        rate: usdRate,
                        date: today,
                    };

                    if (parsed.pathname === "/v2/rate/USD/NGN") {
                        assert.equal(
                            parsed.searchParams.get("providers"),
                            "CBN"
                        );

                        return mockResponse({
                            ...cbnRecord,
                            date: fallback ? tomorrow : yesterday,
                        });
                    }

                    if (
                        currency !== "USD" &&
                        parsed.pathname === `/v2/rate/USD/${currency}`
                    ) {
                        assert.equal(
                            parsed.searchParams.has("providers"),
                            false
                        );

                        return mockResponse({
                            ...foreignRecord,
                            date: fallback ? tomorrow : today,
                        });
                    }

                    if (parsed.pathname === "/v2/rates") {
                        assert.equal(
                            parsed.searchParams.get("base"),
                            "USD"
                        );

                        assert.equal(
                            parsed.searchParams.get("to"),
                            today
                        );

                        const quote =
                            parsed.searchParams.get("quotes");

                        if (quote === "NGN") {
                            assert.equal(
                                parsed.searchParams.get("providers"),
                                "CBN"
                            );

                            return mockResponse([cbnRecord]);
                        }

                        if (
                            currency !== "USD" &&
                            quote === currency
                        ) {
                            assert.equal(
                                parsed.searchParams.has("providers"),
                                false
                            );

                            return mockResponse([foreignRecord]);
                        }
                    }

                    throw new Error(`Unexpected request: ${url}`);
                });

                const inbound = await requestSignedRate(
                    currency,
                    "NGN"
                );

                const outbound = await requestSignedRate(
                    "NGN",
                    currency
                );

                assert.equal(inbound.status, 200);
                assert.equal(outbound.status, 200);

                assert.ok(
                    Math.abs(
                        inbound.data.rate - cbnRate / usdRate
                    ) < 1e-9
                );

                assert.ok(
                    Math.abs(
                        outbound.data.rate - usdRate / cbnRate
                    ) < 1e-12
                );

                assert.ok(
                    Math.abs(
                        inbound.data.rate * outbound.data.rate - 1
                    ) < 1e-12
                );

                const expectedSource =
                    currency === "USD"
                        ? "Central Bank of Nigeria"
                        : "Frankfurter and Central Bank of Nigeria";

                for (const result of [inbound, outbound]) {
                    assert.equal(result.data.date, yesterday);
                    assert.equal(result.data.source, expectedSource);

                    assert.equal(
                        result.data.historicalFallback,
                        fallback
                    );

                    assert.equal(
                        result.headers.get("cache-control"),
                        "no-store"
                    );

                    assert.equal(
                        result.data.components.length,
                        currency === "USD" ? 1 : 2
                    );

                    const cbn = result.data.components.find(
                        (component) =>
                            component.from === "USD" &&
                            component.to === "NGN"
                    );

                    assert.ok(cbn);
                    assert.equal(cbn.date, yesterday);
                    assert.equal(cbn.source, "Central Bank of Nigeria");
                    assert.equal(cbn.historicalFallback, fallback);

                    if (currency !== "USD") {
                        const foreign = result.data.components.find(
                            (component) =>
                                component.from === "USD" &&
                                component.to === currency
                        );

                        assert.ok(foreign);
                        assert.equal(foreign.date, today);
                        assert.equal(foreign.source, "Frankfurter");
                        assert.equal(
                            foreign.historicalFallback,
                            fallback
                        );
                    }
                }

                assert.deepEqual(
                    inbound.data.components,
                    outbound.data.components
                );

                assertSignedSnapshot(
                    inbound.data,
                    currency,
                    "NGN"
                );

                assertSignedSnapshot(
                    outbound.data,
                    "NGN",
                    currency
                );

                const expectedCalls =
                    (currency === "USD" ? 2 : 4) *
                    (fallback ? 2 : 1);

                assert.equal(calls.length, expectedCalls);
            }
        );
    }
}
