
import "./register-ts-resolver.mjs";
import test from "node:test";
import assert from "node:assert/strict";

import {
  SUPPORTED_CURRENCIES,
  providerRoutes,
  additionalProviderRoutes,
  cadRemitRoutes,
  isSupportedCurrency,
  getProviderRoute,
  getRouteSupportStatus,
} from "../app/lib/providers/route-config.ts";

test("supports all five PagoSync currencies", () => {
  assert.deepEqual(
    [...SUPPORTED_CURRENCIES].sort(),
    ["CAD", "EUR", "GBP", "NGN", "USD"]
  );
});

test("recognizes valid currencies", () => {
  for (const currency of SUPPORTED_CURRENCIES) {
    assert.equal(isSupportedCurrency(currency), true);
  }
});

test("rejects unknown currencies", () => {
  for (const currency of ["JPY", "AUD", "", "INVALID"]) {
    assert.equal(isSupportedCurrency(currency), false);
  }
});

test("finds documented Remitly route", () => {
  assert.equal(
    getRouteSupportStatus("Remitly", "CAD", "NGN"),
    "supported"
  );
});

test("normalizes route lookup currencies", () => {
  assert.equal(
    getRouteSupportStatus("Remitly", " cad ", "ngn"),
    "supported"
  );
});

test("finds CadRemit route records", () => {
  for (const from of SUPPORTED_CURRENCIES) {
    for (const to of SUPPORTED_CURRENCIES) {
      assert.equal(
        getProviderRoute("CadRemit", from, to)?.provider,
        "CadRemit"
      );
    }
  }
});

test("unknown providers return no route", () => {
  assert.equal(
    getProviderRoute("Unknown Provider", "CAD", "NGN"),
    undefined
  );
});

test("unknown routes default to unverified", () => {
  assert.equal(
    getRouteSupportStatus("Unknown Provider", "CAD", "NGN"),
    "unverified"
  );
});

test("unverified currency pairs remain unverified", () => {
  assert.equal(
    getRouteSupportStatus("Remitly", "JPY", "NGN"),
    "unverified"
  );
});

test("route registry contains no duplicate records", () => {
  const routes = [...providerRoutes, ...additionalProviderRoutes, ...cadRemitRoutes];

  const keys = routes.map(
    route =>
      `${route.provider}:${route.fromCurrency}:${route.toCurrency}`
  );

  assert.equal(new Set(keys).size, routes.length);
});

test("all route records contain valid currencies", () => {
  for (const route of [...providerRoutes, ...additionalProviderRoutes, ...cadRemitRoutes]) {
    assert.equal(isSupportedCurrency(route.fromCurrency), true);
    assert.equal(isSupportedCurrency(route.toCurrency), true);
  }
});

test("all route records contain valid classifications", () => {
  const statuses = ["supported", "unsupported", "unverified"];

  for (const route of [...providerRoutes, ...additionalProviderRoutes, ...cadRemitRoutes]) {
    assert.ok(statuses.includes(route.status));
  }
});

test("all route records contain source documentation", () => {
  for (const route of [...providerRoutes, ...additionalProviderRoutes, ...cadRemitRoutes]) {
    assert.ok(route.sourceUrl.startsWith("https://"));
    assert.match(route.verifiedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(route.notes.trim().length > 0);
  }
});

test("route lookup does not assume reverse route support", () => {
  assert.equal(
    getRouteSupportStatus("Remitly", "NGN", "CAD"),
    "unverified"
  );
});


test("all registered routes are searchable", () => {
  const routes = [
    ...providerRoutes,
    ...additionalProviderRoutes,
    ...cadRemitRoutes
  ];

  for (const route of routes) {
    assert.deepEqual(
      getProviderRoute(
        route.provider,
        route.fromCurrency,
        route.toCurrency
      ),
      route
    );
  }
});

test("finds configured CAD to USD routes", () => {
  for (const provider of [
    "Remitly",
    "Western Union",
    "WorldRemit",
    "Xe Money Transfer",
    "MoneyGram"
  ]) {
    assert.equal(
      getRouteSupportStatus(provider, "CAD", "USD"),
      "supported"
    );
  }
});

test("finds configured XE CAD to NGN route", () => {
  assert.equal(
    getRouteSupportStatus("Xe Money Transfer", "CAD", "NGN"),
    "supported"
  );
});

test("MoneyGram NGN payout remains unverified", () => {
  assert.equal(
    getRouteSupportStatus("MoneyGram", "CAD", "NGN"),
    "unverified"
  );
});
