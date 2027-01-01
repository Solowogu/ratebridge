import "./register-ts-resolver.mjs";
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";

const { handleProviderQuotes } = await import(
    "../app/api/provider-quotes/handler.ts"
);

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.EXCHANGE_RATE_API_KEY;

let referenceCalls;
let wiseCalls;
let unexpectedCalls;
let referenceFailure;
let wiseFailure;

beforeEach(() => {
    referenceCalls = 0;
    wiseCalls = 0;
    unexpectedCalls = 0;
    referenceFailure = false;
    wiseFailure = false;

    process.env.EXCHANGE_RATE_API_KEY = "test-api-key";

    globalThis.fetch = async (url, options) => {
        const requestUrl = new URL(String(url));

        if (
            requestUrl.hostname ===
            "v6.exchangerate-api.com"
        ) {
            referenceCalls++;

            if (referenceFailure) {
                return Response.json(
                    { result: "error" },
                    { status: 503 }
                );
            }

            const [, from, to] =
                requestUrl.pathname.split("/").slice(-3);

            return Response.json({
                result: "success",
                base_code: from,
                target_code: to,
                conversion_rate:
                    to === "NGN" ? 1000 : 0.75,
                time_last_update_unix:
                    Math.floor(Date.now() / 1000),
            });
        }

        if (requestUrl.hostname === "api.wise.com") {
            wiseCalls++;

            if (wiseFailure) {
                return new Response(
                    "Simulated Wise failure",
                    { status: 503 }
                );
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
                        formattedEstimatedDelivery:
                            "Within minutes",
                        fee: { total: 5 },
                    },
                ],
            });
        }

        unexpectedCalls++;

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

    assert.equal(unexpectedCalls, 0);
});

const validRequest = {
    fromCurrency: "CAD",
    toCurrency: "NGN",
    amount: 1000,
};

async function requestQuotes(body, raw = false) {
    const request = new NextRequest(
        "http://localhost:3000/api/provider-quotes",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: raw ? body : JSON.stringify(body),
        }
    );

    const response = await handleProviderQuotes(
        request,
        async () => null
    );

    return {
        status: response.status,
        data: await response.json(),
    };
}

function assertNoExternalRequests() {
    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 0);
    assert.equal(unexpectedCalls, 0);
}

