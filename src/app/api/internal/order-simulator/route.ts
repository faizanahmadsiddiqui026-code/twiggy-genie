import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/auth/server";
import { HttpError } from "@/lib/errors";
import { simulatorBodySchema } from "@/lib/validation/order";
import { processOrderSimulation } from "@/services/order-simulator.service";

function extractCronSecret(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  const headerSecret = request.headers.get("x-cron-secret");
  return headerSecret?.trim() || null;
}

function verifyCronAuthorization(request: NextRequest): void {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret) {
    throw new HttpError("CRON_SECRET is not configured on the server.", 503, {
      code: "CRON_SECRET_MISSING",
    });
  }

  const provided = extractCronSecret(request);
  if (!provided) {
    throw new HttpError("Unauthorized.", 401, { code: "UNAUTHORIZED" });
  }

  const expectedBuf = Buffer.from(configuredSecret, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (
    expectedBuf.length !== providedBuf.length ||
    !timingSafeEqual(expectedBuf, providedBuf)
  ) {
    throw new HttpError("Unauthorized.", 401, { code: "UNAUTHORIZED" });
  }
}

async function handleSimulationRequest(
  request: NextRequest,
): Promise<NextResponse> {
  try {
    verifyCronAuthorization(request);

    let limit = 25;
    if (request.method === "POST") {
      const text = await request.text();
      if (text.trim().length > 0) {
        const parsedBody: unknown = JSON.parse(text);
        const validated = simulatorBodySchema.parse(parsedBody);
        limit = validated.limit;
      }
    }

    const summary = await processOrderSimulation({ limit });

    return NextResponse.json(summary, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return handleSimulationRequest(request);
}

// Vercel Cron invokes configured cron paths via HTTP GET with Authorization: Bearer <CRON_SECRET>
export async function GET(request: NextRequest): Promise<NextResponse> {
  return handleSimulationRequest(request);
}
