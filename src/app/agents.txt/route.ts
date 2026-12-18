import { NextRequest } from "next/server";
import { publicOrigin } from "@/lib/public-origin";
import { buildAgentsTxt } from "@/lib/x402-catalog";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return new Response(buildAgentsTxt(publicOrigin(req)), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
