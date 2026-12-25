import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { config as loadEnv } from "dotenv";
import { NextRequest } from "next/server";
import { POST as cartAddPost } from "../src/app/api/cart/items/route";
import { PATCH as cartItemPatch } from "../src/app/api/cart/items/[id]/route";
import { POST as evalTokenPost } from "../src/app/api/eval/token/route";
import { POST as ackHighValuePost } from "../src/app/api/orders/acknowledge-high-value/route";
import { POST as orderPreviewPost } from "../src/app/api/orders/preview/route";
import {
  GET as ordersGet,
  POST as ordersPost,
} from "../src/app/api/orders/route";
import { GET as orderByIdGet } from "../src/app/api/orders/[id]/route";
import { POST as orderCancelPost } from "../src/app/api/orders/[id]/cancel/route";
import { PUT as profilePut } from "../src/app/api/profile/route";
import { hashApiToken } from "../src/lib/auth/tokens";
import { prisma } from "../src/lib/prisma";
import { hashConfirmationId } from "../src/services/order-confirmation.service";
import {
  canCancelOrder,
  isValidOrderStatusTransition,
} from "../src/services/order.service";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const SUFFIX = `${Date.now().toString(36)}`;
const TEST_RESTAURANT_ID = `RTST_${SUFFIX}`;
const DISH_500_ID = `DTST_500_${SUFFIX}`;
const DISH_1000_ID = `DTST_1000_${SUFFIX}`;
const DISH_1_ID = `DTST_1_${SUFFIX}`;
const DISH_NONVEG_ID = `DTST_NV_${SUFFIX}`;
const DISH_PEANUT_ID = `DTST_PN_${SUFFIX}`;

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

async function createTestUser(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget?: number;
  coordinates?: { latitude: number; longitude: number };
}): Promise<{ token: string; userId: string }> {
  const res = await evalTokenPost(
    makeRequest("http://localhost:3000/api/eval/token", "POST", profile),
  );
  assert.equal(res.status, 200);
  const { token } = (await res.json()) as { token: string };

  const tokenRow = await prisma.apiToken.findUnique({
    where: { tokenHash: hashApiToken(token) },
    select: { userId: true },
  });
  assert.ok(tokenRow);
  createdUserIds.add(tokenRow.userId);

  if (profile.coordinates) {
    await prisma.user.update({
      where: { id: tokenRow.userId },
      data: {
        latitude: profile.coordinates.latitude,
        longitude: profile.coordinates.longitude,
      },
    });
  }

  return { token, userId: tokenRow.userId };
}

async function addDishToCart(
  token: string,
  dishId: string,
  quantity: number,
): Promise<{
  cartId: string;
  itemId: string;
}> {
  const res = await cartAddPost(
    makeRequest(
      "http://localhost:3000/api/cart/items",
      "POST",
      { dishId, quantity },
      { authorization: `Bearer ${token}` },
    ),
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    cart: { id: string; items: { id: string; dishId: string }[] };
  };
  const item = body.cart.items.find((i) => i.dishId === dishId);
  assert.ok(item);
  return { cartId: body.cart.id, itemId: item.id };
}

