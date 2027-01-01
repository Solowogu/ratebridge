import {
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

import type { ProviderQuote } from "./types";

import {
  isQuoteEligibleForRecommendation,
} from "./recommendations";

import {
  LIVE_QUOTE_MAX_AGE_MS,
} from "./freshness";

import {
  isSupportedCurrency,
} from "./route-config";

const TOKEN_VERSION = 1;
const TOKEN_PURPOSE = "pagosync-comparison";
const MAX_TOKEN_LENGTH = 8192;

export type RecommendationTokenPayload = {
  version: 1;
  purpose: "pagosync-comparison";
  tokenId: string;
  userId: string;
  amount: number;
  fromCurrency: string;
  toCurrency: string;
  referenceRate: number;
  quote: ProviderQuote;
  issuedAt: number;
  expiresAt: number;
};

type CreateRecommendationTokenInput = {
  userId: string;
  amount: number;
  fromCurrency: string;
  toCurrency: string;
  referenceRate: number;
  quote: ProviderQuote;
};

function getSigningKey(): Buffer {
  const secret = process.env.COMPARISON_SIGNING_SECRET;

  if (!secret || !/^[a-fA-F0-9]{64}$/.test(secret)) {
    throw new Error(
      "Comparison signing secret is not configured correctly."
    );
  }

  return Buffer.from(secret, "hex");
}

function signPayload(encodedPayload: string): Buffer {
  return createHmac("sha256", getSigningKey())
    .update(`${TOKEN_PURPOSE}.${encodedPayload}`, "utf8")
    .digest();
}

function isNonEmptyString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0
  );
}

function isPositiveNumber(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0
  );
}

function isValidTime(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

export function createRecommendationToken(
  input: CreateRecommendationTokenInput,
  now: number = Date.now()
): string {
  if (
    !isValidTime(now) ||
    !isNonEmptyString(input.userId) ||
    !isPositiveNumber(input.amount) ||
    !isPositiveNumber(input.referenceRate) ||
    !isSupportedCurrency(input.fromCurrency) ||
    !isSupportedCurrency(input.toCurrency) ||
    !input.quote ||
    !isQuoteEligibleForRecommendation(input.quote, now)
  ) {
    throw new Error(
      "Invalid recommendation token input."
    );
  }

  const quoteTimestamp = Date.parse(
    input.quote.providerRateUpdatedAt ?? ""
  );

  const expiresAt = Math.min(
    now + LIVE_QUOTE_MAX_AGE_MS,
    quoteTimestamp + LIVE_QUOTE_MAX_AGE_MS
  );

  if (!isValidTime(expiresAt) || expiresAt <= now) {
    throw new Error(
      "Recommendation quote has expired."
    );
  }

  const payload: RecommendationTokenPayload = {
    version: TOKEN_VERSION,
    purpose: TOKEN_PURPOSE,
    tokenId: randomUUID(),
    userId: input.userId,
    amount: input.amount,
    fromCurrency: input.fromCurrency,
    toCurrency: input.toCurrency,
    referenceRate: input.referenceRate,
    quote: input.quote,
    issuedAt: now,
    expiresAt,
  };

  const encodedPayload = Buffer.from(
    JSON.stringify(payload),
    "utf8"
  ).toString("base64url");

  const signature = signPayload(
    encodedPayload
  ).toString("base64url");

  const token = `${encodedPayload}.${signature}`;

  if (token.length > MAX_TOKEN_LENGTH) {
    throw new Error(
      "Recommendation token exceeds maximum size."
    );
  }

  return token;
}

export function verifyRecommendationToken(
  token: unknown,
  expectedUserId: string,
  now: number = Date.now()
): RecommendationTokenPayload | null {
  if (
    typeof token !== "string" ||
    token.length === 0 ||
    token.length > MAX_TOKEN_LENGTH ||
    !isNonEmptyString(expectedUserId) ||
    !isValidTime(now)
  ) {
    return null;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return null;
  }

  const [encodedPayload, encodedSignature] = parts;

  if (
    !/^[A-Za-z0-9_-]+$/.test(encodedPayload) ||
    !/^[A-Za-z0-9_-]{43}$/.test(encodedSignature)
  ) {
    return null;
  }

  const suppliedSignature = Buffer.from(
    encodedSignature,
    "base64url"
  );

  if (
    suppliedSignature.toString("base64url") !==
    encodedSignature
  ) {
    return null;
  }

  const expectedSignature = signPayload(encodedPayload);

  if (
    suppliedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(
      suppliedSignature,
      expectedSignature
    )
  ) {
    return null;
  }

  try {
    const decodedPayload = Buffer.from(
      encodedPayload,
      "base64url"
    );

    if (
      decodedPayload.toString("base64url") !==
      encodedPayload
    ) {
      return null;
    }

    const payload = JSON.parse(
      decodedPayload.toString("utf8")
    ) as RecommendationTokenPayload;

    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      payload.version !== TOKEN_VERSION ||
      payload.purpose !== TOKEN_PURPOSE ||
      !isNonEmptyString(payload.tokenId) ||
      payload.userId !== expectedUserId ||
      !isPositiveNumber(payload.amount) ||
      !isPositiveNumber(payload.referenceRate) ||
      !isSupportedCurrency(payload.fromCurrency) ||
      !isSupportedCurrency(payload.toCurrency) ||
      !isValidTime(payload.issuedAt) ||
      !isValidTime(payload.expiresAt) ||
      payload.issuedAt > now ||
      payload.expiresAt <= payload.issuedAt ||
      payload.expiresAt <= now ||
      payload.expiresAt - payload.issuedAt >
        LIVE_QUOTE_MAX_AGE_MS ||
      !payload.quote ||
      typeof payload.quote !== "object" ||
      !isQuoteEligibleForRecommendation(
        payload.quote,
        now
      )
    ) {
      return null;
    }

    const quoteTimestamp = Date.parse(
      payload.quote.providerRateUpdatedAt ?? ""
    );

    if (
      !Number.isFinite(quoteTimestamp) ||
      quoteTimestamp > payload.issuedAt ||
      payload.expiresAt >
        quoteTimestamp + LIVE_QUOTE_MAX_AGE_MS
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
