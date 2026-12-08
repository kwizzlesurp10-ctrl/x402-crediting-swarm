import { NextRequest, NextResponse } from "next/server";
import { catalogEntry } from "@/lib/x402";
import { publicOrigin } from "@/lib/public-origin";

export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  const resourceUrl = `${origin}/api/swarm`;
  return NextResponse.json(
    {
      service: "x402-crediting-swarm",
      base_url: origin,
      x402Version: 2,
      items: [catalogEntry(resourceUrl)],
    },
    {
      headers: {
        "Cache-Control": "public, max-age=60",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}
