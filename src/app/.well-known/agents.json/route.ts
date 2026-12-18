import { NextRequest, NextResponse } from "next/server";
import { publicOrigin } from "@/lib/public-origin";
import { buildAgentsJson } from "@/lib/x402-catalog";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return NextResponse.json(buildAgentsJson(publicOrigin(req)), {
    headers: {
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
