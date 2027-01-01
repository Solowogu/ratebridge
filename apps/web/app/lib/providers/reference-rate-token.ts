import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import {
  isSupportedCurrency,
} from "./route-config";

const TOKEN_VERSION = 1;
const TOKEN_PURPOSE = "pagosync-reference-rate";
const MAX_TOKEN_LENGTH = 4096;

export const REFERENCE_RATE_TOKEN_MAX_AGE_MS =
  5 * 60 * 1000;

type ReferenceRateTokenInput = {
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  date: string;
  source: string;
  historicalFallback: boolean;
};

export type ReferenceRateTokenPayload =
  ReferenceRateTokenInput & {
    version: 1;
    purpose: "pagosync-reference-rate";
    issuedAt: number;
    expiresAt: number;
  };

function getSigningKey(): Buffer {
  const secret =
    process.env.COMPARISON_SIGNING_SECRET;

  if (
    !secret ||
    !/^[a-fA-F0-9]{64}$/.test(secret)
  ) {
    throw new Error(
      "Comparison signing secret is not configured correctly."
    );
  }

  return Buffer.from(secret, "hex");
}

function signPayload(
  encodedPayload: string
): Buffer {
  return createHmac(
    "sha256",
    getSigningKey()
  )
    .update(
      `${TOKEN_PURPOSE}.${encodedPayload}`,
      "utf8"
    )
    .digest();
}

function isValidTime(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 8640000000000000
  );
}

function isValidDate(
  value: unknown,
  now: number
): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const timestamp = Date.parse(
    `${value}T00:00:00Z`
  );

  return (
    Number.isFinite(timestamp) &&
    timestamp <= now &&
    new Date(timestamp)
      .toISOString()
      .slice(0, 10) === value
  );
}

function isValidSnapshot(
  input: ReferenceRateTokenInput,
  now: number
): boolean {
  return (
    !!input &&
    typeof input === "object" &&
    !Array.isArray(input) &&
    isValidTime(now) &&
    isSupportedCurrency(input.fromCurrency) &&
    isSupportedCurrency(input.toCurrency) &&
    typeof input.rate === "number" &&
    Number.isFinite(input.rate) &&
    input.rate > 0 &&
    isValidDate(input.date, now) &&
    typeof input.source === "string" &&
    input.source.trim().length > 0 &&
    input.source.length <= 200 &&
    typeof input.historicalFallback === "boolean" &&
    (
      input.fromCurrency !== input.toCurrency ||
      input.rate === 1
    )
  );
}

export function createReferenceRateToken(
  input: ReferenceRateTokenInput,
  now: number = Date.now()
): string {
  if (!isValidSnapshot(input, now)) {
    throw new Error(
      "Invalid reference-rate snapshot."
    );
  }

  const expiresAt =
    now + REFERENCE_RATE_TOKEN_MAX_AGE_MS;

  if (!isValidTime(expiresAt)) {
    throw new Error(
      "Invalid reference-rate token expiry."
    );
  }

  const payload: ReferenceRateTokenPayload = {
    version: TOKEN_VERSION,
    purpose: TOKEN_PURPOSE,
    fromCurrency: input.fromCurrency,
    toCurrency: input.toCurrency,
    rate: input.rate,
    date: input.date,
    source: input.source,
    historicalFallback:
      input.historicalFallback,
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

  const token =
    `${encodedPayload}.${signature}`;

  if (token.length > MAX_TOKEN_LENGTH) {
    throw new Error(
      "Reference-rate token exceeds maximum size."
    );
  }

  return token;
}

export function verifyReferenceRateToken(
  token: unknown,
  expectedFromCurrency: string,
  expectedToCurrency: string,
  now: number = Date.now()
): ReferenceRateTokenPayload | null {
  if (
    typeof token !== "string" ||
    token.length === 0 ||
    token.length > MAX_TOKEN_LENGTH ||
    !isSupportedCurrency(expectedFromCurrency) ||
    !isSupportedCurrency(expectedToCurrency) ||
    !isValidTime(now)
  ) {
    return null;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return null;
  }

  const [
    encodedPayload,
    encodedSignature,
  ] = parts;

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

  const expectedSignature =
    signPayload(encodedPayload);

  if (
    suppliedSignature.length !==
      expectedSignature.length ||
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
    ) as ReferenceRateTokenPayload;

    if (
      !isValidSnapshot(payload, now) ||
      payload.version !== TOKEN_VERSION ||
      payload.purpose !== TOKEN_PURPOSE ||
      payload.fromCurrency !==
        expectedFromCurrency ||
      payload.toCurrency !==
        expectedToCurrency ||
      !isValidTime(payload.issuedAt) ||
      !isValidTime(payload.expiresAt) ||
      payload.issuedAt > now ||
      payload.expiresAt <= now ||
      payload.expiresAt <= payload.issuedAt ||
      payload.expiresAt - payload.issuedAt !==
        REFERENCE_RATE_TOKEN_MAX_AGE_MS ||
      !isValidDate(
        payload.date,
        payload.issuedAt
      )
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
