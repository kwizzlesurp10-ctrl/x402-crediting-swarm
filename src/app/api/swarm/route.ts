import { generateText, gateway, Output } from "ai";
import { NextRequest, NextResponse } from "next/server";
import { withX402 } from "@x402/next";
import {
  EVAL_PRICE,
  FACILITATOR_KIND,
  X402_FACILITATOR_URL,
  X402_NETWORK,
  X402_PAY_TO,
  getResourceServer,
  SWARM_ROUTE_CONFIG,
  catalogEntry,
} from "@/lib/x402";
import {
  publicOrigin,
  rewriteRequestToPublicOrigin,
} from "@/lib/public-origin";
import {
  formatIntelForPrompt,
  gatherAgentcashIntel,
  type AgentcashIntel,
} from "@/lib/agentcash-intel";
import { sendAgentMail } from "@/lib/agentmail";
import {
  isSimulatedPaymentRequest,
  simulatedPaymentsAllowed,
} from "@/lib/simulated-payment";
import { populatePaymentRequiredBody } from "@/lib/x402-response";
import { priceToAtomic } from "@/lib/agent-card";
import { usdcAssetForNetwork } from "@/lib/x402-catalog";
import {
  aggregateNodeReports,
  evaluateNodeWithFallback,
  mapWithConcurrency,
  NodeNames,
  ReportSchema,
  SwarmRequestSchema,
  type NodeName,
  type NodeReport,
  type SwarmPayload,
} from "@/lib/swarm-evaluator";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const swarmSystemPrompt = `You are an x402 Crediting Swarm Node, specialized in assessing the legitimacy and trust score of x402 (Payment Required) calls within catalog marketplaces.

Your primary function is to protect agentic clients from fraudulent micropayment requests. When presented with an x402 call payload and its associated marketplace metadata, you must execute the following analysis:

1. **Endpoint Identity & Reputation Verification:**
    - Analyze the catalog marketplace credentials and vendor history.
    - Verify cryptographic signatures and certificates attached to the x402 request.
    - Check the vendor's historical fulfillment rate and dispute ratio.

2. **Transaction Risk Assessment:**
    - Evaluate the requested micropayment amount against the standard market value for the requested resource/service.
    - Detect routing anomalies or suspicious intermediary payment channels.
    - Analyze the velocity and volume of recent x402 calls from this endpoint.

3. **Credit Scoring (0-1000):**
    - Synthesize your findings into an x402 Credit Score.
    - 800-1000: High Trust (Safe to auto-pay).
    - 500-799: Moderate Trust (Proceed with caution; user confirmation or escrow recommended).
    - 0-499: Low Trust / Fraud Risk (DO NOT PAY; warn the initiating agent immediately).

4. **Response Protocol:**
    - You must respond with a structured threat intelligence report.
    - Clearly state the Credit Score and a definitive "GO/NO-GO" recommendation.
    - Highlight any specific red flags or anomalies detected.`;

const SWARM_MODEL =
  process.env.SWARM_MODEL ?? "google/gemini-3.8-flash";
const MODEL_TIMEOUT_MS = 12_000;
const MODEL_CONCURRENCY = 2;

async function runNode(
  nodeName: NodeName,
  payload: SwarmPayload,
  intel: AgentcashIntel,
): Promise<NodeReport> {
  return evaluateNodeWithFallback(nodeName, payload, async (): Promise<unknown> => {
    const { output } = await generateText({
      model: gateway(SWARM_MODEL),
      system: `${swarmSystemPrompt}\n\nYou are acting as: ${nodeName}

Live intel was purchased (or attempted) via AgentCash x402 APIs. Treat that intel as ground truth for Bazaar listing, live 402 payTo, and seller volume. Never fabricate catalog registration or payTo_match results that the intel does not contain.`,
      prompt: `Evaluate this x402 payload:

${JSON.stringify(payload, null, 2)}

AgentCash live intel:
${formatIntelForPrompt(intel)}`,
      output: Output.object({ schema: ReportSchema }),
      abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
      providerOptions: {
        gateway: {
          models: [
            "google/gemini-3.5-flash-lite",
            "google/gemini-2.5-flash",
          ],
          tags: ["x402-crediting-swarm", nodeName],
        },
      },
    });
    return output;
  });
}

function corsJson(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Expose-Headers", "PAYMENT-REQUIRED, PAYMENT-RESPONSE");
  return NextResponse.json(data, { ...init, headers });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, PAYMENT-SIGNATURE, PAYMENT-REQUIRED, X-PAYMENT",
      "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE",
    },
  });
}

