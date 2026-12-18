import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildAgentsJson,
  buildAgentsTxt,
  buildCatalogEntry,
  buildFundingDocument,
  buildWellKnownX402,
  usdcAssetForNetwork,
} from "./x402-catalog.ts";
import { buildOpenApiDocument, buildLlmsTxt } from "./openapi.ts";
import { X402_NETWORK, X402_PAY_TO } from "./swarm-route-config.ts";

const ORIGIN = "https://x402-crediting-swarm.vercel.app";

describe("x402 v2 discovery & catalog builders", () => {
  it("buildCatalogEntry emits spec-conformant x402 v2 accepts with atomic amount and USDC asset", () => {
    const entry = buildCatalogEntry(`${ORIGIN}/api/swarm`);
    assert.equal(entry.x402Version, 2);
    assert.equal(entry.resource, `${ORIGIN}/api/swarm`);
    assert.equal(entry.accepts.length, 1);

    const accept = entry.accepts[0];
    assert.equal(accept.scheme, "exact");
    assert.equal(accept.network, X402_NETWORK);
    assert.equal(accept.amount, "50000");
    assert.equal(accept.asset, usdcAssetForNetwork(X402_NETWORK));
    assert.equal(accept.payTo, X402_PAY_TO);
    assert.equal(accept.maxTimeoutSeconds, 300);
    assert.deepEqual(accept.extra, { name: "USD Coin", version: "2" });
    assert.equal("price" in accept, false);
  });

  it("buildFundingDocument includes USDC contract address, chainId, payToRaw, and explorer", () => {
    const doc = buildFundingDocument(ORIGIN);
    assert.equal(doc.asset, usdcAssetForNetwork(X402_NETWORK));
    assert.match(doc.asset, /^0x[0-9a-fA-F]{40}$/);
    assert.equal(doc.assetSymbol, "USDC");
    assert.equal(doc.payToRaw, X402_PAY_TO);
    assert.equal(doc.atomicAmount, "50000");
    assert.ok(doc.chainId === 8453 || doc.chainId === 84532);
    assert.ok(doc.explorer.includes(X402_PAY_TO));
    assert.equal(doc.discovery.agentsJson, `${ORIGIN}/.well-known/agents.json`);
    assert.equal(doc.discovery.agentsTxt, `${ORIGIN}/agents.txt`);
  });

  it("buildWellKnownX402 exposes enriched discovery fields alongside x402 v2 items", () => {
    const doc = buildWellKnownX402(ORIGIN, "https://facilitator.payai.network");
    assert.equal(doc.x402Version, 2);
    assert.equal(doc.service, "x402-crediting-swarm");
    assert.equal(doc.network, X402_NETWORK);
    assert.equal(doc.asset, usdcAssetForNetwork(X402_NETWORK));
    assert.equal(doc.payment_header, "PAYMENT-SIGNATURE");
    assert.equal(doc.challenge_header, "PAYMENT-REQUIRED");
    assert.equal(doc.receipt_header, "PAYMENT-RESPONSE");
    assert.equal(doc.discovery.agents_json, `${ORIGIN}/.well-known/agents.json`);
    assert.equal(doc.discovery.agents_txt, `${ORIGIN}/agents.txt`);
    assert.equal(doc.items[0].accepts[0].amount, "50000");
    assert.equal(doc.items[0].accepts[0].asset, usdcAssetForNetwork(X402_NETWORK));
    assert.ok(doc.resource_details.length >= 4);
  });

  it("buildAgentsJson and buildAgentsTxt match fleet discovery conventions", () => {
    const agents = buildAgentsJson(ORIGIN);
    assert.equal(agents.agents.length, 1);
    assert.equal(agents.agents[0].id, "x402-crediting-swarm");
    assert.equal(agents.agents[0].mcp, `${ORIGIN}/mcp`);
    assert.equal(agents.asset, usdcAssetForNetwork(X402_NETWORK));

    const txt = buildAgentsTxt(ORIGIN);
    assert.ok(txt.includes("User-agent: *"));
    assert.ok(txt.includes(`Agent-Card: ${ORIGIN}/.well-known/agent-card.json`));
    assert.ok(txt.includes(`Payment-Asset: ${usdcAssetForNetwork(X402_NETWORK)}`));
    assert.ok(txt.includes("Evaluation-Atomic-Amount: 50000"));
  });

  it("buildOpenApiDocument aligns x-payment-info and Catalog schema with atomic USDC", () => {
    const spec = buildOpenApiDocument(ORIGIN);
    const paymentInfo = spec.paths["/api/swarm"].post["x-payment-info"];
    assert.equal(paymentInfo.atomicAmount, "50000");
    assert.equal(paymentInfo.asset, usdcAssetForNetwork(X402_NETWORK));
    assert.equal(paymentInfo.network, X402_NETWORK);
    assert.equal(paymentInfo.payTo, X402_PAY_TO);

    const acceptsProps = spec.components.schemas.X402AcceptsEntry.properties;
    assert.ok("amount" in acceptsProps);
    assert.ok("asset" in acceptsProps);
    assert.ok("maxTimeoutSeconds" in acceptsProps);

    const llms = buildLlmsTxt(ORIGIN);
    assert.ok(llms.includes(`${ORIGIN}/.well-known/agents.json`));
    assert.ok(llms.includes(`${ORIGIN}/agents.txt`));
  });
});
