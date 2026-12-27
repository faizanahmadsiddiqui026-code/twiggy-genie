import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { config as loadEnv } from "dotenv";
import { NextRequest } from "next/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { POST as cartAddPost } from "../src/app/api/cart/items/route";
import { POST as evalTokenPost } from "../src/app/api/eval/token/route";
import { POST as cronPost } from "../src/app/api/internal/order-simulator/route";
import {
  DELETE as mcpDelete,
  GET as mcpGet,
  POST as mcpPost,
} from "../src/app/mcp/route";
import { GET as orderEventsGet } from "../src/app/api/orders/[id]/events/route";
import { GET as orderByIdGet } from "../src/app/api/orders/[id]/route";
import { POST as orderCancelPost } from "../src/app/api/orders/[id]/cancel/route";
import { POST as orderPreviewPost } from "../src/app/api/orders/preview/route";
import { POST as ordersPost } from "../src/app/api/orders/route";
import { hashApiToken } from "../src/lib/auth/tokens";
import { isValidOrderStatusTransition } from "../src/lib/order-status";
import { prisma } from "../src/lib/prisma";
import {
  getNextOrderStatus,
  getStatusTransitionDelay,
  processSingleOrder,
} from "../src/services/order-simulator.service";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const SUFFIX = `${Date.now().toString(36)}`;
const TEST_RESTAURANT_ID = `RTST_SIM_${SUFFIX}`;
const TEST_DISH_ID = `DTST_SIM_${SUFFIX}`;

const createdUserIds = new Set<string>();

function makeRequest(
  url: string,
  method = "GET",
  body?: unknown,
  headers?: Record<string, string>,
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function createPlacedOrder(city = "Bengaluru"): Promise<{
  token: string;
  userId: string;
  orderId: string;
}> {
  const tokenRes = await evalTokenPost(
    makeRequest("http://localhost:3000/api/eval/token", "POST", {
      diet: "veg",
      allergens: [],
      city,
      budget: 1000,
    }),
  );
  assert.equal(tokenRes.status, 200);
  const { token } = (await tokenRes.json()) as { token: string };

  const tokenRow = await prisma.apiToken.findUnique({
    where: { tokenHash: hashApiToken(token) },
    select: { userId: true },
  });
  assert.ok(tokenRow);
  createdUserIds.add(tokenRow.userId);

  const addRes = await cartAddPost(
    makeRequest(
      "http://localhost:3000/api/cart/items",
      "POST",
      { dishId: TEST_DISH_ID, quantity: 1 },
      { authorization: `Bearer ${token}` },
    ),
  );
  assert.equal(addRes.status, 200);

  const previewRes = await orderPreviewPost(
    makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
      authorization: `Bearer ${token}`,
    }),
  );
  assert.equal(previewRes.status, 200);
  const { preview } = (await previewRes.json()) as {
    preview: { confirmationId: string };
  };

  const placeRes = await ordersPost(
    makeRequest(
      "http://localhost:3000/api/orders",
      "POST",
      { confirmationId: preview.confirmationId },
      { authorization: `Bearer ${token}` },
    ),
  );
  assert.equal(placeRes.status, 201);
  const { order } = (await placeRes.json()) as { order: { id: string } };

  return { token, userId: tokenRow.userId, orderId: order.id };
}

before(async () => {
  if (!process.env.CRON_SECRET) {
    process.env.CRON_SECRET = "test-cron-secret-phase7";
  }

  await prisma.restaurant.create({
    data: {
      id: TEST_RESTAURANT_ID,
      name: "Test Kitchen Simulator",
      city: "Bengaluru",
      cuisine: "South Indian",
      description: "Isolated test restaurant for Phase 7 simulator.",
      latitude: 13.04221,
      longitude: 77.61355,
      rating: 4.6,
      openHours: "09:00-23:00",
      isOpen: true,
      priceBand: 2,
    },
  });

  await prisma.dish.create({
    data: {
      id: TEST_DISH_ID,
      restaurantId: TEST_RESTAURANT_ID,
      name: "Simulator Masala Dosa",
      vegType: "veg",
      jainFriendly: true,
      spiceLevel: 2,
      allergens: [],
      price: 250,
      prepMinutes: 15,
      rating: 4.5,
    },
  });
});

