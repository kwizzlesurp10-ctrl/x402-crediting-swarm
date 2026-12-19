import { z } from "zod";

export const NodeNames = [
  "x402_node_alpha",
  "x402_node_beta",
  "x402_node_gamma",
] as const;

export type NodeName = (typeof NodeNames)[number];

const VendorHistorySchema = z
  .object({
    fulfillment_rate: z.number().min(0).max(1).optional(),
    dispute_ratio: z.number().min(0).max(1).optional(),
  })
  .loose();

export const SwarmPayloadSchema = z
  .object({
    endpoint_url: z.url().max(2_048).optional(),
    requested_amount_sats: z.number().int().nonnegative().optional(),
    vendor_history: VendorHistorySchema.optional(),
    vendor_id: z.string().trim().min(1).max(256).optional(),
    payTo: z.string().trim().min(1).max(256).optional(),
    pay_to: z.string().trim().min(1).max(256).optional(),
  })
  .loose();

export const SwarmRequestSchema = z.strictObject({
  caller_id: z.string().trim().min(1).max(320).optional(),
  payload: SwarmPayloadSchema,
});

export const ReportSchema = z.object({
  score: z.number().min(0).max(1000),
  recommendation: z.enum(["GO", "NO-GO", "NO-GO (Caution)"]),
  flags: z.array(z.string()),
  trust_level: z.enum([
    "High Trust (Safe to auto-pay)",
    "Moderate Trust (User confirmation recommended)",
    "Low Trust / Fraud Risk (DO NOT PAY)",
  ]),
});

export type SwarmPayload = z.infer<typeof SwarmPayloadSchema>;
export type ModelReport = z.infer<typeof ReportSchema>;
export type NodeReport = ModelReport & { node: NodeName };

export type SwarmAggregate = {
  score: number;
  recommendation: ModelReport["recommendation"];
  trustLevel: ModelReport["trust_level"];
  flags: string[];
};

const nodeScoreAdjustments: Record<NodeName, number> = {
  x402_node_alpha: 20,
  x402_node_beta: -10,
  x402_node_gamma: 5,
};

export function runHeuristicNode(
  nodeName: NodeName,
  payload: SwarmPayload,
): NodeReport {
  const fulfillment = payload.vendor_history?.fulfillment_rate ?? 0.95;
  const disputeRatio = payload.vendor_history?.dispute_ratio ?? 0.01;
  const amountSats = payload.requested_amount_sats ?? 500;
  const endpointUrl = payload.endpoint_url ?? "";

  let score = Math.round(fulfillment * 900 - disputeRatio * 1500);
  const flags: string[] = [];

  if (disputeRatio > 0.05) {
    flags.push(`High vendor dispute ratio: ${(disputeRatio * 100).toFixed(1)}%`);
    score -= 150;
  }
  if (fulfillment < 0.9) {
    flags.push(`Sub-par fulfillment rate: ${(fulfillment * 100).toFixed(1)}%`);
    score -= 100;
  }
  if (amountSats > 10_000) {
    flags.push(`Abnormally high micropayment request: ${amountSats} Sats`);
    score -= 200;
  }
  if (endpointUrl && !endpointUrl.startsWith("https://")) {
    flags.push("Insecure HTTP endpoint URL detected");
    score -= 300;
  }

  const finalScore = Math.max(
    0,
    Math.min(1000, score + nodeScoreAdjustments[nodeName]),
  );

  if (finalScore < 500) {
    return {
      node: nodeName,
      score: finalScore,
      recommendation: "NO-GO",
      flags,
      trust_level: "Low Trust / Fraud Risk (DO NOT PAY)",
    };
  }
  if (finalScore < 800) {
    return {
      node: nodeName,
      score: finalScore,
      recommendation: "NO-GO (Caution)",
      flags,
      trust_level: "Moderate Trust (User confirmation recommended)",
    };
  }
  return {
    node: nodeName,
    score: finalScore,
    recommendation: "GO",
    flags,
    trust_level: "High Trust (Safe to auto-pay)",
  };
}

export function aggregateNodeReports(
  reports: readonly NodeReport[],
): SwarmAggregate {
  if (reports.length === 0) {
    throw new Error("At least one node report is required");
  }

  const score = Math.floor(
    reports.reduce((total, report) => total + report.score, 0) / reports.length,
  );
  const flags = [...new Set(reports.flatMap((report) => report.flags))];

  if (score >= 800) {
    return {
      score,
      recommendation: "GO",
      trustLevel: "High Trust (Safe to auto-pay)",
      flags,
    };
  }
  if (score >= 500) {
    return {
      score,
      recommendation: "NO-GO (Caution)",
      trustLevel: "Moderate Trust (User confirmation recommended)",
      flags,
    };
  }
  return {
    score,
    recommendation: "NO-GO",
    trustLevel: "Low Trust / Fraud Risk (DO NOT PAY)",
    flags,
  };
}

export async function evaluateNodeWithFallback(
  nodeName: NodeName,
  payload: SwarmPayload,
  evaluateWithModel: () => Promise<unknown>,
): Promise<NodeReport> {
  try {
    const report = ReportSchema.parse(await evaluateWithModel());
    return { node: nodeName, ...report };
  } catch (error: unknown) {
    console.warn(
      `[Swarm] Model execution for ${nodeName} unavailable, utilizing heuristic assessment:`,
      error,
    );
    return runHeuristicNode(nodeName, payload);
  }
}

export async function mapWithConcurrency<T, R>(
  values: readonly T[],
  concurrency: number,
  operation: (value: T) => Promise<R>,
): Promise<R[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("Concurrency must be a positive integer");
  }

  const results = new Array<R>(values.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < values.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await operation(values[currentIndex]);
    }
  }

  const workerCount = Math.min(concurrency, values.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
