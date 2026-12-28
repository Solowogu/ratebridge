import { test } from "node:test";
import assert from "node:assert/strict";

import {
    LIVE_QUOTE_MAX_AGE_MS,
    REFERENCE_RATE_MAX_AGE_MS,
    getTimestampAge,
    getFreshnessStatus,
} from "../app/lib/providers/freshness.ts";

const NOW = Date.parse("2026-12-26T18:00:00.000Z");

function timestampAgo(milliseconds) {
    return new Date(NOW - milliseconds).toISOString();
}

test("uses a five-minute live quote threshold", () => {
    assert.equal(LIVE_QUOTE_MAX_AGE_MS, 300000);
});

test("uses a 24-hour reference rate threshold", () => {
    assert.equal(REFERENCE_RATE_MAX_AGE_MS, 86400000);
});

test("calculates timestamp age correctly", () => {
    assert.equal(
        getTimestampAge(timestampAgo(60000), NOW),
        60000
    );
});

test("accepts a timestamp equal to the current time", () => {
    assert.equal(
        getTimestampAge(timestampAgo(0), NOW),
        0
    );
});

test("rejects missing timestamps", () => {
    for (const timestamp of [null, undefined, "", "   "]) {
        assert.equal(
            getTimestampAge(timestamp, NOW),
            null
        );
    }
});

test("rejects non-string timestamps", () => {
    for (const timestamp of [123, true, {}, []]) {
        assert.equal(
            getTimestampAge(timestamp, NOW),
            null
        );
    }
});

test("rejects unparseable timestamps", () => {
    assert.equal(
        getTimestampAge("invalid-date", NOW),
        null
    );
});

test("rejects future timestamps", () => {
    assert.equal(
        getTimestampAge(timestampAgo(-1000), NOW),
        null
    );
});

test("rejects invalid current time values", () => {
    for (const now of [NaN, Infinity, -Infinity]) {
        assert.equal(
            getTimestampAge(timestampAgo(0), now),
            null
        );
    }
});

test("classifies a recent live rate as fresh", () => {
    assert.equal(
        getFreshnessStatus(
            timestampAgo(60000),
            LIVE_QUOTE_MAX_AGE_MS,
            NOW
        ),
        "fresh"
    );
});

test("accepts the exact live freshness boundary", () => {
    assert.equal(
        getFreshnessStatus(
            timestampAgo(LIVE_QUOTE_MAX_AGE_MS),
            LIVE_QUOTE_MAX_AGE_MS,
            NOW
        ),
        "fresh"
    );
});

test("classifies a live rate beyond the boundary as stale", () => {
    assert.equal(
        getFreshnessStatus(
            timestampAgo(LIVE_QUOTE_MAX_AGE_MS + 1),
            LIVE_QUOTE_MAX_AGE_MS,
            NOW
        ),
        "stale"
    );
});

test("classifies a recent reference rate as fresh", () => {
    assert.equal(
        getFreshnessStatus(
            timestampAgo(12 * 60 * 60 * 1000),
            REFERENCE_RATE_MAX_AGE_MS,
            NOW
        ),
        "fresh"
    );
});

test("accepts the exact reference rate freshness boundary", () => {
    assert.equal(
        getFreshnessStatus(
            timestampAgo(REFERENCE_RATE_MAX_AGE_MS),
            REFERENCE_RATE_MAX_AGE_MS,
            NOW
        ),
        "fresh"
    );
});

test("classifies an older reference rate as stale", () => {
    assert.equal(
        getFreshnessStatus(
            timestampAgo(REFERENCE_RATE_MAX_AGE_MS + 1),
            REFERENCE_RATE_MAX_AGE_MS,
            NOW
        ),
        "stale"
    );
});

test("classifies missing timestamps as unknown", () => {
    for (const timestamp of [null, undefined, "", "   "]) {
        assert.equal(
            getFreshnessStatus(
                timestamp,
                LIVE_QUOTE_MAX_AGE_MS,
                NOW
            ),
            "unknown"
        );
    }
});

test("classifies invalid timestamps as unknown", () => {
    assert.equal(
        getFreshnessStatus(
            "invalid-date",
            LIVE_QUOTE_MAX_AGE_MS,
            NOW
        ),
        "unknown"
    );
});

test("classifies future timestamps as unknown", () => {
    assert.equal(
        getFreshnessStatus(
            timestampAgo(-1000),
            LIVE_QUOTE_MAX_AGE_MS,
            NOW
        ),
        "unknown"
    );
});

test("classifies invalid freshness thresholds as unknown", () => {
    for (const threshold of [-1, NaN, Infinity, -Infinity]) {
        assert.equal(
            getFreshnessStatus(
                timestampAgo(0),
                threshold,
                NOW
            ),
            "unknown"
        );
    }
});

test("supports a zero-age freshness threshold", () => {
    assert.equal(
        getFreshnessStatus(timestampAgo(0), 0, NOW),
        "fresh"
    );

    assert.equal(
        getFreshnessStatus(timestampAgo(1), 0, NOW),
        "stale"
    );
});