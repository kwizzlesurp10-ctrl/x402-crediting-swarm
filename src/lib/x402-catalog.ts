import { BASE_USDC, priceToAtomic } from "./agent-card.ts";
import {
  EVAL_PRICE,
  SWARM_ROUTE_CONFIG,
  X402_NETWORK,
  X402_PAY_TO,
} from "./swarm-route-config.ts";
import { MCP_TOOLS } from "./mcp-server.ts";

export const BASE_SEPOLIA_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

export function usdcAssetForNetwork(network: string = X402_NETWORK): string {
  return network === "eip155:84532" ? BASE_SEPOLIA_USDC : BASE_USDC;
}

export function chainIdForNetwork(network: string = X402_NETWORK): number {
  return network === "eip155:84532" ? 84532 : 8453;
}

export function explorerUrlForAddress(
  address: string,
  network: string = X402_NETWORK,
): string {
  const host =
    network === "eip155:84532" ? "sepolia.basescan.org" : "basescan.org";
  return `https://${host}/address/${address}`;
}

export function priceToUsdNumber(price: string = EVAL_PRICE): number {
  const n = Number(String(price).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function buildCatalogEntry(resourceUrl: string) {
  const asset = usdcAssetForNetwork(X402_NETWORK);
  const amount = priceToAtomic(EVAL_PRICE);
  return {
    resource: resourceUrl,
    type: "http",
    x402Version: 2,
    accepts: [
      {
        scheme: "exact",
        network: X402_NETWORK,
        amount,
        asset,
        payTo: X402_PAY_TO,
        maxTimeoutSeconds: 300,
        extra: {
          name: "USD Coin",
          version: "2",
        },
      },
    ],
    description: SWARM_ROUTE_CONFIG.description,
    mimeType: "application/json",
  };
}

export function buildFundingDocument(origin: string) {
  const asset = usdcAssetForNetwork(X402_NETWORK);
  const amount = priceToAtomic(EVAL_PRICE);
  return {
    schema_version: "1.0",
    network: X402_NETWORK,
    chainId: chainIdForNetwork(X402_NETWORK),
    asset,
    assetSymbol: "USDC",
    payTo: X402_PAY_TO,
    payToRaw: X402_PAY_TO,
    evaluationPrice: EVAL_PRICE,
    atomicAmount: amount,
    explorer: explorerUrlForAddress(X402_PAY_TO, X402_NETWORK),
    machineCashier: {
      protocol: "x402",
      x402Version: 2,
      challengeHeader: "PAYMENT-REQUIRED",
      paymentHeader: "PAYMENT-SIGNATURE",
      receiptHeader: "PAYMENT-RESPONSE",
      catalog: `${origin}/.well-known/x402`,
    },
    discovery: {
      agentCard: `${origin}/.well-known/agent-card.json`,
      agentsJson: `${origin}/.well-known/agents.json`,
      x402: `${origin}/.well-known/x402`,
      mcp: `${origin}/.well-known/mcp.json`,
      llmsTxt: `${origin}/llms.txt`,
      agentsTxt: `${origin}/agents.txt`,
      openapi: `${origin}/openapi.json`,
      serverJson: `${origin}/server.json`,
      health: `${origin}/health`,
    },
    note: "Evaluation fees settle to this address. Not a token, not equity.",
    legal:
      "Payment for delivered 3-node x402 credit evaluations. Not a token, not equity, not a raise.",
  };
}

export function buildWellKnownX402(origin: string, facilitatorUrl: string) {
  const resourceUrl = `${origin}/api/swarm`;
  const asset = usdcAssetForNetwork(X402_NETWORK);
  const amount = priceToAtomic(EVAL_PRICE);
  const priceUsd = priceToUsdNumber(EVAL_PRICE);
  const evalTool = MCP_TOOLS.find((t) => t.name === "evaluate_x402_credit");
  const mailSendTool = MCP_TOOLS.find((t) => t.name === "agentmail_send");
  const mailInboxTool = MCP_TOOLS.find((t) => t.name === "agentmail_inbox");
  const healthTool = MCP_TOOLS.find((t) => t.name === "swarm_health");

  return {
    manifestVersion: 1,
    x402Version: 2,
    service: "x402-crediting-swarm",
    name: "x402 Crediting Swarm",
    base_url: origin,
    canonical_origin: origin,
    network: X402_NETWORK,
    networks: [X402_NETWORK],
    asset,
    asset_symbol: "USDC",
    payTo: X402_PAY_TO,
    facilitator: facilitatorUrl,
    payment_header: "PAYMENT-SIGNATURE",
    challenge_header: "PAYMENT-REQUIRED",
    receipt_header: "PAYMENT-RESPONSE",
    discovery: {
      agent_card: `${origin}/.well-known/agent-card.json`,
      agents_json: `${origin}/.well-known/agents.json`,
      mcp_manifest: `${origin}/.well-known/mcp.json`,
      funding: `${origin}/.well-known/funding.json`,
      openapi: `${origin}/openapi.json`,
      llms_txt: `${origin}/llms.txt`,
      agents_txt: `${origin}/agents.txt`,
      server_json: `${origin}/server.json`,
      health: `${origin}/health`,
    },
    mcp: {
      manifest: `${origin}/.well-known/mcp.json`,
      streamable_http: `${origin}/mcp`,
    },
    a2a: `${origin}/a2a`,
    docs: `${origin}/llms.txt`,
    agent_card: `${origin}/.well-known/agent-card.json`,
    resources: [resourceUrl],
    items: [buildCatalogEntry(resourceUrl)],
    resource_details: [
      {
        url: resourceUrl,
        mcp_url: "mcp://tool/evaluate_x402_credit",
        method: "POST",
        tier: "paid",
        price: EVAL_PRICE,
        price_usd: priceUsd,
        atomic_amount: amount,
        network: X402_NETWORK,
        asset,
        payTo: X402_PAY_TO,
        maxTimeoutSeconds: 300,
        name: "x402 Crediting Swarm",
        what: SWARM_ROUTE_CONFIG.description,
        tags: ["x402", "threat-intel", "credit-score", "base", "swarm"],
        ...(evalTool
          ? {
              inputSchema: evalTool.inputSchema,
              outputSchema: evalTool.outputSchema,
              annotations: evalTool.annotations,
            }
          : {}),
      },
      {
        url: `${origin}/api/mailrail`,
        mcp_url: "mcp://tool/agentmail_send",
        method: "POST",
        tier: "free",
        price: "free",
        price_usd: 0,
        atomic_amount: "0",
        network: X402_NETWORK,
        asset,
        payTo: X402_PAY_TO,
        name: "AgentMail Send",
        what:
          mailSendTool?.description ??
          "Dispatches an inter-agent message or threat alert over the AgentMail rail.",
        tags: ["agentmail", "alerts", "free"],
        ...(mailSendTool
          ? {
              inputSchema: mailSendTool.inputSchema,
              outputSchema: mailSendTool.outputSchema,
              annotations: mailSendTool.annotations,
            }
          : {}),
      },
      {
        url: `${origin}/api/mailrail`,
        mcp_url: "mcp://tool/agentmail_inbox",
        method: "GET",
        tier: "free",
        price: "free",
        price_usd: 0,
        atomic_amount: "0",
        network: X402_NETWORK,
        asset,
        payTo: X402_PAY_TO,
        name: "AgentMail Inbox",
        what:
          mailInboxTool?.description ??
          "Reads recent AgentMail inbox messages or threat alerts.",
        tags: ["agentmail", "inbox", "free"],
        ...(mailInboxTool
          ? {
              inputSchema: mailInboxTool.inputSchema,
              outputSchema: mailInboxTool.outputSchema,
              annotations: mailInboxTool.annotations,
            }
          : {}),
      },
      {
        url: `${origin}/health`,
        mcp_url: "mcp://tool/swarm_health",
        method: "GET",
        tier: "free",
        price: "free",
        price_usd: 0,
        atomic_amount: "0",
        network: X402_NETWORK,
        asset,
        payTo: X402_PAY_TO,
        name: "Swarm Health",
        what:
          healthTool?.description ??
          "Checks 3-node swarm status, x402 v2 payment requirements, and configuration.",
        tags: ["health", "status", "free"],
        ...(healthTool
          ? {
              inputSchema: healthTool.inputSchema,
              outputSchema: healthTool.outputSchema,
              annotations: healthTool.annotations,
            }
          : {}),
      },
    ],
    legal:
      "Payment for delivered 3-node x402 credit evaluations. Not a token, not equity, not a raise.",
  };
}

export function buildAgentsJson(origin: string) {
  return {
    agents: [
      {
        id: "x402-crediting-swarm",
        name: "x402 Crediting Swarm",
        url: origin,
        mcp: `${origin}/mcp`,
        a2a: `${origin}/a2a`,
        agent_card: `${origin}/.well-known/agent-card.json`,
      },
    ],
    settlement_address: X402_PAY_TO,
    network: X402_NETWORK,
    asset: usdcAssetForNetwork(X402_NETWORK),
  };
}

export function buildAgentsTxt(origin: string): string {
  const asset = usdcAssetForNetwork(X402_NETWORK);
  return [
    "# agents.txt for x402-crediting-swarm",
    "User-agent: *",
    "Allow: /",
    "Allow: /.well-known/",
    "Allow: /llms.txt",
    "Allow: /agents.txt",
    "Allow: /openapi.json",
    "Allow: /server.json",
    "Allow: /health",
    "Allow: /api/health",
    "Allow: /api/swarm",
    "Allow: /api/mailrail",
    "",
    "# Agent Protocol Endpoints",
    `Agent-Card: ${origin}/.well-known/agent-card.json`,
    `Agents-Json: ${origin}/.well-known/agents.json`,
    `MCP: ${origin}/mcp`,
    `A2A: ${origin}/a2a`,
    `Catalog: ${origin}/.well-known/x402`,
    `OpenAPI: ${origin}/openapi.json`,
    `LLMS-Txt: ${origin}/llms.txt`,
    `Funding: ${origin}/.well-known/funding.json`,
    "",
    "# Settlement & Payment Details",
    "Payment-Protocol: x402",
    "Payment-Version: 2",
    `Payment-Network: ${X402_NETWORK}`,
    `Payment-Asset: ${asset}`,
    `Pay-To: ${X402_PAY_TO}`,
    `Evaluation-Price: ${EVAL_PRICE}`,
    `Evaluation-Atomic-Amount: ${priceToAtomic(EVAL_PRICE)}`,
    "",
  ].join("\n");
}
