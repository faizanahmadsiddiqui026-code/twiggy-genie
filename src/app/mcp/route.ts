import type { NextRequest } from "next/server";
import { handleMcpHttpRequest } from "@/mcp/transport";

export async function POST(request: NextRequest): Promise<Response> {
  return handleMcpHttpRequest(request);
}

export async function GET(request: NextRequest): Promise<Response> {
  return handleMcpHttpRequest(request);
}

export async function DELETE(request: NextRequest): Promise<Response> {
  return handleMcpHttpRequest(request);
}
