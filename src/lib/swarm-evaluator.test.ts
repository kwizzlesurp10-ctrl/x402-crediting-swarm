import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import {
  aggregateNodeReports,
  evaluateNodeWithFallback,
  mapWithConcurrency,
  runHeuristicNode,
  SwarmRequestSchema,
  type NodeReport,
} from "./swarm-evaluator.ts";

describe("SwarmRequestSchema", () => {
  const invalidPayloads: unknown[] = [
    undefined,
    {},
    { payload: null },
    { payload: { endpoint_url: "not-a-url" } },
    { payload: { vendor_history: { fulfillment_rate: 1.1 } } },
    { payload: {}, fee_paid: true },
    { payload: {}, feePaid: true },
  ];

  for (const [idx, payload] of invalidPayloads.entries()) {
    it(`rejects malformed or bypass payload #${idx}`, () => {
      assert.equal(SwarmRequestSchema.safeParse(payload).success, false);
    });
  }

  it("accepts valid payload metadata while validating known fields", () => {
    const result = SwarmRequestSchema.safeParse({
      caller_id: "agent-1",
      payload: {
        endpoint_url: "https://example.com/resource",
        requested_amount_sats: 500,
        marketplace_metadata: { category: "data" },
      },
    });

    assert.equal(result.success, true);
  });
});

describe("runHeuristicNode", () => {
  it("returns GO for the default healthy profile", () => {
    const report = runHeuristicNode("x402_node_alpha", {});

    assert.equal(report.score, 860);
    assert.equal(report.recommendation, "GO");
    assert.deepEqual(report.flags, []);
  });

  it("applies risk thresholds and clamps the score", () => {
    const report = runHeuristicNode("x402_node_alpha", {
      endpoint_url: "http://example.com/resource",
      requested_amount_sats: 10_001,
      vendor_history: {
        fulfillment_rate: 0.89,
        dispute_ratio: 0.06,
      },
    });

    assert.equal(report.score, 0);
    assert.equal(report.recommendation, "NO-GO");
    assert.equal(report.flags.length, 4);
  });

  it("does not apply penalties at exclusive threshold boundaries", () => {
    const report = runHeuristicNode("x402_node_beta", {
      endpoint_url: "https://example.com/resource",
      requested_amount_sats: 10_000,
      vendor_history: {
        fulfillment_rate: 0.9,
        dispute_ratio: 0.05,
      },
    });

    assert.deepEqual(report.flags, []);
    assert.equal(report.score, 725);
    assert.equal(report.recommendation, "NO-GO (Caution)");
  });
});

describe("aggregateNodeReports", () => {
  function report(score: number, flags: string[] = []): NodeReport {
    return {
      node: "x402_node_alpha",
      score,
      recommendation: "NO-GO",
      flags,
      trust_level: "Low Trust / Fraud Risk (DO NOT PAY)",
    };
  }

  const boundaryCases: ReadonlyArray<readonly [readonly NodeReport[], number, string]> = [
    [[report(800), report(800), report(800)], 800, "GO"],
    [[report(500), report(500), report(500)], 500, "NO-GO (Caution)"],
    [[report(499), report(499), report(499)], 499, "NO-GO"],
  ];

  for (const [reports, score, recommendation] of boundaryCases) {
    it(`uses stable recommendation boundary at ${score} -> ${recommendation}`, () => {
      const aggregate = aggregateNodeReports(reports);
      assert.equal(aggregate.score, score);
      assert.equal(aggregate.recommendation, recommendation);
    });
  }

  it("floors averages and de-duplicates flags", () => {
    const aggregate = aggregateNodeReports([
      report(800, ["shared"]),
      report(800, ["shared", "unique"]),
      report(799),
    ]);

    assert.equal(aggregate.score, 799);
    assert.deepEqual(aggregate.flags, ["shared", "unique"]);
  });
});

describe("evaluateNodeWithFallback", () => {
  it("falls back to heuristics when the model fails", async () => {
    const warning = mock.method(console, "warn", () => undefined);
    try {
      const report = await evaluateNodeWithFallback(
        "x402_node_gamma",
        {},
        async (): Promise<unknown> => {
          throw new Error("model timeout");
        },
      );

      assert.deepEqual(report, runHeuristicNode("x402_node_gamma", {}));
      assert.equal(warning.mock.callCount(), 1);
    } finally {
      warning.mock.restore();
    }
  });

  it("falls back when the model returns an invalid report", async () => {
    const warning = mock.method(console, "warn", () => undefined);
    try {
      const report = await evaluateNodeWithFallback(
        "x402_node_beta",
        {},
        async (): Promise<unknown> => ({ score: 2_000 }),
      );

      assert.deepEqual(report, runHeuristicNode("x402_node_beta", {}));
    } finally {
      warning.mock.restore();
    }
  });
});

describe("mapWithConcurrency", () => {
  it("never exceeds the configured concurrency", async () => {
    let active = 0;
    let maximumActive = 0;

    const results = await mapWithConcurrency(
      [1, 2, 3, 4, 5],
      2,
      async (value): Promise<number> => {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        await Promise.resolve();
        active -= 1;
        return value * 2;
      },
    );

    assert.equal(maximumActive, 2);
    assert.deepEqual(results, [2, 4, 6, 8, 10]);
  });
});
