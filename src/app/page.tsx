import { EVAL_PRICE, X402_NETWORK, X402_PAY_TO } from "@/lib/x402";
import { simulatedPaymentsAllowed } from "@/lib/simulated-payment";
import { HomeClient } from "./home-client";

export const dynamic = "force-dynamic";

export default function Home() {
  const simulatedAllowed = simulatedPaymentsAllowed({
    allow: process.env.X402_ALLOW_SIMULATED_PAYMENTS,
    vercelEnv: process.env.VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
  });

  return (
    <HomeClient
      x402PayTo={X402_PAY_TO}
      x402Network={X402_NETWORK}
      evalPrice={EVAL_PRICE}
      simulatedAllowed={simulatedAllowed}
    />
  );
}