test("returns CAD-NGN quotes and corridor exclusions", async () => {
    const { status, data } =
        await requestQuotes(validRequest);

    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.quotes.length, 7);
    assert.deepEqual(data.unavailableProviders, []);

    assert.deepEqual(
        data.excludedProviders
            .map((item) => item.provider)
            .sort(),
        ["CurrencyFair", "MoneyGram"]
    );

    for (const item of data.excludedProviders) {
        assert.equal(item.status, "unverified");
        assert.equal(item.allowEstimate, false);
        assert.equal(item.eligible, false);
        assert.equal(item.fromCurrency, "CAD");
        assert.equal(item.toCurrency, "NGN");
        assert.ok(item.reason.trim());
    }

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("returns CAD-USD quotes, corridor exclusions and unresolved pricing", async () => {
    const { status, data } = await requestQuotes({
        ...validRequest,
        toCurrency: "USD",
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.quotes.length, 6);

    assert.deepEqual(
        data.quotes.map((quote) => quote.provider).sort(),
        [
            "Wise",
            "Xe Money Transfer",
            "Remitly",
            "WorldRemit",
            "MoneyGram",
            "Western Union",
        ].sort()
    );

    const liveQuotes = data.quotes.filter(
        (quote) => quote.quoteType === "live"
    );

    const estimatedQuotes = data.quotes.filter(
        (quote) => quote.quoteType === "estimated"
    );

    assert.equal(liveQuotes.length, 1);
    assert.equal(liveQuotes[0].provider, "Wise");
    assert.equal(liveQuotes[0].isLive, true);

    assert.equal(estimatedQuotes.length, 5);

    assert.ok(
        estimatedQuotes.every(
            (quote) => quote.isLive === false
        )
    );

    assert.deepEqual(
        data.excludedProviders
            .map((item) => item.provider)
            .sort(),
        ["CurrencyFair", "LemFi"]
    );

    assert.deepEqual(
        data.unavailableProviders,
        ["CadRemit"]
    );

    assert.ok(
        !data.quotes.some(
            (quote) => quote.provider === "CadRemit"
        )
    );

    assert.ok(
        !data.excludedProviders.some(
            (item) => item.provider === "CadRemit"
        )
    );

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("normalizes lowercase and padded currencies", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: " cad ",
        toCurrency: " ngn ",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.quotes.length, 7);

    for (const item of data.excludedProviders) {
        assert.equal(item.fromCurrency, "CAD");
        assert.equal(item.toCurrency, "NGN");
    }

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

for (const [name, overrides] of [
    ["unsupported source", { fromCurrency: "JPY" }],
    ["unsupported target", { toCurrency: "AUD" }],
]) {
    test(`rejects ${name} currency`, async () => {
        const { status, data } = await requestQuotes({
            ...validRequest,
            ...overrides,
        });

        assert.equal(status, 400);
        assert.equal(data.success, false);

        assert.equal(
            data.error,
            "Unsupported currency selection."
        );

        assert.deepEqual(
            [...data.supportedCurrencies].sort(),
            ["CAD", "USD", "EUR", "GBP", "NGN"].sort()
        );

        assertNoExternalRequests();
    });
}

for (const [name, body] of [
    ["null body", null],
    ["array body", []],
    ["string body", "invalid"],
    ["numeric body", 1000],
]) {
    test(`rejects ${name}`, async () => {
        const { status, data } =
            await requestQuotes(body);

        assert.equal(status, 400);
        assert.equal(data.success, false);
        assert.equal(data.error, "Invalid JSON request body.");
        assertNoExternalRequests();
    });
}

test("rejects malformed JSON", async () => {
    const { status, data } =
        await requestQuotes('{"invalid":', true);

    assert.equal(status, 400);
    assert.equal(data.success, false);
    assertNoExternalRequests();
});

for (const [name, overrides] of [
    ["missing source", { fromCurrency: undefined }],
    ["missing target", { toCurrency: undefined }],
    ["missing amount", { amount: undefined }],
    ["invalid source format", { fromCurrency: "CAD123" }],
    ["invalid target format", { toCurrency: "12" }],
    ["non-string source", { fromCurrency: 123 }],
    ["non-string target", { toCurrency: null }],
    ["zero amount", { amount: 0 }],
    ["negative amount", { amount: -100 }],
    ["string amount", { amount: "1000" }],
    ["null amount", { amount: null }],
    ["boolean amount", { amount: true }],
]) {
    test(`rejects ${name}`, async () => {
        const { status, data } = await requestQuotes({
            ...validRequest,
            ...overrides,
        });

        assert.equal(status, 400);
        assert.equal(data.success, false);
        assertNoExternalRequests();
    });
}

test("rejects a nonfinite JSON transfer amount", async () => {
    const { status, data } = await requestQuotes(
        '{"fromCurrency":"CAD","toCurrency":"NGN","amount":1e309}',
        true
    );

    assert.equal(status, 400);
    assert.equal(data.success, false);
    assertNoExternalRequests();
});

test("preserves Wise when reference service fails", async () => {
    referenceFailure = true;

    const { status, data } =
        await requestQuotes(validRequest);

    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.quotes.length, 1);
    assert.equal(data.quotes[0].provider, "Wise");
    assert.equal(data.unavailableProviders.length, 6);
    assert.equal(data.excludedProviders.length, 2);
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("preserves estimates when Wise fails", async () => {
    wiseFailure = true;

    const { status, data } =
        await requestQuotes(validRequest);

    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.quotes.length, 6);
    assert.deepEqual(data.unavailableProviders, ["Wise"]);
    assert.equal(data.excludedProviders.length, 2);
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("separates failed and excluded providers", async () => {
    referenceFailure = true;
    wiseFailure = true;

    const { status, data } =
        await requestQuotes(validRequest);

    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.deepEqual(data.quotes, []);
    assert.equal(data.unavailableProviders.length, 7);
    assert.equal(data.excludedProviders.length, 2);

    for (const item of data.excludedProviders) {
        assert.ok(
            !data.unavailableProviders.includes(item.provider)
        );
    }

    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("avoids reference requests when no estimates qualify", async () => {
    const { status, data } = await requestQuotes({
        ...validRequest,
        fromCurrency: "GBP",
    });

    assert.equal(status, 200);
    assert.equal(data.quotes.length, 1);
    assert.equal(data.quotes[0].provider, "Wise");
    assert.equal(data.excludedProviders.length, 8);
    assert.deepEqual(data.unavailableProviders, []);
    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("preserves same-currency comparison behaviour", async () => {
    const { status, data } = await requestQuotes({
        ...validRequest,
        toCurrency: "CAD",
    });

    assert.equal(status, 200);
    assert.equal(data.quotes.length, 2);
    assert.equal(data.excludedProviders.length, 7);
    assert.deepEqual(data.unavailableProviders, []);

    for (const quote of data.quotes) {
        assert.equal(quote.rate, 1);
    }

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("exposes quote eligibility metadata through the API", async () => {
    const { status, data } =
        await requestQuotes(validRequest);

    assert.equal(status, 200);
    assert.equal(data.quotes.length, 7);

    for (const quote of data.quotes) {
        const verifiedAt = Date.parse(
            "2026-12-31T00:00:00Z"
        );

        const expiry =
            verifiedAt + 90 * 24 * 60 * 60 * 1000;

        const evaluationTime = Date.parse(
            quote.eligibilityCheckedAt
        );

        const isExpectedLive =
            quote.provider === "Wise";

        const expectedStatus = isExpectedLive
            ? "live_quote_available"
            : quote.provider === "CadRemit" &&
              evaluationTime >= verifiedAt &&
              evaluationTime <= expiry
                ? "eligible"
                : "provisional";

        assert.equal(
            quote.eligibilityStatus,
            expectedStatus
        );

        assert.equal(
            quote.isLive,
            isExpectedLive
        );

        assert.equal(
            quote.quoteType,
            isExpectedLive ? "live" : "estimated"
        );

        assert.ok(quote.eligibilityReason.trim());

        assert.ok(
            Number.isFinite(
                Date.parse(quote.eligibilityCheckedAt)
            )
        );
    }
});

// ==========================================
// AUTHENTICATED RECOMMENDATION INTEGRATION
// ==========================================

const { createReferenceRateToken } =
    await import(
        "../app/lib/providers/reference-rate-token.ts"
    );

const { verifyRecommendationToken } =
    await import(
        "../app/lib/providers/recommendation-token.ts"
    );

const AUTH_TEST_SECRET = "ab".repeat(32);
const AUTH_TEST_USER = "test-authenticated-user";
const AUTH_MINUTE = 60000;

function configureAuthSecret(
    t,
    secret = AUTH_TEST_SECRET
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

function createApiSnapshot(
    overrides = {},
    issuedAt = Date.now()
) {
    return createReferenceRateToken(
        {
            fromCurrency: "CAD",
            toCurrency: "NGN",
            rate: 980,
            date: new Date(issuedAt)
                .toISOString()
                .slice(0, 10),
            source:
                "Frankfurter and Central Bank of Nigeria",
            historicalFallback: false,
            ...overrides,
        },
        issuedAt
    );
}

async function requestAuthorizedQuotes(
    body,
    resolver = async () => AUTH_TEST_USER
) {
    const request = new NextRequest(
        "http://localhost:3000/api/provider-quotes",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
        }
    );

    const response =
        await handleProviderQuotes(
            request,
            resolver
        );

    return {
        status: response.status,
        headers: response.headers,
        data: await response.json(),
    };
}

function signedRequest(overrides = {}) {
    return {
        ...validRequest,
        referenceRateToken: createApiSnapshot(),
        ...overrides,
    };
}

function assertApiUnauthorized(
    result,
    expectedStatus
) {
    assert.equal(result.status, 200);
    assert.equal(result.data.success, true);

    assert.equal(
        result.data.recommendationToken,
        null
    );

    assert.equal(
        result.data.recommendationStatus,
        expectedStatus
    );

    assert.ok(
        Array.isArray(result.data.quotes)
    );
}

function assertApiAuthorized(result) {
    assert.equal(result.status, 200);
    assert.equal(result.data.success, true);

    assert.equal(
        result.data.recommendationStatus,
        "authorized"
    );

    assert.equal(
        typeof result.data.recommendationToken,
        "string"
    );

    const payload =
        verifyRecommendationToken(
            result.data.recommendationToken,
            AUTH_TEST_USER
        );

    assert.ok(payload);

    return payload;
}

test("30 - Authenticated request receives a valid recommendation token", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes(
            signedRequest()
        );

    const payload =
        assertApiAuthorized(result);

    assert.equal(
        payload.userId,
        AUTH_TEST_USER
    );

    assert.equal(
        payload.quote.provider,
        "Wise"
    );

    assert.equal(
        payload.quote.quoteType,
        "live"
    );

    assert.equal(result.data.quotes.length, 7);
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("31 - Recommendation preserves the signed display reference rate", async (t) => {
    configureAuthSecret(t);

    const payload = assertApiAuthorized(
        await requestAuthorizedQuotes(
            signedRequest()
        )
    );

    assert.equal(payload.referenceRate, 980);
    assert.equal(payload.amount, 1000);
    assert.equal(payload.fromCurrency, "CAD");
    assert.equal(payload.toCurrency, "NGN");

    // The estimated pricing service uses 1000.
    // The signed display reference rate is 980.
    assert.notEqual(
        payload.referenceRate,
        1000
    );
});

test("32 - Client-supplied financial values cannot override the recommendation", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes(
            signedRequest({
                referenceRate: 999999,
                bestProvider: "Remitly",
                bestRecipientAmount: 999999999,
                recipientReceives: 999999999,
                quotes: [
                    {
                        provider: "Fake Provider",
                        recipientReceives: 999999999,
                    },
                ],
            })
        );

    const payload =
        assertApiAuthorized(result);

    assert.equal(payload.referenceRate, 980);
    assert.equal(payload.quote.provider, "Wise");

    assert.equal(
        payload.quote.recipientReceives,
        (1000 - 5) * 1010
    );
});

test("33 - Client-supplied user identity cannot override the authenticated session", async (t) => {
    configureAuthSecret(t);

    const payload = assertApiAuthorized(
        await requestAuthorizedQuotes(
            signedRequest({
                userId: "forged-user",
            })
        )
    );

    assert.equal(
        payload.userId,
        AUTH_TEST_USER
    );
});

test("34 - Guest requests cannot obtain authorization with a forged user ID", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes(
            signedRequest({
                userId: AUTH_TEST_USER,
            }),
            async () => null
        );

    assertApiUnauthorized(
        result,
        "authentication_required"
    );

    assert.equal(result.data.quotes.length, 7);
});

test("35 - Missing snapshot preserves ordinary comparisons", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes(
            validRequest
        );

    assertApiUnauthorized(
        result,
        "reference_rate_required"
    );

    assert.equal(result.data.quotes.length, 7);
});

test("36 - Malformed snapshot cannot authorize a recommendation", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes({
            ...validRequest,
            referenceRateToken: "invalid-token",
        });

    assertApiUnauthorized(
        result,
        "invalid_reference_rate"
    );
});

test("37 - Manipulated snapshot cannot authorize a recommendation", async (t) => {
    configureAuthSecret(t);

    const [encoded, signature] =
        createApiSnapshot().split(".");

    const payload = JSON.parse(
        Buffer.from(
            encoded,
            "base64url"
        ).toString("utf8")
    );

    payload.rate = 999999;

    const modified = Buffer.from(
        JSON.stringify(payload)
    ).toString("base64url");

    const result =
        await requestAuthorizedQuotes({
            ...validRequest,
            referenceRateToken:
                `${modified}.${signature}`,
        });

    assertApiUnauthorized(
        result,
        "invalid_reference_rate"
    );
});

test("38 - Expired snapshot cannot authorize a recommendation", async (t) => {
    configureAuthSecret(t);

    const token = createApiSnapshot(
        {},
        Date.now() - 6 * AUTH_MINUTE
    );

    const result =
        await requestAuthorizedQuotes({
            ...validRequest,
            referenceRateToken: token,
        });

    assertApiUnauthorized(
        result,
        "invalid_reference_rate"
    );
});

test("39 - Snapshot currency-pair mismatch prevents authorization", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes(
            signedRequest({
                toCurrency: "USD",
            })
        );

    assertApiUnauthorized(
        result,
        "invalid_reference_rate"
    );
});

test("40 - Normalized currency pairs support valid authorization", async (t) => {
    configureAuthSecret(t);

    const payload = assertApiAuthorized(
        await requestAuthorizedQuotes(
            signedRequest({
                fromCurrency: " cad ",
                toCurrency: " ngn ",
            })
        )
    );

    assert.equal(payload.fromCurrency, "CAD");
    assert.equal(payload.toCurrency, "NGN");
});

test("41 - Authentication failure preserves quotes without authorization", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes(
            signedRequest(),
            async () => {
                throw new Error(
                    "Simulated authentication failure"
                );
            }
        );

    assertApiUnauthorized(
        result,
        "authorization_unavailable"
    );

    assert.equal(result.data.quotes.length, 7);
});

test("42 - Estimated-only results cannot receive recommendation tokens", async (t) => {
    configureAuthSecret(t);

    wiseFailure = true;

    const result =
        await requestAuthorizedQuotes(
            signedRequest()
        );

    assertApiUnauthorized(
        result,
        "no_eligible_live_quote"
    );

    assert.ok(result.data.quotes.length > 0);

    assert.ok(
        result.data.quotes.every(
            (quote) =>
                quote.quoteType === "estimated"
        )
    );
});

test("43 - Fresh live quotes remain authorizable when estimated pricing fails", async (t) => {
    configureAuthSecret(t);

    referenceFailure = true;

    const result =
        await requestAuthorizedQuotes(
            signedRequest()
        );

    const payload =
        assertApiAuthorized(result);

    assert.equal(payload.quote.provider, "Wise");
    assert.equal(result.data.quotes.length, 1);
    assert.equal(payload.referenceRate, 980);
});

test("44 - Complete provider failure cannot authorize a recommendation", async (t) => {
    configureAuthSecret(t);

    wiseFailure = true;
    referenceFailure = true;

    const result =
        await requestAuthorizedQuotes(
            signedRequest()
        );

    assertApiUnauthorized(
        result,
        "no_eligible_live_quote"
    );

    assert.deepEqual(result.data.quotes, []);
});

test("45 - Missing signing configuration preserves comparison results", async (t) => {
    configureAuthSecret(t);

    const body = signedRequest();

    delete process.env.COMPARISON_SIGNING_SECRET;

    const result =
        await requestAuthorizedQuotes(body);

    assertApiUnauthorized(
        result,
        "authorization_unavailable"
    );

    assert.equal(result.data.quotes.length, 7);
});

test("46 - Invalid signing configuration preserves comparison results", async (t) => {
    configureAuthSecret(t);

    const body = signedRequest();

    process.env.COMPARISON_SIGNING_SECRET =
        "invalid-test-secret";

    const result =
        await requestAuthorizedQuotes(body);

    assertApiUnauthorized(
        result,
        "authorization_unavailable"
    );
});

test("47 - Authenticated recommendation responses use no-store cache protection", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes(
            signedRequest()
        );

    assertApiAuthorized(result);

    assert.equal(
        result.headers.get("cache-control"),
        "no-store"
    );
});

test("48 - API-issued recommendation tokens are bound to the authenticated user", async (t) => {
    configureAuthSecret(t);

    const result =
        await requestAuthorizedQuotes(
            signedRequest()
        );

    assertApiAuthorized(result);

    assert.equal(
        verifyRecommendationToken(
            result.data.recommendationToken,
            "different-user"
        ),
        null
    );
});

test("49 - Invalid requests are rejected before authentication and external API calls", async () => {
    let authenticationCalls = 0;

    const result =
        await requestAuthorizedQuotes(
            {
                ...validRequest,
                amount: -1000,
            },
            async () => {
                authenticationCalls++;
                return AUTH_TEST_USER;
            }
        );

    assert.equal(result.status, 400);
    assert.equal(result.data.success, false);
    assert.equal(authenticationCalls, 0);

    assertNoExternalRequests();
});

for (const target of ["CAD", "EUR", "NGN"]) {
    test("API excludes restricted CadRemit USD-" + target, async () => {
        const { status, data } = await requestQuotes({
            fromCurrency: "USD",
            toCurrency: target,
            amount: 1000,
        });

        assert.equal(status, 200);
        assert.equal(data.success, true);
        assert.ok(!data.quotes.some(q => q.provider === "CadRemit"));

        const exclusions = data.excludedProviders.filter(
            e => e.provider === "CadRemit"
        );

        assert.equal(exclusions.length, 1);

        const e = exclusions[0];

        assert.equal(e.status, "unsupported");
        assert.equal(e.eligible, false);
        assert.equal(e.allowEstimate, false);
        assert.equal(e.fromCurrency, "USD");
        assert.equal(e.toCurrency, target);
        assert.ok(e.reason.trim());
        assert.ok(!data.unavailableProviders.includes("CadRemit"));

        const wise = data.quotes.find(q => q.provider === "Wise");

        assert.ok(wise);
        assert.equal(wise.isLive, true);
        assert.equal(wise.quoteType, "live");
        assert.equal(wiseCalls, 1);

        for (const q of data.quotes) {
            if (q.provider !== "Wise") {
                assert.equal(q.isLive, false);
                assert.equal(q.quoteType, "estimated");
            }
        }
    });
}

test("API preserves LemFi USD-NGN estimate", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: "USD",
        toCurrency: "NGN",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const lemfi = data.quotes.find(q => q.provider === "LemFi");

    assert.ok(lemfi);
    assert.equal(lemfi.isLive, false);
    assert.equal(lemfi.quoteType, "estimated");
    assert.equal(lemfi.eligibilityStatus, "provisional");
    assert.ok(!data.quotes.some(q => q.provider === "CadRemit"));
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("API normalizes restricted CadRemit USD-NGN corridor", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: " usd ",
        toCurrency: " ngn ",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const e = data.excludedProviders.find(
        e => e.provider === "CadRemit"
    );

    assert.ok(e);
    assert.equal(e.status, "unsupported");
    assert.equal(e.fromCurrency, "USD");
    assert.equal(e.toCurrency, "NGN");
    assert.equal(e.allowEstimate, false);
    assert.equal(e.eligible, false);
    assert.ok(!data.quotes.some(q => q.provider === "CadRemit"));
});

test("API withholds unresolved CadRemit USD-USD pricing", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: "USD",
        toCurrency: "USD",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    assert.ok(
        !data.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );

    assert.equal(
        data.unavailableProviders.filter(
            provider => provider === "CadRemit"
        ).length,
        1
    );

    assert.ok(
        !data.excludedProviders.some(
            decision => decision.provider === "CadRemit"
        )
    );

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("API preserves independent Wise USD-USD live quote", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: "USD",
        toCurrency: "USD",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const wise = data.quotes.find(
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

    for (const quote of data.quotes) {
        if (quote.provider !== "Wise") {
            assert.equal(quote.isLive, false);
            assert.equal(quote.quoteType, "estimated");
        }
    }

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("API preserves unresolved USD-USD pricing after normalization", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: " usd ",
        toCurrency: " usd ",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    assert.ok(
        !data.quotes.some(
            quote => quote.provider === "CadRemit"
        )
    );

    assert.ok(
        data.unavailableProviders.includes("CadRemit")
    );

    assert.ok(
        !data.excludedProviders.some(
            decision => decision.provider === "CadRemit"
        )
    );

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("API does not restore CadRemit USD-USD fallback when Wise fails", async () => {
    wiseFailure = true;

    const { status, data } = await requestQuotes({
        fromCurrency: "USD",
        toCurrency: "USD",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    assert.ok(
        !data.quotes.some(
            quote =>
                quote.provider === "CadRemit" ||
                quote.provider === "Wise"
        )
    );

    assert.ok(
        data.unavailableProviders.includes("CadRemit")
    );

    assert.ok(
        data.unavailableProviders.includes("Wise")
    );

    assert.ok(
        !data.excludedProviders.some(
            decision => decision.provider === "CadRemit"
        )
    );

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});


test("API returns dedicated CadRemit EUR-EUR estimate", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: "EUR",
        toCurrency: "EUR",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const quote = data.quotes.find(
        q => q.provider === "CadRemit"
    );

    assert.ok(quote);
    assert.equal(quote.rate, 1);
    assert.equal(quote.fee, 9);
    assert.equal(quote.recipientReceives, 991);
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(quote.source, "PagoSync estimate");
    assert.ok(!data.unavailableProviders.includes("CadRemit"));
    assert.ok(!data.excludedProviders.some(
        e => e.provider === "CadRemit"
    ));
    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("API applies CadRemit EUR-EUR minimum fee", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: "EUR",
        toCurrency: "EUR",
        amount: 100,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const quote = data.quotes.find(
        q => q.provider === "CadRemit"
    );

    assert.ok(quote);
    assert.equal(quote.fee, 3);
    assert.equal(quote.recipientReceives, 97);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(quote.isLive, false);
    assert.equal(referenceCalls, 0);
});

test("API applies CadRemit EUR-EUR percentage fee", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: "EUR",
        toCurrency: "EUR",
        amount: 5000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const quote = data.quotes.find(
        q => q.provider === "CadRemit"
    );

    assert.ok(quote);
    assert.equal(quote.fee, 45);
    assert.equal(quote.recipientReceives, 4955);
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(referenceCalls, 0);
});

test("API normalizes CadRemit EUR-EUR currency codes", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: " eur ",
        toCurrency: " eur ",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const quote = data.quotes.find(
        q => q.provider === "CadRemit"
    );

    assert.ok(quote);
    assert.equal(quote.rate, 1);
    assert.equal(quote.fee, 9);
    assert.equal(quote.recipientReceives, 991);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(referenceCalls, 0);
});

for (const target of ["USD", "NGN"]) {
    test("API withholds unresolved CadRemit EUR-" + target, async () => {
        const { status, data } = await requestQuotes({
            fromCurrency: "EUR",
            toCurrency: target,
            amount: 1000,
        });

        assert.equal(status, 200);
        assert.equal(data.success, true);

        assert.ok(!data.quotes.some(
            q => q.provider === "CadRemit"
        ));

        assert.equal(
            data.unavailableProviders.filter(
                p => p === "CadRemit"
            ).length,
            1
        );

        assert.ok(!data.excludedProviders.some(
            e => e.provider === "CadRemit"
        ));

        const wise = data.quotes.find(
            q => q.provider === "Wise"
        );

        assert.ok(wise);
        assert.equal(wise.isLive, true);
        assert.equal(wise.quoteType, "live");
        assert.equal(wiseCalls, 1);
    });
}

for (const target of ["CAD", "GBP"]) {
    test("API excludes unverified CadRemit EUR-" + target, async () => {
        const { status, data } = await requestQuotes({
            fromCurrency: "EUR",
            toCurrency: target,
            amount: 1000,
        });

        assert.equal(status, 200);
        assert.equal(data.success, true);

        assert.ok(!data.quotes.some(
            q => q.provider === "CadRemit"
        ));

        const exclusions = data.excludedProviders.filter(
            e => e.provider === "CadRemit"
        );

        assert.equal(exclusions.length, 1);

        const decision = exclusions[0];

        assert.equal(decision.status, "unverified");
        assert.equal(decision.eligible, false);
        assert.equal(decision.allowEstimate, false);
        assert.equal(decision.fromCurrency, "EUR");
        assert.equal(decision.toCurrency, target);
        assert.ok(decision.reason.trim());
        assert.ok(!data.unavailableProviders.includes("CadRemit"));
        assert.equal(wiseCalls, 1);
    });
}

test("API preserves independent Wise EUR-EUR live quote", async () => {
    const { status, data } = await requestQuotes({
        fromCurrency: "EUR",
        toCurrency: "EUR",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const wise = data.quotes.find(
        q => q.provider === "Wise"
    );

    assert.ok(wise);
    assert.equal(wise.rate, 1);
    assert.equal(wise.fee, 5);
    assert.equal(wise.recipientReceives, 995);
    assert.equal(wise.isLive, true);
    assert.equal(wise.quoteType, "live");
    assert.equal(wise.eligibilityStatus, "live_quote_available");

    for (const quote of data.quotes) {
        if (quote.provider !== "Wise") {
            assert.equal(quote.isLive, false);
            assert.equal(quote.quoteType, "estimated");
        }
    }

    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("API preserves CadRemit EUR-EUR estimate when Wise fails", async () => {
    wiseFailure = true;

    const { status, data } = await requestQuotes({
        fromCurrency: "EUR",
        toCurrency: "EUR",
        amount: 1000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    const quote = data.quotes.find(
        q => q.provider === "CadRemit"
    );

    assert.ok(quote);
    assert.equal(quote.recipientReceives, 991);
    assert.equal(quote.isLive, false);
    assert.equal(quote.quoteType, "estimated");
    assert.ok(data.unavailableProviders.includes("Wise"));
    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("API authorizes only the live EUR-EUR recommendation", async (t) => {
    configureAuthSecret(t);

    const result = await requestAuthorizedQuotes({
        fromCurrency: "EUR",
        toCurrency: "EUR",
        amount: 1000,
        referenceRateToken: createApiSnapshot({
            fromCurrency: "EUR",
            toCurrency: "EUR",
            rate: 1,
            source: "Same currency",
        }),
    });

    const payload = assertApiAuthorized(result);

    assert.equal(payload.fromCurrency, "EUR");
    assert.equal(payload.toCurrency, "EUR");
    assert.equal(payload.referenceRate, 1);
    assert.equal(payload.quote.provider, "Wise");
    assert.equal(payload.quote.quoteType, "live");
    assert.equal(referenceCalls, 0);
});

test("API refuses recommendation tokens for EUR-EUR estimated-only results", async (t) => {
    configureAuthSecret(t);
    wiseFailure = true;

    const result = await requestAuthorizedQuotes({
        fromCurrency: "EUR",
        toCurrency: "EUR",
        amount: 1000,
        referenceRateToken: createApiSnapshot({
            fromCurrency: "EUR",
            toCurrency: "EUR",
            rate: 1,
            source: "Same currency",
        }),
    });

    assertApiUnauthorized(
        result,
        "no_eligible_live_quote"
    );

    const quote = result.data.quotes.find(
        q => q.provider === "CadRemit"
    );

    assert.ok(quote);
    assert.equal(quote.quoteType, "estimated");
    assert.equal(quote.isLive, false);
    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});


// ==========================================
// CADREMIT NGN API REGRESSION TESTS
// ==========================================

function assertNgnApiSuccess(result) {
    assert.equal(result.status, 200);
    assert.equal(result.data.success, true);
}

function assertNgnApiCadRemitUnavailable(result) {
    assertNgnApiSuccess(result);

    const { data } = result;

    assert.ok(!data.quotes.some(
        q => q.provider === "CadRemit"
    ));

    assert.equal(
        data.unavailableProviders.filter(
            p => p === "CadRemit"
        ).length,
        1
    );

    assert.ok(!data.excludedProviders.some(
        e => e.provider === "CadRemit"
    ));
}

function assertNgnApiCadRemitExcluded(result, target) {
    assertNgnApiSuccess(result);

    const { data } = result;

    assert.ok(!data.quotes.some(
        q => q.provider === "CadRemit"
    ));

    const exclusions = data.excludedProviders.filter(
        e => e.provider === "CadRemit"
    );

    assert.equal(exclusions.length, 1);

    const decision = exclusions[0];

    assert.equal(decision.status, "unverified");
    assert.equal(decision.eligible, false);
    assert.equal(decision.allowEstimate, false);
    assert.equal(decision.fromCurrency, "NGN");
    assert.equal(decision.toCurrency, target);
    assert.ok(decision.reason.trim());

    assert.ok(
        !data.unavailableProviders.includes("CadRemit")
    );
}

function assertNgnApiWiseLive(result) {
    assertNgnApiSuccess(result);

    const wise = result.data.quotes.find(
        q => q.provider === "Wise"
    );

    assert.ok(wise);
    assert.equal(wise.isLive, true);
    assert.equal(wise.quoteType, "live");
    assert.equal(
        wise.eligibilityStatus,
        "live_quote_available"
    );

    for (const quote of result.data.quotes) {
        if (quote.provider !== "Wise") {
            assert.equal(quote.isLive, false);
            assert.equal(quote.quoteType, "estimated");
        }
    }

    return wise;
}

test("API withholds conflicting CadRemit NGN-NGN pricing", async () => {
    const result = await requestQuotes({
        fromCurrency: "NGN",
        toCurrency: "NGN",
        amount: 1000,
    });

    assertNgnApiCadRemitUnavailable(result);
    assertNgnApiWiseLive(result);
    assert.equal(referenceCalls, 0);
    assert.equal(wiseCalls, 1);
});

test("API withholds unknown CadRemit NGN-USD pricing", async () => {
    const result = await requestQuotes({
        fromCurrency: "NGN",
        toCurrency: "USD",
        amount: 100000,
    });

    assertNgnApiCadRemitUnavailable(result);
    assertNgnApiWiseLive(result);
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

for (const target of ["CAD", "EUR", "GBP"]) {
    test("API excludes unverified CadRemit NGN-" + target, async () => {
        const result = await requestQuotes({
            fromCurrency: "NGN",
            toCurrency: target,
            amount: 100000,
        });

        assertNgnApiCadRemitExcluded(result, target);
        assertNgnApiWiseLive(result);
        assert.equal(wiseCalls, 1);
    });
}

test("API prevents disputed CadRemit NGN-NGN fees across transfer amounts", async () => {
    for (const amount of [
        201,
        1000,
        399999,
        400000,
        400001,
        1000000,
        3999999,
        4000000,
        4000001,
        10000000,
    ]) {
        const result = await requestQuotes({
            fromCurrency: "NGN",
            toCurrency: "NGN",
            amount,
        });

        assertNgnApiCadRemitUnavailable(result);
        assertNgnApiWiseLive(result);
    }

    assert.equal(referenceCalls, 0);
});

test("API prevents CadRemit NGN-USD legacy pricing across transfer amounts", async () => {
    for (const amount of [
        1000,
        10000,
        100000,
        1000000,
        10000000,
    ]) {
        const result = await requestQuotes({
            fromCurrency: "NGN",
            toCurrency: "USD",
            amount,
        });

        assertNgnApiCadRemitUnavailable(result);
        assertNgnApiWiseLive(result);
    }

    assert.equal(referenceCalls, 5);
    assert.equal(wiseCalls, 5);
});

test("API preserves all CadRemit NGN safeguards after normalization", async () => {
    for (const target of ["NGN", "USD", "CAD", "EUR", "GBP"]) {
        const result = await requestQuotes({
            fromCurrency: " ngn ",
            toCurrency: " " + target.toLowerCase() + " ",
            amount: 100000,
        });

        if (target === "NGN" || target === "USD") {
            assertNgnApiCadRemitUnavailable(result);
        } else {
            assertNgnApiCadRemitExcluded(result, target);
        }

        assertNgnApiWiseLive(result);
    }
});

test("API preserves Wise NGN-USD live quote when reference retrieval fails", async () => {
    referenceFailure = true;

    const result = await requestQuotes({
        fromCurrency: "NGN",
        toCurrency: "USD",
        amount: 100000,
    });

    assertNgnApiCadRemitUnavailable(result);
    assertNgnApiWiseLive(result);
    assert.equal(referenceCalls, 1);
    assert.equal(wiseCalls, 1);
});

test("API does not restore unresolved or unverified CadRemit NGN quotes during service failures", async () => {
    referenceFailure = true;
    wiseFailure = true;

    for (const target of ["NGN", "USD", "CAD", "EUR", "GBP"]) {
        const result = await requestQuotes({
            fromCurrency: "NGN",
            toCurrency: target,
            amount: 100000,
        });

        if (target === "NGN" || target === "USD") {
            assertNgnApiCadRemitUnavailable(result);
        } else {
            assertNgnApiCadRemitExcluded(result, target);
        }

        assert.ok(!result.data.quotes.some(
            q => q.provider === "Wise"
        ));

        assert.ok(
            result.data.unavailableProviders.includes("Wise")
        );
    }
});

test("API authorizes only independent live NGN recommendations", async (t) => {
    configureAuthSecret(t);

    for (const target of ["NGN", "USD"]) {
        const rate = target === "NGN" ? 1 : 0.00065;

        const result = await requestAuthorizedQuotes({
            fromCurrency: "NGN",
            toCurrency: target,
            amount: 100000,
            referenceRateToken: createApiSnapshot({
                fromCurrency: "NGN",
                toCurrency: target,
                rate,
                source: target === "NGN"
                    ? "Same currency"
                    : "Test reference rate",
            }),
        });

        assertNgnApiCadRemitUnavailable(result);
        assertNgnApiWiseLive(result);

        const payload = assertApiAuthorized(result);

        assert.equal(payload.fromCurrency, "NGN");
        assert.equal(payload.toCurrency, target);
        assert.equal(payload.amount, 100000);
        assert.equal(payload.referenceRate, rate);
        assert.equal(payload.quote.provider, "Wise");
        assert.equal(payload.quote.quoteType, "live");
        assert.equal(payload.quote.isLive, true);
        assert.equal(
            result.headers.get("cache-control"),
            "no-store"
        );
    }
});

test("API refuses NGN recommendation tokens when no eligible live quote remains", async (t) => {
    configureAuthSecret(t);
    wiseFailure = true;

    for (const target of ["NGN", "USD"]) {
        const result = await requestAuthorizedQuotes({
            fromCurrency: "NGN",
            toCurrency: target,
            amount: 100000,
            referenceRateToken: createApiSnapshot({
                fromCurrency: "NGN",
                toCurrency: target,
                rate: target === "NGN" ? 1 : 0.00065,
                source: target === "NGN"
                    ? "Same currency"
                    : "Test reference rate",
            }),
        });

        assertNgnApiCadRemitUnavailable(result);

        assertApiUnauthorized(
            result,
            "no_eligible_live_quote"
        );

        assert.ok(result.data.quotes.every(
            q => q.isLive === false &&
                 q.quoteType === "estimated"
        ));
    }
});


for (const target of ["CAD", "USD", "GBP", "EUR"]) {
    test(
        "API excludes Wise after explicit route rejection for NGN-" + target,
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

            const { status, data } = await requestQuotes({
                fromCurrency: "NGN",
                toCurrency: target,
                amount: 1000000,
            });

            assert.equal(status, 200);
            assert.equal(data.success, true);

            const exclusions = data.excludedProviders.filter(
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
                !data.unavailableProviders.includes("Wise")
            );

            assert.ok(
                !data.quotes.some(
                    (quote) => quote.provider === "Wise"
                )
            );

            assert.equal(data.recommendationToken, null);
            assert.equal(wiseCalls, 1);
        }
    );
}

const wiseApiGenericFailures = [
    ["unrelated HTTP 422", 422, {
        errors: [{ code: "error.amount.invalid" }],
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

for (const [label, statusCode, body] of wiseApiGenericFailures) {
    test("API keeps Wise unavailable for " + label, async () => {
        const defaultFetch = globalThis.fetch;

        globalThis.fetch = async (url, options) => {
            if (new URL(String(url)).hostname === "api.wise.com") {
                wiseCalls++;

                return Response.json(body, {
                    status: statusCode,
                });
            }

            return defaultFetch(url, options);
        };

        const { status, data } = await requestQuotes({
            fromCurrency: "NGN",
            toCurrency: "CAD",
            amount: 1000000,
        });

        assert.equal(status, 200);
        assert.equal(data.success, true);

        assert.ok(
            data.unavailableProviders.includes("Wise")
        );

        assert.ok(
            !data.excludedProviders.some(
                (item) => item.provider === "Wise"
            )
        );

        assert.ok(
            !data.quotes.some(
                (quote) => quote.provider === "Wise"
            )
        );

        assert.equal(data.recommendationToken, null);
        assert.equal(wiseCalls, 1);
    });
}

test("API keeps Wise unavailable after malformed HTTP 422 JSON", async () => {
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

    const { status, data } = await requestQuotes({
        fromCurrency: "NGN",
        toCurrency: "CAD",
        amount: 1000000,
    });

    assert.equal(status, 200);
    assert.equal(data.success, true);

    assert.ok(
        data.unavailableProviders.includes("Wise")
    );

    assert.ok(
        !data.excludedProviders.some(
            (item) => item.provider === "Wise"
        )
    );

    assert.ok(
        !data.quotes.some(
            (quote) => quote.provider === "Wise"
        )
    );

    assert.equal(data.recommendationToken, null);
    assert.equal(wiseCalls, 1);
});

test("API restores Wise when a rejected corridor becomes supported", async () => {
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

    const body = {
        fromCurrency: "NGN",
        toCurrency: "CAD",
        amount: 1000000,
    };

    const rejected = await requestQuotes(body);

    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.success, true);

    assert.ok(
        rejected.data.excludedProviders.some(
            (item) =>
                item.provider === "Wise" &&
                item.status === "unsupported"
        )
    );

    assert.equal(rejected.data.recommendationToken, null);

    globalThis.fetch = defaultFetch;

    const recovered = await requestQuotes(body);

    assert.equal(recovered.status, 200);
    assert.equal(recovered.data.success, true);

    const quote = recovered.data.quotes.find(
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
        !recovered.data.excludedProviders.some(
            (item) => item.provider === "Wise"
        )
    );

    assert.ok(
        !recovered.data.unavailableProviders.includes("Wise")
    );

    assert.equal(recovered.data.recommendationToken, null);
    assert.equal(wiseCalls, 2);
});


for (const target of ["CAD", "USD", "GBP", "EUR"]) {
    test(
        "Authenticated API refuses Wise recommendation for NGN-" + target,
        async (t) => {
            configureAuthSecret(t);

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

            const result = await requestAuthorizedQuotes({
                fromCurrency: "NGN",
                toCurrency: target,
                amount: 1000000,
                referenceRateToken: createApiSnapshot({
                    fromCurrency: "NGN",
                    toCurrency: target,
                    rate: 0.001,
                    source: "Test reference rate",
                }),
            });

            assertApiUnauthorized(
                result,
                "no_eligible_live_quote"
            );

            const exclusions =
                result.data.excludedProviders.filter(
                    item => item.provider === "Wise"
                );

            assert.equal(exclusions.length, 1);
            assert.equal(exclusions[0].status, "unsupported");
            assert.equal(exclusions[0].eligible, false);
            assert.equal(exclusions[0].allowEstimate, false);
            assert.equal(exclusions[0].fromCurrency, "NGN");
            assert.equal(exclusions[0].toCurrency, target);

            assert.ok(
                !result.data.unavailableProviders.includes("Wise")
            );

            assert.ok(
                !result.data.quotes.some(
                    quote => quote.provider === "Wise"
                )
            );

            assert.ok(
                result.data.quotes.every(
                    quote =>
                        quote.isLive === false &&
                        quote.quoteType === "estimated"
                )
            );

            assert.equal(
                result.headers.get("cache-control"),
                "no-store"
            );

            assert.equal(wiseCalls, 1);
        }
    );
}

test("Authenticated API restores Wise recommendation after corridor recovery", async (t) => {
    configureAuthSecret(t);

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

    const body = {
        fromCurrency: "NGN",
        toCurrency: "CAD",
        amount: 1000000,
        referenceRateToken: createApiSnapshot({
            fromCurrency: "NGN",
            toCurrency: "CAD",
            rate: 0.001,
            source: "Test reference rate",
        }),
    };

    const rejected = await requestAuthorizedQuotes(body);

    assertApiUnauthorized(
        rejected,
        "no_eligible_live_quote"
    );

    assert.ok(
        rejected.data.excludedProviders.some(
            item =>
                item.provider === "Wise" &&
                item.status === "unsupported"
        )
    );

    globalThis.fetch = defaultFetch;

    const recovered = await requestAuthorizedQuotes(body);

    const payload = assertApiAuthorized(recovered);

    assert.equal(payload.fromCurrency, "NGN");
    assert.equal(payload.toCurrency, "CAD");
    assert.equal(payload.amount, 1000000);
    assert.equal(payload.referenceRate, 0.001);
    assert.equal(payload.quote.provider, "Wise");
    assert.equal(payload.quote.quoteType, "live");
    assert.equal(payload.quote.isLive, true);

    assert.ok(
        !recovered.data.excludedProviders.some(
            item => item.provider === "Wise"
        )
    );

    assert.ok(
        !recovered.data.unavailableProviders.includes("Wise")
    );

    assert.equal(
        recovered.headers.get("cache-control"),
        "no-store"
    );

    assert.equal(wiseCalls, 2);
});
