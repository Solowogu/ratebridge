
import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
import { GET } from "../app/api/rates/route.ts";

const today = new Date().toISOString().slice(0, 10);

const tomorrow = new Date(Date.now() + 86400000)
  .toISOString()
  .slice(0, 10);

const historicalDate = new Date(Date.now() - 7 * 86400000)
  .toISOString()
  .slice(0, 10);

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
  {
    name: "Rejects a future reference date",
    rate: 0.6959,
    date: tomorrow,
    status: 500,
    error: /future-dated reference rate/i,
  },
];

for (const scenario of cases) {
  test(scenario.name, async (t) => {
    t.mock.method(globalThis, "fetch", async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        base: "CAD",
        quote: "USD",
        rate: scenario.rate,
        date: scenario.date,
      }),
    }));

    const request = new NextRequest(
      "http://localhost:3000/api/rates?from=CAD&to=USD"
    );

    const response = await GET(request);
    const data = await response.json();

    assert.equal(response.status, scenario.status);

    if (scenario.status === 200) {
      assert.equal(data.rate, scenario.rate);
      assert.equal(data.date, scenario.date);
      assert.equal(data.source, "Frankfurter");
    } else {
      assert.match(data.error, scenario.error);
    }
  });
}
