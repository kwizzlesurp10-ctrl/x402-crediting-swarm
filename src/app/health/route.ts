import { NextRequest, NextResponse } from "next/server";
import { buildHealthPayload } from "@/lib/mcp-server";
import { publicOrigin } from "@/lib/public-origin";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return NextResponse.json(buildHealthPayload(publicOrigin(req)), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    },
  });
}