before(async () => {
  await prisma.restaurant.create({
    data: {
      id: TEST_RESTAURANT_ID,
      name: "Test Kitchen Phase 6",
      city: "Bengaluru",
      cuisine: "South Indian",
      description: "Isolated test restaurant for Phase 6.",
      latitude: 13.04221,
      longitude: 77.61355,
      rating: 4.5,
      openHours: "09:00-23:00",
      isOpen: true,
      priceBand: 2,
    },
  });

  await prisma.dish.createMany({
    data: [
      {
        id: DISH_500_ID,
        restaurantId: TEST_RESTAURANT_ID,
        name: "Test Thali 500",
        vegType: "veg",
        jainFriendly: true,
        spiceLevel: 2,
        allergens: [],
        price: 500,
        prepMinutes: 15,
        rating: 4.6,
      },
      {
        id: DISH_1000_ID,
        restaurantId: TEST_RESTAURANT_ID,
        name: "Test Feast 1000",
        vegType: "veg",
        jainFriendly: true,
        spiceLevel: 1,
        allergens: [],
        price: 1000,
        prepMinutes: 20,
        rating: 4.7,
      },
      {
        id: DISH_1_ID,
        restaurantId: TEST_RESTAURANT_ID,
        name: "Test Mint Chutney 1",
        vegType: "veg",
        jainFriendly: true,
        spiceLevel: 1,
        allergens: [],
        price: 1,
        prepMinutes: 5,
        rating: 4.2,
      },
      {
        id: DISH_NONVEG_ID,
        restaurantId: TEST_RESTAURANT_ID,
        name: "Test Chicken Curry",
        vegType: "nonveg",
        jainFriendly: false,
        spiceLevel: 3,
        allergens: [],
        price: 400,
        prepMinutes: 20,
        rating: 4.4,
      },
      {
        id: DISH_PEANUT_ID,
        restaurantId: TEST_RESTAURANT_ID,
        name: "Test Peanut Salad",
        vegType: "veg",
        jainFriendly: true,
        spiceLevel: 1,
        allergens: ["peanut"],
        price: 250,
        prepMinutes: 10,
        rating: 4.3,
      },
    ],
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

describe("Phase 6 Order Management & Secure Checkout", () => {
  describe("Order Status Transitions", () => {
    it("enforces valid status transitions and cancellation rules", () => {
      assert.equal(isValidOrderStatusTransition("PLACED", "ACCEPTED"), true);
      assert.equal(isValidOrderStatusTransition("PLACED", "CANCELLED"), true);
      assert.equal(isValidOrderStatusTransition("ACCEPTED", "CANCELLED"), true);
      assert.equal(isValidOrderStatusTransition("PLACED", "DELIVERED"), false);
      assert.equal(isValidOrderStatusTransition("DELIVERED", "CANCELLED"), false);
      assert.equal(isValidOrderStatusTransition("CANCELLED", "PLACED"), false);

      assert.equal(canCancelOrder("PLACED"), true);
      assert.equal(canCancelOrder("ACCEPTED"), true);
      assert.equal(canCancelOrder("PREPARING"), false);
      assert.equal(canCancelOrder("OUT_FOR_DELIVERY"), false);
      assert.equal(canCancelOrder("DELIVERED"), false);
      assert.equal(canCancelOrder("CANCELLED"), false);
    });
  });

  describe("Order Preview & Eligibility Revalidation", () => {
    it("previews valid cart, rejects empty cart, and recalculates current DB prices", async () => {
      const { token } = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        coordinates: { latitude: 13.05, longitude: 77.62 },
      });

      // Empty cart rejected with 400
      const emptyPreview = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${token}`,
        }),
      );
      assert.equal(emptyPreview.status, 400);

      await addDishToCart(token, DISH_500_ID, 2);

      // Simulate DB price update after item added to cart
      await prisma.dish.update({
        where: { id: DISH_500_ID },
        data: { price: 525 },
      });

      try {
        const previewRes = await orderPreviewPost(
          makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
            authorization: `Bearer ${token}`,
          }),
        );
        assert.equal(previewRes.status, 200);
        const { preview } = (await previewRes.json()) as {
          preview: {
            subtotal: number;
            deliveryCharge: number;
            totalAmount: number;
            requiresHighValueAcknowledgement: boolean;
            confirmationId: string;
            deliveryEta: { available: boolean; etaMinutes: number | null };
            items: { unitPrice: number; quantity: number; lineTotal: number }[];
          };
        };

        assert.equal(preview.items[0]?.unitPrice, 525);
        assert.equal(preview.subtotal, 1050);
        assert.equal(preview.totalAmount, 1050);
        assert.equal(preview.requiresHighValueAcknowledgement, false);
        assert.equal(preview.deliveryEta.available, true);
        assert.ok(preview.confirmationId.length >= 32);

        // Verify SHA-256 hash stored, raw confirmationId NOT stored
        const stored = await prisma.orderConfirmation.findUnique({
          where: { confirmationId: hashConfirmationId(preview.confirmationId) },
        });
        assert.ok(stored);
        assert.notEqual(stored.confirmationId, preview.confirmationId);
      } finally {
        await prisma.dish.update({
          where: { id: DISH_500_ID },
          data: { price: 500 },
        });
      }
    });

    it("rejects preview when restaurant closes or dish becomes ineligible/allergen-unsafe", async () => {
      const { token } = await createTestUser({
        diet: "nonveg",
        allergens: [],
        city: "Bengaluru",
      });

      await addDishToCart(token, DISH_NONVEG_ID, 1);
      await addDishToCart(token, DISH_PEANUT_ID, 1);

      // Restaurant closes
      await prisma.restaurant.update({
        where: { id: TEST_RESTAURANT_ID },
        data: { isOpen: false },
      });
      try {
        const closedPreview = await orderPreviewPost(
          makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
            authorization: `Bearer ${token}`,
          }),
        );
        assert.equal(closedPreview.status, 409);
      } finally {
        await prisma.restaurant.update({
          where: { id: TEST_RESTAURANT_ID },
          data: { isOpen: true },
        });
      }

      // User changes diet to veg -> nonveg dish in cart becomes ineligible
      const dietUpdate = await profilePut(
        makeRequest(
          "http://localhost:3000/api/profile",
          "PUT",
          { diet: "veg" },
          { authorization: `Bearer ${token}` },
        ),
      );
      assert.equal(dietUpdate.status, 200);

      const dietViolationPreview = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${token}`,
        }),
      );
      assert.equal(dietViolationPreview.status, 422);

      // New user adds peanut dish, then declares peanut allergen
      const allergenUser = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
      });
      await addDishToCart(allergenUser.token, DISH_PEANUT_ID, 1);
      await profilePut(
        makeRequest(
          "http://localhost:3000/api/profile",
          "PUT",
          { allergens: ["peanuts"] },
          { authorization: `Bearer ${allergenUser.token}` },
        ),
      );

      const allergenPreview = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${allergenUser.token}`,
        }),
      );
      assert.equal(allergenPreview.status, 422);
    });
  });

  describe("Confirmation Security & Snapshot Invalidation", () => {
    it("enforces expiry, wrong user, invalid confirmation, and invalidation upon cart mutation", async () => {
      const userA = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
      });
      const userB = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
      });

      const { itemId } = await addDishToCart(userA.token, DISH_500_ID, 1);

      const previewRes = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${userA.token}`,
        }),
      );
      assert.equal(previewRes.status, 200);
      const { preview: preview1 } = (await previewRes.json()) as {
        preview: { confirmationId: string };
      };

      // Wrong user cannot place order with User A's confirmation
      const wrongUserOrder = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          { confirmationId: preview1.confirmationId },
          { authorization: `Bearer ${userB.token}` },
        ),
      );
      assert.equal(wrongUserOrder.status, 403);

      // Mutating cart invalidates preview1
      const patchRes = await cartItemPatch(
        makeRequest(
          `http://localhost:3000/api/cart/items/${itemId}`,
          "PATCH",
          { quantity: 2 },
          { authorization: `Bearer ${userA.token}` },
        ),
        { params: Promise.resolve({ id: itemId }) },
      );
      assert.equal(patchRes.status, 200);

      const afterMutationPlace = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          { confirmationId: preview1.confirmationId },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(afterMutationPlace.status, 409);

      // Fresh preview, then expire it manually
      const preview2Res = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${userA.token}`,
        }),
      );
      const { preview: preview2 } = (await preview2Res.json()) as {
        preview: { confirmationId: string };
      };

      await prisma.orderConfirmation.update({
        where: { confirmationId: hashConfirmationId(preview2.confirmationId) },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });

      const expiredPlace = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          { confirmationId: preview2.confirmationId },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(expiredPlace.status, 410);

      // Missing and invalid confirmation IDs
      const missingConf = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          {},
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(missingConf.status, 400);

      const invalidConf = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          { confirmationId: "tg_conf_nonexistent" },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(invalidConf.status, 404);
    });
  });

  describe("High-Value ₹2,000 Confirmation Rule", () => {
    it("allows exactly ₹2,000 without extra ack, requires ack above ₹2,000, and rejects expired high-value previews", async () => {
      // Exact ₹2,000 order (2 x 1000)
      const exactUser = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
      });
      await addDishToCart(exactUser.token, DISH_1000_ID, 2);

      const exactPreviewRes = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${exactUser.token}`,
        }),
      );
      assert.equal(exactPreviewRes.status, 200);
      const { preview: exactPreview } = (await exactPreviewRes.json()) as {
        preview: {
          totalAmount: number;
          requiresHighValueAcknowledgement: boolean;
          confirmationId: string;
        };
      };
      assert.equal(exactPreview.totalAmount, 2000);
      assert.equal(exactPreview.requiresHighValueAcknowledgement, false);

      const exactPlaceRes = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          { confirmationId: exactPreview.confirmationId },
          { authorization: `Bearer ${exactUser.token}` },
        ),
      );
      assert.equal(exactPlaceRes.status, 201);

      // Above ₹2,000 order (2 x 1000 + 1 = 2001)
      const highUser = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
      });
      await addDishToCart(highUser.token, DISH_1000_ID, 2);
      await addDishToCart(highUser.token, DISH_1_ID, 1);

      const highPreviewRes = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${highUser.token}`,
        }),
      );
      assert.equal(highPreviewRes.status, 200);
      const { preview: highPreview } = (await highPreviewRes.json()) as {
        preview: {
          totalAmount: number;
          requiresHighValueAcknowledgement: boolean;
          confirmationId: string;
        };
      };
      assert.equal(highPreview.totalAmount, 2001);
      assert.equal(highPreview.requiresHighValueAcknowledgement, true);

      // Attempting placement without calling acknowledge-high-value (even with spoofed boolean) must fail with 409
      const unackPlace = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          {
            confirmationId: highPreview.confirmationId,
            acknowledgeHighValue: true,
          },
          { authorization: `Bearer ${highUser.token}` },
        ),
      );
      assert.equal(unackPlace.status, 409);

      // Explicit acknowledgement issues final confirmation ID
      const ackRes = await ackHighValuePost(
        makeRequest(
          "http://localhost:3000/api/orders/acknowledge-high-value",
          "POST",
          { confirmationId: highPreview.confirmationId },
          { authorization: `Bearer ${highUser.token}` },
        ),
      );
      assert.equal(ackRes.status, 200);
      const ackBody = (await ackRes.json()) as {
        confirmationId: string;
        highValueAcknowledged: boolean;
        totalAmount: number;
      };
      assert.equal(ackBody.highValueAcknowledged, true);
      assert.equal(ackBody.totalAmount, 2001);
      assert.notEqual(ackBody.confirmationId, highPreview.confirmationId);

      // Placement now succeeds with final confirmation ID
      const highPlace = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          { confirmationId: ackBody.confirmationId },
          { authorization: `Bearer ${highUser.token}` },
        ),
      );
      assert.equal(highPlace.status, 201);

      // Expired high-value preview rejected on acknowledge-high-value
      const expUser = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
      });
      await addDishToCart(expUser.token, DISH_1000_ID, 3);
      const expPrevRes = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${expUser.token}`,
        }),
      );
      const { preview: expPrev } = (await expPrevRes.json()) as {
        preview: { confirmationId: string };
      };
      await prisma.orderConfirmation.update({
        where: { confirmationId: hashConfirmationId(expPrev.confirmationId) },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const expAckRes = await ackHighValuePost(
        makeRequest(
          "http://localhost:3000/api/orders/acknowledge-high-value",
          "POST",
          { confirmationId: expPrev.confirmationId },
          { authorization: `Bearer ${expUser.token}` },
        ),
      );
      assert.equal(expAckRes.status, 410);
    });
  });

  describe("Order Placement, Concurrency, Tracking & Cancellation", () => {
    it("allows only one concurrent placement per confirmation, tracks orders, and enforces cancellation rules", async () => {
      const userA = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        coordinates: { latitude: 13.04221, longitude: 77.61355 },
      });
      const userB = await createTestUser({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
      });

      const { cartId } = await addDishToCart(userA.token, DISH_500_ID, 2);

      const previewRes = await orderPreviewPost(
        makeRequest("http://localhost:3000/api/orders/preview", "POST", undefined, {
          authorization: `Bearer ${userA.token}`,
        }),
      );
      assert.equal(previewRes.status, 200);
      const { preview } = (await previewRes.json()) as {
        preview: { confirmationId: string };
      };

      // Concurrent duplicate placement race test
      const [r1, r2] = await Promise.all([
        ordersPost(
          makeRequest(
            "http://localhost:3000/api/orders",
            "POST",
            { confirmationId: preview.confirmationId },
            { authorization: `Bearer ${userA.token}` },
          ),
        ),
        ordersPost(
          makeRequest(
            "http://localhost:3000/api/orders",
            "POST",
            { confirmationId: preview.confirmationId },
            { authorization: `Bearer ${userA.token}` },
          ),
        ),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [201, 409]);

      const createdCount = await prisma.order.count({ where: { cartId } });
      assert.equal(createdCount, 1);

      // Reusing consumed confirmation must fail with 409
      const reuseRes = await ordersPost(
        makeRequest(
          "http://localhost:3000/api/orders",
          "POST",
          { confirmationId: preview.confirmationId },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(reuseRes.status, 409);

      const okResponse = r1.status === 201 ? r1 : r2;
      const { order } = (await okResponse.json()) as {
        order: { id: string; status: string; totalAmount: number };
      };
      assert.equal(order.status, "PLACED");
      assert.equal(order.totalAmount, 1000);

      // Order tracking
      const listRes = await ordersGet(
        makeRequest("http://localhost:3000/api/orders", "GET", undefined, {
          authorization: `Bearer ${userA.token}`,
        }),
      );
      assert.equal(listRes.status, 200);
      const listBody = (await listRes.json()) as { orders: { id: string }[] };
      assert.equal(listBody.orders.length, 1);
      assert.equal(listBody.orders[0]?.id, order.id);

      const detailRes = await orderByIdGet(
        makeRequest(`http://localhost:3000/api/orders/${order.id}`, "GET", undefined, {
          authorization: `Bearer ${userA.token}`,
        }),
        { params: Promise.resolve({ id: order.id }) },
      );
      assert.equal(detailRes.status, 200);

      // Cross-user tracking returns 404 (no ID disclosure) & cross-user cancel blocked with 403
      const crossDetail = await orderByIdGet(
        makeRequest(`http://localhost:3000/api/orders/${order.id}`, "GET", undefined, {
          authorization: `Bearer ${userB.token}`,
        }),
        { params: Promise.resolve({ id: order.id }) },
      );
      assert.equal(crossDetail.status, 404);

      const crossCancel = await orderCancelPost(
        makeRequest(
          `http://localhost:3000/api/orders/${order.id}/cancel`,
          "POST",
          undefined,
          { authorization: `Bearer ${userB.token}` },
        ),
        { params: Promise.resolve({ id: order.id }) },
      );
      assert.equal(crossCancel.status, 403);

      // Cancel permitted PLACED order
      const cancelRes = await orderCancelPost(
        makeRequest(
          `http://localhost:3000/api/orders/${order.id}/cancel`,
          "POST",
          undefined,
          { authorization: `Bearer ${userA.token}` },
        ),
        { params: Promise.resolve({ id: order.id }) },
      );
      assert.equal(cancelRes.status, 200);
      const cancelBody = (await cancelRes.json()) as {
        order: { status: string };
      };
      assert.equal(cancelBody.order.status, "CANCELLED");

      // Already cancelled order cannot be cancelled again
      const cancelAgain = await orderCancelPost(
        makeRequest(
          `http://localhost:3000/api/orders/${order.id}/cancel`,
          "POST",
          undefined,
          { authorization: `Bearer ${userA.token}` },
        ),
        { params: Promise.resolve({ id: order.id }) },
      );
      assert.equal(cancelAgain.status, 409);

      // Delivered order cannot be cancelled
      await prisma.order.update({
        where: { id: order.id },
        data: { status: "DELIVERED" },
      });
      const cancelDelivered = await orderCancelPost(
        makeRequest(
          `http://localhost:3000/api/orders/${order.id}/cancel`,
          "POST",
          undefined,
          { authorization: `Bearer ${userA.token}` },
        ),
        { params: Promise.resolve({ id: order.id }) },
      );
      assert.equal(cancelDelivered.status, 409);
    });
  });
});
