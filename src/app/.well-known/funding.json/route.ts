import { NextRequest, NextResponse } from "next/server";
import { publicOrigin } from "@/lib/public-origin";
import { buildFundingDocument } from "@/lib/x402-catalog";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return NextResponse.json(buildFundingDocument(publicOrigin(req)), {
    headers: {
      "Cache-Control": "public, max-age=60",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
