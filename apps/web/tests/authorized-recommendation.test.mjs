import "./register-ts-resolver.mjs";

import {
    test,
    beforeEach,
    afterEach,
} from "node:test";

import assert from "node:assert/strict";

const { authorizeRecommendation } =
    await import(
        "../app/lib/providers/authorized-recommendation.ts"
    );

const { createReferenceRateToken } =
    await import(
        "../app/lib/providers/reference-rate-token.ts"
    );

const { verifyRecommendationToken } =
    await import(
        "../app/lib/providers/recommendation-token.ts"
    );

const ORIGINAL_SECRET =
    process.env.COMPARISON_SIGNING_SECRET;

const TEST_SECRET = "ab".repeat(32);
const SECOND_SECRET = "cd".repeat(32);

const NOW = Date.parse(
    "2026-12-28T20:00:00Z"
);

const MINUTE = 60000;
const USER_ID = "test-user-001";

beforeEach(() => {
    process.env.COMPARISON_SIGNING_SECRET =
        TEST_SECRET;
});

afterEach(() => {
    if (ORIGINAL_SECRET === undefined) {
        delete process.env.COMPARISON_SIGNING_SECRET;
    } else {
        process.env.COMPARISON_SIGNING_SECRET =
            ORIGINAL_SECRET;
    }
});

function timestamp(age = 0) {
    return new Date(
        NOW - age
    ).toISOString();
}

function liveQuote(overrides = {}) {
    return {
        provider: "Wise",
        rate: 1010,
        fee: 5,
        recipientReceives: 1004950,
        deliveryTime: "Within minutes",
        isLive: true,
        quoteType: "live",
        updatedAt: timestamp(),
        source: "Wise display quote",
        providerRateUpdatedAt: timestamp(MINUTE),
        retrievedAt: timestamp(),
        freshnessStatus: "fresh",
        eligibilityStatus: "live_quote_available",
        eligibilityReason:
            "A valid live provider quote was received.",
        eligibilityCheckedAt: timestamp(),
        ...overrides,
    };
}

function estimatedQuote(overrides = {}) {
    return liveQuote({
        provider: "Remitly",
        isLive: false,
        quoteType: "estimated",
        eligibilityStatus: "provisional",
        source: "PagoSync estimate",
        recipientReceives: 1100000,
        calculatedAt: timestamp(),
        referenceRateUpdatedAt: timestamp(MINUTE),
        referenceRateSource: "ExchangeRate-API",
        ...overrides,
    });
}

function snapshotToken(
    overrides = {},
    issuedAt = NOW
) {
    return createReferenceRateToken(
        {
            fromCurrency: "CAD",
            toCurrency: "NGN",
            rate: 1000,
            date: "2026-12-28",
            source:
                "Frankfurter and Central Bank of Nigeria",
            historicalFallback: false,
            ...overrides,
        },
        issuedAt
    );
}

function input(overrides = {}) {
    return {
        userId: USER_ID,
        amount: 1000,
        fromCurrency: "CAD",
        toCurrency: "NGN",
        referenceRateToken: snapshotToken(),
        quotes: [liveQuote()],
        ...overrides,
    };
}

function authorize(overrides = {}) {
    return authorizeRecommendation(
        input(overrides),
        NOW
    );
}

function assertUnavailable(
    result,
    expectedStatus
) {
    assert.equal(
        result.recommendationToken,
        null
    );

    assert.equal(
        result.recommendationStatus,
        expectedStatus
    );
}

function assertAuthorized(result) {
    assert.equal(
        result.recommendationStatus,
        "authorized"
    );

    assert.equal(
        typeof result.recommendationToken,
        "string"
    );

    const payload =
        verifyRecommendationToken(
            result.recommendationToken,
            USER_ID,
            NOW
        );

    assert.ok(payload);

    return payload;
}

test("01 - Authorizes a valid authenticated recommendation", () => {
    const payload =
        assertAuthorized(authorize());

    assert.equal(payload.userId, USER_ID);
    assert.equal(payload.quote.provider, "Wise");
});

test("02 - Preserves trusted comparison parameters", () => {
    const payload =
        assertAuthorized(authorize());

    assert.equal(payload.amount, 1000);
    assert.equal(payload.fromCurrency, "CAD");
    assert.equal(payload.toCurrency, "NGN");
    assert.equal(payload.referenceRate, 1000);
    assert.equal(
        payload.quote.recipientReceives,
        1004950
    );
});

test("03 - Guest users cannot receive recommendation tokens", () => {
    assertUnavailable(
        authorize({ userId: null }),
        "authentication_required"
    );
});

test("04 - Rejects empty or invalid user identities", () => {
    for (const userId of [
        "",
        "   ",
        undefined,
        123,
    ]) {
        assertUnavailable(
            authorize({ userId }),
            "authentication_required"
        );
    }
});

test("05 - Requires a reference-rate snapshot", () => {
    for (const referenceRateToken of [
        undefined,
        null,
        "",
    ]) {
        assertUnavailable(
            authorize({ referenceRateToken }),
            "reference_rate_required"
        );
    }
});