after(async () => {
  if (createdUserIds.size > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: [...createdUserIds] } },
    });
  }
  await prisma.dish.deleteMany({
    where: { restaurantId: TEST_RESTAURANT_ID },
  });
  await prisma.restaurant.deleteMany({
    where: { id: TEST_RESTAURANT_ID },
  });
  await prisma.$disconnect();
});

describe("Phase 7 Order Status Simulator & Live Tracking", () => {
  it("validates status lifecycle helpers (no backward or skipped transitions)", () => {
    assert.equal(getNextOrderStatus("PLACED"), "ACCEPTED");
    assert.equal(getNextOrderStatus("ACCEPTED"), "PREPARING");
    assert.equal(getNextOrderStatus("PREPARING"), "OUT_FOR_DELIVERY");
    assert.equal(getNextOrderStatus("OUT_FOR_DELIVERY"), "DELIVERED");
    assert.equal(getNextOrderStatus("DELIVERED"), null);
    assert.equal(getNextOrderStatus("CANCELLED"), null);

    assert.equal(getStatusTransitionDelay("PLACED"), 15_000);
    assert.equal(getStatusTransitionDelay("ACCEPTED"), 20_000);
    assert.equal(getStatusTransitionDelay("PREPARING"), 45_000);
    assert.equal(getStatusTransitionDelay("OUT_FOR_DELIVERY"), 60_000);
    assert.equal(getStatusTransitionDelay("DELIVERED"), null);
    assert.equal(getStatusTransitionDelay("CANCELLED"), null);

    assert.equal(isValidOrderStatusTransition("ACCEPTED", "PLACED"), false);
    assert.equal(isValidOrderStatusTransition("PLACED", "PREPARING"), false);
    assert.equal(isValidOrderStatusTransition("PLACED", "DELIVERED"), false);
    assert.equal(isValidOrderStatusTransition("DELIVERED", "CANCELLED"), false);
    assert.equal(isValidOrderStatusTransition("CANCELLED", "ACCEPTED"), false);
  });

  it("records initial PLACED history, respects timestamps, progresses step-by-step to DELIVERED without skipping or duplicating, and stops at terminal DELIVERED", async () => {
    const { token, orderId } = await createPlacedOrder();

    // Initial PLACED history entry recorded
    const initialDetail = await orderByIdGet(
      makeRequest(`http://localhost:3000/api/orders/${orderId}`, "GET", undefined, {
        authorization: `Bearer ${token}`,
      }),
      { params: Promise.resolve({ id: orderId }) },
    );
    assert.equal(initialDetail.status, 200);
    const initialBody = (await initialDetail.json()) as {
      order: {
        status: string;
        statusChangedAt: string;
        statusHistory: { previousStatus: string | null; newStatus: string }[];
      };
    };
    assert.equal(initialBody.order.status, "PLACED");
    assert.equal(initialBody.order.statusHistory.length, 1);
    assert.equal(initialBody.order.statusHistory[0]?.previousStatus, null);
    assert.equal(initialBody.order.statusHistory[0]?.newStatus, "PLACED");

    const t0 = new Date(initialBody.order.statusChangedAt).getTime();

    // Before 15s delay: must be skipped
    const tooEarly = await processSingleOrder(orderId, {
      now: new Date(t0 + 10_000),
    });
    assert.equal(tooEarly.status, "skipped");
    if (tooEarly.status === "skipped") {
      assert.equal(tooEarly.reason, "not_eligible_yet");
    }

    // Even if elapsed time is huge (e.g. +500s), simulator advances only ONE step (PLACED -> ACCEPTED)
    const step1 = await processSingleOrder(orderId, {
      now: new Date(t0 + 500_000),
    });
    assert.equal(step1.status, "advanced");
    if (step1.status === "advanced") {
      assert.equal(step1.transition.previousStatus, "PLACED");
      assert.equal(step1.transition.newStatus, "ACCEPTED");
    }

    // Immediate re-invocation at same timestamp is idempotent (skipped)
    const idempotentCheck = await processSingleOrder(orderId, {
      now: new Date(t0 + 500_000),
    });
    assert.equal(idempotentCheck.status, "skipped");

    // ACCEPTED -> PREPARING (after +20s)
    const step2 = await processSingleOrder(orderId, {
      now: new Date(t0 + 520_000),
    });
    assert.equal(step2.status, "advanced");
    if (step2.status === "advanced") {
      assert.equal(step2.transition.newStatus, "PREPARING");
    }

    // PREPARING -> OUT_FOR_DELIVERY (after +45s)
    const step3 = await processSingleOrder(orderId, {
      now: new Date(t0 + 565_000),
    });
    assert.equal(step3.status, "advanced");
    if (step3.status === "advanced") {
      assert.equal(step3.transition.newStatus, "OUT_FOR_DELIVERY");
    }

    // OUT_FOR_DELIVERY -> DELIVERED (after +60s)
    const step4 = await processSingleOrder(orderId, {
      now: new Date(t0 + 625_000),
    });
    assert.equal(step4.status, "advanced");
    if (step4.status === "advanced") {
      assert.equal(step4.transition.newStatus, "DELIVERED");
    }

    // Terminal DELIVERED cannot progress further
    const afterDelivered = await processSingleOrder(orderId, {
      now: new Date(t0 + 999_000),
    });
    assert.equal(afterDelivered.status, "skipped");
    if (afterDelivered.status === "skipped") {
      assert.equal(afterDelivered.reason, "terminal_status");
    }

    const finalHistory = await prisma.orderStatusHistory.findMany({
      where: { orderId },
      orderBy: { createdAt: "asc" },
    });
    assert.deepEqual(
      finalHistory.map((h) => [h.previousStatus, h.newStatus]),
      [
        [null, "PLACED"],
        ["PLACED", "ACCEPTED"],
        ["ACCEPTED", "PREPARING"],
        ["PREPARING", "OUT_FOR_DELIVERY"],
        ["OUT_FOR_DELIVERY", "DELIVERED"],
      ],
    );
  });

  it("handles concurrent simulator execution without duplicate transitions or duplicate history entries", async () => {
    const { orderId } = await createPlacedOrder();
    const futureNow = new Date(Date.now() + 60_000);

    const [a, b] = await Promise.all([
      processSingleOrder(orderId, { now: futureNow }),
      processSingleOrder(orderId, { now: futureNow }),
    ]);

    const outcomes = [a.status, b.status].sort();
    assert.deepEqual(outcomes, ["advanced", "skipped"]);

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    assert.equal(order?.status, "ACCEPTED");

    const historyCount = await prisma.orderStatusHistory.count({
      where: { orderId, newStatus: "ACCEPTED" },
    });
    assert.equal(historyCount, 1);
  });

  it("stops simulator progression on CANCELLED orders and avoids duplicate cancel history", async () => {
    const { token, orderId } = await createPlacedOrder();

    const cancel1 = await orderCancelPost(
      makeRequest(
        `http://localhost:3000/api/orders/${orderId}/cancel`,
        "POST",
        undefined,
        { authorization: `Bearer ${token}` },
      ),
      { params: Promise.resolve({ id: orderId }) },
    );
    assert.equal(cancel1.status, 200);

    const cancel2 = await orderCancelPost(
      makeRequest(
        `http://localhost:3000/api/orders/${orderId}/cancel`,
        "POST",
        undefined,
        { authorization: `Bearer ${token}` },
      ),
      { params: Promise.resolve({ id: orderId }) },
    );
    assert.equal(cancel2.status, 409);

    const simResult = await processSingleOrder(orderId, {
      now: new Date(Date.now() + 600_000),
    });
    assert.equal(simResult.status, "skipped");
    if (simResult.status === "skipped") {
      assert.equal(simResult.reason, "terminal_status");
    }

    const history = await prisma.orderStatusHistory.findMany({
      where: { orderId },
      orderBy: { createdAt: "asc" },
    });
    assert.deepEqual(
      history.map((h) => h.newStatus),
      ["PLACED", "CANCELLED"],
    );
  });

  it("enforces CRON_SECRET on POST /api/internal/order-simulator and is idempotent across repeated requests", async () => {
    const cronSecret = process.env.CRON_SECRET!;

    const missingAuth = await cronPost(
      makeRequest("http://localhost:3000/api/internal/order-simulator", "POST"),
    );
    assert.equal(missingAuth.status, 401);

    const wrongAuth = await cronPost(
      makeRequest(
        "http://localhost:3000/api/internal/order-simulator",
        "POST",
        undefined,
        { authorization: "Bearer wrong-secret" },
      ),
    );
    assert.equal(wrongAuth.status, 401);

    const { orderId } = await createPlacedOrder();
    await prisma.order.update({
      where: { id: orderId },
      data: { statusChangedAt: new Date(Date.now() - 30_000) },
    });

    const firstCron = await cronPost(
      makeRequest(
        "http://localhost:3000/api/internal/order-simulator",
        "POST",
        { limit: 25 },
        { authorization: `Bearer ${cronSecret}` },
      ),
    );
    assert.equal(firstCron.status, 200);
    const firstSummary = (await firstCron.json()) as {
      ordersChecked: number;
      ordersAdvanced: number;
      ordersSkipped: number;
      errors: unknown[];
      advanced: { orderId: string; newStatus: string }[];
    };
    assert.ok(firstSummary.ordersChecked >= 1);
    assert.ok(
      firstSummary.advanced.some(
        (t) => t.orderId === orderId && t.newStatus === "ACCEPTED",
      ),
    );
    assert.equal(firstSummary.errors.length, 0);

    // Immediate repeated cron run must not advance the same order again
    const secondCron = await cronPost(
      makeRequest(
        "http://localhost:3000/api/internal/order-simulator",
        "POST",
        { limit: 25 },
        { authorization: `Bearer ${cronSecret}` },
      ),
    );
    assert.equal(secondCron.status, 200);
    const secondSummary = (await secondCron.json()) as {
      advanced: { orderId: string }[];
    };
    assert.equal(
      secondSummary.advanced.some((t) => t.orderId === orderId),
      false,
    );
  });

  it("enforces authentication and ownership on SSE /api/orders/[id]/events and supports Last-Event-ID", async () => {
    const owner = await createPlacedOrder();
    const otherUser = await createPlacedOrder();

    // Unauthenticated SSE returns 401
    const unauthSse = await orderEventsGet(
      makeRequest(`http://localhost:3000/api/orders/${owner.orderId}/events`),
      { params: Promise.resolve({ id: owner.orderId }) },
    );
    assert.equal(unauthSse.status, 401);

    // Cross-user GET & SSE both return 404
    const crossGet = await orderByIdGet(
      makeRequest(
        `http://localhost:3000/api/orders/${owner.orderId}`,
        "GET",
        undefined,
        { authorization: `Bearer ${otherUser.token}` },
      ),
      { params: Promise.resolve({ id: owner.orderId }) },
    );
    assert.equal(crossGet.status, 404);

    const crossSse = await orderEventsGet(
      makeRequest(
        `http://localhost:3000/api/orders/${owner.orderId}/events`,
        "GET",
        undefined,
        { authorization: `Bearer ${otherUser.token}` },
      ),
      { params: Promise.resolve({ id: owner.orderId }) },
    );
    assert.equal(crossSse.status, 404);

    // Advance owner's order to DELIVERED (terminal) so SSE stream sends initial events and closes cleanly
    await processSingleOrder(owner.orderId, { force: true });
    await processSingleOrder(owner.orderId, { force: true });
    await processSingleOrder(owner.orderId, { force: true });
    await processSingleOrder(owner.orderId, { force: true });

    const abortController = new AbortController();
    const sseRes = await orderEventsGet(
      new NextRequest(
        `http://localhost:3000/api/orders/${owner.orderId}/events`,
        {
          method: "GET",
          headers: { authorization: `Bearer ${owner.token}` },
          signal: abortController.signal,
        },
      ),
      { params: Promise.resolve({ id: owner.orderId }) },
    );
    assert.equal(sseRes.status, 200);
    assert.ok(
      sseRes.headers.get("content-type")?.includes("text/event-stream"),
    );

    const fullSseText = await sseRes.text();
    assert.ok(fullSseText.includes("event: status"));
    assert.ok(fullSseText.includes("event: history"));
    assert.ok(fullSseText.includes("DELIVERED"));

    // Verify Last-Event-ID skips already-delivered history events
    const historyRows = await prisma.orderStatusHistory.findMany({
      where: { orderId: owner.orderId },
      orderBy: { createdAt: "asc" },
    });
    const thirdEventId = historyRows[2]!.id;

    const resumeRes = await orderEventsGet(
      makeRequest(
        `http://localhost:3000/api/orders/${owner.orderId}/events`,
        "GET",
        undefined,
        {
          authorization: `Bearer ${owner.token}`,
          "last-event-id": thirdEventId,
        },
      ),
      { params: Promise.resolve({ id: owner.orderId }) },
    );
    assert.equal(resumeRes.status, 200);
    const resumedText = await resumeRes.text();
    const historyMatches = resumedText.match(/event: history/g) ?? [];
    assert.equal(historyMatches.length, historyRows.length - 3);
  });

  it("calculates and syncs lifecycle transitions via timestamps on track_order and GET /api/orders/[id] even when daily cron has not run", async () => {
    const { token, orderId } = await createPlacedOrder();

    // Age order by 45s from PLACED (15s -> ACCEPTED, +20s -> PREPARING = 35s elapsed; 45s not yet OUT_FOR_DELIVERY)
    const aged45s = new Date(Date.now() - 45_000);
    await prisma.order.update({
      where: { id: orderId },
      data: {
        createdAt: aged45s,
        statusChangedAt: aged45s,
      },
    });
    await prisma.orderStatusHistory.updateMany({
      where: { orderId, newStatus: "PLACED" },
      data: { createdAt: aged45s },
    });

    // Concurrent GET requests should advance cleanly to PREPARING without duplicate history
    const [resA, resB] = await Promise.all([
      orderByIdGet(
        makeRequest(`http://localhost:3000/api/orders/${orderId}`, "GET", undefined, {
          authorization: `Bearer ${token}`,
        }),
        { params: Promise.resolve({ id: orderId }) },
      ),
      orderByIdGet(
        makeRequest(`http://localhost:3000/api/orders/${orderId}`, "GET", undefined, {
          authorization: `Bearer ${token}`,
        }),
        { params: Promise.resolve({ id: orderId }) },
      ),
    ]);
    assert.equal(resA.status, 200);
    assert.equal(resB.status, 200);

    const bodyA = (await resA.json()) as {
      order: {
        status: string;
        statusHistory: { previousStatus: string | null; newStatus: string }[];
      };
    };
    assert.equal(bodyA.order.status, "PREPARING");
    assert.deepEqual(
      bodyA.order.statusHistory.map((h) => [h.previousStatus, h.newStatus]),
      [
        [null, "PLACED"],
        ["PLACED", "ACCEPTED"],
        ["ACCEPTED", "PREPARING"],
      ],
    );

    // Fresh order aged 200s directly to DELIVERED -> invoke MCP track_order with zero cron runs
    const freshOrder = await createPlacedOrder();
    const aged200s = new Date(Date.now() - 200_000);
    await prisma.order.update({
      where: { id: freshOrder.orderId },
      data: { createdAt: aged200s, statusChangedAt: aged200s },
    });
    await prisma.orderStatusHistory.updateMany({
      where: { orderId: freshOrder.orderId, newStatus: "PLACED" },
      data: { createdAt: aged200s },
    });

    const client = new Client({ name: "sim-hobby-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL("http://localhost:3000/mcp"),
      {
        requestInit: { headers: { authorization: `Bearer ${freshOrder.token}` } },
        fetch: async (input, init) => {
          const url = typeof input === "string" ? input : input.toString();
          const { signal, ...rest } = init ?? {};
          const req = new NextRequest(url, signal ? { ...rest, signal } : rest);
          const method = req.method.toUpperCase();
          if (method === "POST") return mcpPost(req);
          if (method === "GET") return mcpGet(req);
          if (method === "DELETE") return mcpDelete(req);
          return new Response("Method Not Allowed", { status: 405 });
        },
      },
    );

    await client.connect(transport);
    try {
      const tracked = await client.callTool({
        name: "track_order",
        arguments: { orderId: freshOrder.orderId },
      });
      assert.equal(tracked.isError ?? false, false);
      const structured = tracked.structuredContent as {
        currentStatus: string;
        statusHistory: { newStatus: string }[];
      };
      assert.equal(structured.currentStatus, "DELIVERED");
      assert.deepEqual(
        structured.statusHistory.map((h) => h.newStatus),
        ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"],
      );
    } finally {
      await Promise.allSettled([transport.close(), client.close()]);
    }
  });
});
