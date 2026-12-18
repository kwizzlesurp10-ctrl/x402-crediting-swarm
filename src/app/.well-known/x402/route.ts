import { NextRequest, NextResponse } from "next/server";
import { X402_FACILITATOR_URL } from "@/lib/x402";
import { publicOrigin } from "@/lib/public-origin";
import { buildWellKnownX402 } from "@/lib/x402-catalog";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  return NextResponse.json(buildWellKnownX402(origin, X402_FACILITATOR_URL), {
    headers: {
      "Cache-Control": "public, max-age=60",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
