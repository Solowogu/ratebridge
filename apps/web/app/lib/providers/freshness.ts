export type FreshnessStatus =
    | "fresh"
    | "stale"
    | "unknown";

export const LIVE_QUOTE_MAX_AGE_MS =
    5 * 60 * 1000;

export const REFERENCE_RATE_MAX_AGE_MS =
    24 * 60 * 60 * 1000;

export function getTimestampAge(
    timestamp: unknown,
    now: number = Date.now()
): number | null {
    if (
        typeof timestamp !== "string" ||
        timestamp.trim() === "" ||
        !Number.isFinite(now)
    ) {
        return null;
    }

    const parsedTimestamp = Date.parse(timestamp);

    if (
        !Number.isFinite(parsedTimestamp) ||
        parsedTimestamp > now
    ) {
        return null;
    }

    return now - parsedTimestamp;
}

export function getFreshnessStatus(
    timestamp: unknown,
    maxAgeMs: number,
    now: number = Date.now()
): FreshnessStatus {
    if (
        !Number.isFinite(maxAgeMs) ||
        maxAgeMs < 0
    ) {
        return "unknown";
    }

    const age = getTimestampAge(timestamp, now);

    if (age === null) {
        return "unknown";
    }

    return age <= maxAgeMs
        ? "fresh"
        : "stale";
}