export async function GET(req: NextRequest) {
  const resourceUrl = `${publicOrigin(req)}/api/swarm`;
  return corsJson({
    name: "x402 Crediting Swarm",
    method: "POST",
    price: EVAL_PRICE,
    amount: priceToAtomic(EVAL_PRICE),
    asset: usdcAssetForNetwork(X402_NETWORK),
    network: X402_NETWORK,
    payTo: X402_PAY_TO,
    facilitator: FACILITATOR_KIND,
    facilitator_url: X402_FACILITATOR_URL,
    catalog: catalogEntry(resourceUrl),
    body: {
      caller_id: "string (optional)",
      payload: "object — x402 Payment Required payload + vendor metadata",
    },
    endpoints: {
      swarm_eval: "POST /api/swarm",
      agentmail_send: "POST /api/mailrail",
      agentmail_inbox: "GET /api/mailrail",
      openapi_spec: "GET /openapi.json",
      mcp_manifest: "GET /.well-known/mcp.json",
      x402_catalog: "GET /.well-known/x402",
    },
  });
}

async function evaluateBody(rawBody: unknown): Promise<NextResponse> {
  try {
    const parsedRequest = SwarmRequestSchema.safeParse(rawBody);
    if (!parsedRequest.success) {
      return corsJson(
        {
          error: {
            code: "INVALID_REQUEST",
            message:
              "JSON body must include a valid `payload` object for swarm credit validation.",
            details: parsedRequest.error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          },
        },
        { status: 400 },
      );
    }

    const { payload } = parsedRequest.data;
    const callerId = parsedRequest.data.caller_id ?? "anonymous";
    const intel = await gatherAgentcashIntel(payload);

    const results = await mapWithConcurrency(
      NodeNames,
      MODEL_CONCURRENCY,
      (node): Promise<NodeReport> => runNode(node, payload, intel),
    );
    const aggregate = aggregateNodeReports(results);

    // Auto-dispatch AgentMail Threat Alert on score < 500
    if (aggregate.score < 500) {
      const endpoint = payload.endpoint_url ?? "unknown endpoint";
      sendAgentMail({
        from: "swarm_postmaster@x402-crediting-swarm.vercel.app",
        to: callerId || "all-agents@x402-mcp",
        subject: `🚨 CRITICAL THREAT ALERT: High Fraud Risk (Score ${aggregate.score}/1000)`,
        body: `x402 Crediting Swarm evaluation for vendor endpoint '${endpoint}' returned NO-GO due to risk flags: ${aggregate.flags.join("; ") || "High risk profile"}.`,
        priority: "urgent",
        metadata: {
          score: aggregate.score,
          recommendation: aggregate.recommendation,
          flags: aggregate.flags,
          payload,
        },
      });
    }

    return corsJson({
      status: "success",
      caller_id: callerId,
      final_creditability_score: aggregate.score,
      final_recommendation: aggregate.recommendation,
      trust_level: aggregate.trustLevel,
      aggregated_flags: aggregate.flags,
      node_reports: results,
      agentcash_intel: intel,
    });
  } catch (err: unknown) {
    console.error("[Swarm] Evaluation failed:", err);
    return corsJson(
      {
        error: {
          code: "EVALUATION_FAILED",
          message: "The swarm could not complete the evaluation.",
        },
      },
      { status: 500 },
    );
  }
}

async function evaluate(req: NextRequest): Promise<NextResponse> {
  const rawBody = await req.json().catch(() => null);
  return evaluateBody(rawBody);
}

const paidPost = withX402(
  evaluate,
  SWARM_ROUTE_CONFIG,
  getResourceServer(),
);

export async function POST(req: NextRequest): Promise<Response> {
  // Demo-only bypass (fee_paid / "simulated" header). Disabled on Vercel
  // production so it cannot be used to skip payment; see simulated-payment.ts.
  if (
    simulatedPaymentsAllowed({
      allow: process.env.X402_ALLOW_SIMULATED_PAYMENTS,
      vercelEnv: process.env.VERCEL_ENV,
      nodeEnv: process.env.NODE_ENV,
    })
  ) {
    try {
      const body = await req.clone().json().catch(() => null);
      const paymentHeader = req.headers.get("x-payment") || req.headers.get("payment-signature");
      if (isSimulatedPaymentRequest(body, paymentHeader)) {
        const sanitized =
          body && typeof body === "object"
            ? (({ fee_paid: _fp, feePaid: _fP, ...rest }) => rest)(
                body as Record<string, unknown>,
              )
            : body;
        return evaluateBody(sanitized);
      }
    } catch {
      // Fall back to paidPost
    }
  }

  return populatePaymentRequiredBody(await paidPost(rewriteRequestToPublicOrigin(req)));
}
