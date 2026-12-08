import { NextResponse } from "next/server";
import serverManifest from "../../../server.json";

export function GET() {
  return NextResponse.json(serverManifest, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