test("06 - Rejects malformed reference-rate tokens", () => {
    for (const referenceRateToken of [
        "invalid-token",
        123,
        {},
        [],
    ]) {
        assertUnavailable(
            authorize({ referenceRateToken }),
            "invalid_reference_rate"
        );
    }
});

test("07 - Rejects a manipulated signed reference rate", () => {
    const [encoded, signature] =
        snapshotToken().split(".");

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

    assertUnavailable(
        authorize({
            referenceRateToken:
                `${modified}.${signature}`,
        }),
        "invalid_reference_rate"
    );
});

test("08 - Rejects a mismatched source currency", () => {
    assertUnavailable(
        authorize({ fromCurrency: "USD" }),
        "invalid_reference_rate"
    );
});

test("09 - Rejects a mismatched destination currency", () => {
    assertUnavailable(
        authorize({ toCurrency: "USD" }),
        "invalid_reference_rate"
    );
});

test("10 - Rejects expired reference-rate snapshots", () => {
    assertUnavailable(
        authorize({
            referenceRateToken:
                snapshotToken({}, NOW - 5 * MINUTE),
        }),
        "invalid_reference_rate"
    );
});

test("11 - Rejects snapshots issued in the future", () => {
    assertUnavailable(
        authorize({
            referenceRateToken:
                snapshotToken({}, NOW + MINUTE),
        }),
        "invalid_reference_rate"
    );
});

test("12 - Rejects snapshots signed with another key", () => {
    process.env.COMPARISON_SIGNING_SECRET =
        SECOND_SECRET;

    const token = snapshotToken();

    process.env.COMPARISON_SIGNING_SECRET =
        TEST_SECRET;

    assertUnavailable(
        authorize({
            referenceRateToken: token,
        }),
        "invalid_reference_rate"
    );
});

test("13 - Does not authorize an empty quote list", () => {
    assertUnavailable(
        authorize({ quotes: [] }),
        "no_eligible_live_quote"
    );
});

test("14 - Estimated quotes cannot receive recommendation tokens", () => {
    assertUnavailable(
        authorize({
            quotes: [estimatedQuote()],
        }),
        "no_eligible_live_quote"
    );
});

test("15 - Higher estimated amounts cannot displace eligible live quotes", () => {
    const payload = assertAuthorized(
        authorize({
            quotes: [
                estimatedQuote(),
                liveQuote(),
            ],
        })
    );

    assert.equal(
        payload.quote.provider,
        "Wise"
    );
});

test("16 - Rejects stale live quotes", () => {
    assertUnavailable(
        authorize({
            quotes: [
                liveQuote({
                    providerRateUpdatedAt:
                        timestamp(6 * MINUTE),
                }),
            ],
        }),
        "no_eligible_live_quote"
    );
});

test("17 - Rejects live quotes with missing timestamps", () => {
    assertUnavailable(
        authorize({
            quotes: [
                liveQuote({
                    providerRateUpdatedAt: null,
                }),
            ],
        }),
        "no_eligible_live_quote"
    );
});

test("18 - Rejects live quotes with invalid eligibility status", () => {
    assertUnavailable(
        authorize({
            quotes: [
                liveQuote({
                    eligibilityStatus: "provisional",
                }),
            ],
        }),
        "no_eligible_live_quote"
    );
});

test("19 - Selects the highest eligible live recipient amount", () => {
    const payload = assertAuthorized(
        authorize({
            quotes: [
                liveQuote(),
                liveQuote({
                    provider: "Test Provider",
                    rate: 1020,
                    recipientReceives: 1014900,
                }),
            ],
        })
    );

    assert.equal(
        payload.quote.provider,
        "Test Provider"
    );

    assert.equal(
        payload.quote.recipientReceives,
        1014900
    );
});

test("20 - Rejects invalid comparison amounts", () => {
    for (const amount of [
        0,
        -1,
        Infinity,
        NaN,
        "1000",
        null,
    ]) {
        assertUnavailable(
            authorize({ amount }),
            "invalid_request"
        );
    }
});

test("21 - Rejects unsupported currencies", () => {
    assertUnavailable(
        authorize({ fromCurrency: "JPY" }),
        "invalid_request"
    );

    assertUnavailable(
        authorize({ toCurrency: "AUD" }),
        "invalid_request"
    );
});

test("22 - Rejects invalid quote collections", () => {
    for (const quotes of [
        null,
        undefined,
        {},
        "invalid",
    ]) {
        assertUnavailable(
            authorize({ quotes }),
            "invalid_request"
        );
    }
});

test("23 - Fails safely when the signing secret is missing", () => {
    const request = input();

    delete process.env.COMPARISON_SIGNING_SECRET;

    assertUnavailable(
        authorizeRecommendation(request, NOW),
        "authorization_unavailable"
    );
});

test("24 - Fails safely when the signing secret is invalid", () => {
    const request = input();

    process.env.COMPARISON_SIGNING_SECRET =
        "invalid-secret";

    assertUnavailable(
        authorizeRecommendation(request, NOW),
        "authorization_unavailable"
    );
});

test("25 - Recommendation tokens cannot authorize another user", () => {
    const result = authorize();

    assertAuthorized(result);

    assert.equal(
        verifyRecommendationToken(
            result.recommendationToken,
            "another-user",
            NOW
        ),
        null
    );
});
