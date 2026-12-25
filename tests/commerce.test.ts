import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { config as loadEnv } from "dotenv";
import { NextRequest } from "next/server";
import { POST as evalTokenPost } from "../src/app/api/eval/token/route";
import { GET as cartGet } from "../src/app/api/cart/route";
import { POST as cartAddPost } from "../src/app/api/cart/items/route";
import {
  DELETE as cartItemDelete,
  PATCH as cartItemPatch,
} from "../src/app/api/cart/items/[id]/route";
import { GET as dishesGet } from "../src/app/api/dishes/route";
import { GET as dishByIdGet } from "../src/app/api/dishes/[id]/route";
import { GET as restaurantsGet } from "../src/app/api/restaurants/route";
import { GET as restaurantByIdGet } from "../src/app/api/restaurants/[id]/route";
import { GET as restaurantMenuGet } from "../src/app/api/restaurants/[id]/menu/route";
import { hashApiToken } from "../src/lib/auth/tokens";
import { prisma } from "../src/lib/prisma";
import {
  calculateDeliveryEta,
  calculateHaversineDistanceKm,
} from "../src/services/delivery.service";
import {
  filterEligibleDishes,
  isDishEligibleForUser,
} from "../src/services/eligibility.service";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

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

async function createTestUserToken(profile: {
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

after(async () => {
  if (createdUserIds.size > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: [...createdUserIds] } },
    });
  }
  await prisma.$disconnect();
});

describe("Phase 5 Commerce API", () => {
  describe("Delivery ETA Engine", () => {
    it("calculates Haversine distance and rounds ETA up accurately", () => {
      // ~1 km apart in Bengaluru
      const from = { latitude: 13.04221, longitude: 77.61355 };
      const to = { latitude: 13.0512, longitude: 77.61355 };

      const distance = calculateHaversineDistanceKm(from, to);
      assert.ok(distance > 0.9 && distance < 1.1);

      const eta = calculateDeliveryEta({
        restaurant: from,
        user: to,
        prepMinutes: 10,
        averageSpeedKmPerHour: 24,
        deliveryBufferMinutes: 5,
      });

      assert.equal(eta.available, true);
      if (eta.available) {
        // 1.0 km at 24 km/h = 2.5 min + 10 prep + 5 buffer = 17.5 -> ceil = 18
        assert.equal(eta.etaMinutes, 18);
        assert.equal(eta.prepMinutes, 10);
        assert.equal(eta.deliveryBufferMinutes, 5);
      }
    });

    it("returns unavailable when coordinates are missing or invalid", () => {
      const missing = calculateDeliveryEta({
        restaurant: { latitude: 13.04221, longitude: 77.61355 },
        user: { latitude: null, longitude: null },
        prepMinutes: 10,
      });
      assert.equal(missing.available, false);
      assert.equal(missing.etaMinutes, null);

      const invalid = calculateDeliveryEta({
        restaurant: { latitude: 13.04221, longitude: 77.61355 },
        user: { latitude: 95, longitude: 77.61355 },
        prepMinutes: 10,
      });
      assert.equal(invalid.available, false);
      assert.equal(invalid.etaMinutes, null);

      assert.throws(() =>
        calculateHaversineDistanceKm(
          { latitude: 13.04221, longitude: 77.61355 },
          { latitude: -91, longitude: 77.61355 },
        ),
      );
    });
  });

  describe("Dietary & Allergen Eligibility Engine", () => {
    it("enforces diet tiers, normalizes allergen aliases, and treats missing/unknown allergens conservatively", () => {
      const vegDish = {
        vegType: "veg" as const,
        jainFriendly: false,
        allergens: ["peanut"],
      };
      const jainDish = {
        vegType: "veg" as const,
        jainFriendly: true,
        allergens: [],
      };
      const eggDish = {
        vegType: "egg" as const,
        jainFriendly: false,
        allergens: ["egg"],
      };
      const nonvegDish = {
        vegType: "nonveg" as const,
        jainFriendly: false,
        allergens: ["dairy"],
      };

      assert.equal(
        isDishEligibleForUser(vegDish, { diet: "veg", allergens: [] }).eligible,
        true,
      );
      assert.equal(
        isDishEligibleForUser(vegDish, { diet: "veg", allergens: ["peanuts"] })
          .eligible,
        false,
      );
      assert.equal(
        isDishEligibleForUser(vegDish, { diet: "jain", allergens: [] }).eligible,
        false,
      );
      assert.equal(
        isDishEligibleForUser(jainDish, { diet: "jain", allergens: [] }).eligible,
        true,
      );
      assert.equal(
        isDishEligibleForUser(eggDish, { diet: "veg", allergens: [] }).eligible,
        false,
      );
      assert.equal(
        isDishEligibleForUser(eggDish, { diet: "eggetarian", allergens: [] })
          .eligible,
        true,
      );
      assert.equal(
        isDishEligibleForUser(nonvegDish, { diet: "nonveg", allergens: ["milk"] })
          .eligible,
        false,
      );

      // Conservative handling for missing/unknown allergens
      assert.equal(
        isDishEligibleForUser(
          { vegType: "veg", jainFriendly: true, allergens: undefined },
          { diet: "veg", allergens: ["peanut"] },
        ).eligible,
        false,
      );
      assert.equal(
        isDishEligibleForUser(
          { vegType: "veg", jainFriendly: true, allergens: ["unknown"] },
          { diet: "veg", allergens: ["dairy"] },
        ).eligible,
        false,
      );

      const filtered = filterEligibleDishes(
        [vegDish, jainDish, eggDish, nonvegDish],
        { diet: "eggetarian", allergens: ["peanuts"] },
      );
      assert.equal(filtered.length, 2);
    });
  });

  describe("Restaurants & Menus API", () => {
    it("supports search by city, cuisine, rating, price, open status, ETA sorting, and pagination", async () => {
      const byCityRes = await restaurantsGet(
        makeRequest(
          "http://localhost:3000/api/restaurants?city=Bengaluru&limit=5&page=2",
        ),
      );
      assert.equal(byCityRes.status, 200);
      const byCity = (await byCityRes.json()) as {
        restaurants: { id: string; city: string }[];
        pagination: { page: number; limit: number; total: number };
      };
      assert.equal(byCity.pagination.total, 20);
      assert.equal(byCity.pagination.page, 2);
      assert.equal(byCity.restaurants.length, 5);
      assert.ok(byCity.restaurants.every((r) => r.city === "Bengaluru"));

      const filteredRes = await restaurantsGet(
        makeRequest(
          "http://localhost:3000/api/restaurants?cuisine=South%20Indian&minRating=4.0&maxPriceBand=2&isOpen=true&sortBy=price",
        ),
      );
      assert.equal(filteredRes.status, 200);
      const filtered = (await filteredRes.json()) as {
        restaurants: {
          cuisine: string;
          rating: number;
          price_band: number;
          is_open: boolean;
        }[];
      };
      assert.ok(filtered.restaurants.length > 0);
      assert.ok(
        filtered.restaurants.every(
          (r) =>
            r.cuisine === "South Indian" &&
            r.rating >= 4.0 &&
            r.price_band <= 2 &&
            r.is_open === true,
        ),
      );

      const closedRes = await restaurantsGet(
        makeRequest("http://localhost:3000/api/restaurants?isOpen=false"),
      );
      assert.equal(closedRes.status, 200);
      const closed = (await closedRes.json()) as {
        restaurants: { is_open: boolean }[];
        pagination: { total: number };
      };
      assert.equal(closed.pagination.total, 9);
      assert.ok(closed.restaurants.every((r) => r.is_open === false));

      // Authenticated user with saved coordinates gets delivery ETA calculation
      const { token } = await createTestUserToken({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        coordinates: { latitude: 13.04221, longitude: 77.61355 },
      });
      const etaSortedRes = await restaurantsGet(
        makeRequest(
          "http://localhost:3000/api/restaurants?city=Bengaluru&sortBy=deliveryEta&maxDeliveryMinutes=60",
          "GET",
          undefined,
          { authorization: `Bearer ${token}` },
        ),
      );
      assert.equal(etaSortedRes.status, 200);
      const etaSorted = (await etaSortedRes.json()) as {
        restaurants: {
          id: string;
          deliveryEta: { available: boolean; etaMinutes: number | null };
        }[];
      };
      assert.ok(etaSorted.restaurants.length > 0);
      assert.equal(etaSorted.restaurants[0]?.id, "R001");
      assert.equal(etaSorted.restaurants[0]?.deliveryEta.available, true);
    });

    it("retrieves restaurant details and returns 404 for unknown IDs", async () => {
      const okRes = await restaurantByIdGet(
        makeRequest("http://localhost:3000/api/restaurants/R001"),
        { params: Promise.resolve({ id: "R001" }) },
      );
      assert.equal(okRes.status, 200);
      const okBody = (await okRes.json()) as {
        restaurant: { id: string; city: string };
        menuSummary: { totalDishes: number };
      };
      assert.equal(okBody.restaurant.id, "R001");
      assert.equal(okBody.menuSummary.totalDishes, 25);

      const missingRes = await restaurantByIdGet(
        makeRequest("http://localhost:3000/api/restaurants/R999"),
        { params: Promise.resolve({ id: "R999" }) },
      );
      assert.equal(missingRes.status, 404);
    });

    it("enforces mandatory profile restrictions and supports menu filters on R001", async () => {
      const { token } = await createTestUserToken({
        diet: "veg",
        allergens: ["tree nut", "gluten"],
        city: "Bengaluru",
      });

      // Attempt to relax diet via ?diet=nonveg must NOT bypass veg profile
      const menuRes = await restaurantMenuGet(
        makeRequest(
          "http://localhost:3000/api/restaurants/R001/menu?diet=nonveg",
          "GET",
          undefined,
          { authorization: `Bearer ${token}` },
        ),
        { params: Promise.resolve({ id: "R001" }) },
      );
      assert.equal(menuRes.status, 200);
      const menu = (await menuRes.json()) as {
        dishes: {
          id: string;
          veg_type: string;
          allergens: string[];
          spice_level: number;
          jain_friendly: boolean;
        }[];
      };
      assert.ok(menu.dishes.length > 0);
      assert.ok(menu.dishes.every((d) => d.veg_type === "veg"));
      assert.ok(
        menu.dishes.every(
          (d) =>
            !d.allergens.includes("tree_nut") && !d.allergens.includes("gluten"),
        ),
      );

      // More restrictive query (jain + spiceLevel=1) narrows results further
      const jainMenuRes = await restaurantMenuGet(
        makeRequest(
          "http://localhost:3000/api/restaurants/R001/menu?diet=jain&spiceLevel=1",
          "GET",
          undefined,
          { authorization: `Bearer ${token}` },
        ),
        { params: Promise.resolve({ id: "R001" }) },
      );
      assert.equal(jainMenuRes.status, 200);
      const jainMenu = (await jainMenuRes.json()) as {
        dishes: {
          veg_type: string;
          jain_friendly: boolean;
          spice_level: number;
        }[];
      };
      assert.ok(
        jainMenu.dishes.every(
          (d) =>
            d.veg_type === "veg" &&
            d.jain_friendly === true &&
            d.spice_level === 1,
        ),
      );

      const invalidMenuRes = await restaurantMenuGet(
        makeRequest("http://localhost:3000/api/restaurants/R999/menu"),
        { params: Promise.resolve({ id: "R999" }) },
      );
      assert.equal(invalidMenuRes.status, 404);
    });
  });

  describe("Dishes Search & Details API", () => {
    it("filters dishes by price, spiceLevel, restaurantId, diet, and excludes closed restaurants", async () => {
      const { token } = await createTestUserToken({
        diet: "veg",
        allergens: ["peanuts"],
        city: "Bengaluru",
      });

      const res = await dishesGet(
        makeRequest(
          "http://localhost:3000/api/dishes?restaurantId=R001&maxPrice=350&spiceLevel=4",
          "GET",
          undefined,
          { authorization: `Bearer ${token}` },
        ),
      );
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        dishes: {
          restaurant_id: string;
          price: number;
          spice_level: number;
          veg_type: string;
          allergens: string[];
          restaurant: { is_open: boolean };
        }[];
      };
      assert.ok(body.dishes.length > 0);
      assert.ok(
        body.dishes.every(
          (d) =>
            d.restaurant_id === "R001" &&
            d.price <= 350 &&
            d.spice_level === 4 &&
            d.veg_type === "veg" &&
            !d.allergens.includes("peanut") &&
            d.restaurant.is_open === true,
        ),
      );

      const detailRes = await dishByIdGet(
        makeRequest("http://localhost:3000/api/dishes/D0001", "GET", undefined, {
          authorization: `Bearer ${token}`,
        }),
        { params: Promise.resolve({ id: "D0001" }) },
      );
      assert.equal(detailRes.status, 200);
      const detail = (await detailRes.json()) as {
        dish: { id: string; restaurant: { id: string } };
        eligibility: { eligible: boolean };
      };
      assert.equal(detail.dish.id, "D0001");
      assert.equal(detail.dish.restaurant.id, "R001");
      assert.equal(detail.eligibility.eligible, true);
    });
  });

  describe("Cart & Safety Guardrails API", () => {
    it("supports add, increment, update, remove, price snapshots, and enforces all safety guardrails", async () => {
      // Unauthenticated cart access returns 401
      const unauthCart = await cartGet(
        makeRequest("http://localhost:3000/api/cart"),
      );
      assert.equal(unauthCart.status, 401);

      const userA = await createTestUserToken({
        diet: "veg",
        allergens: ["tree nut", "gluten"],
        city: "Bengaluru",
        budget: 1000,
        coordinates: { latitude: 13.04221, longitude: 77.61355 },
      });

      const userB = await createTestUserToken({
        diet: "nonveg",
        allergens: [],
        city: "Bengaluru",
      });

      const dishD0001 = await prisma.dish.findUnique({ where: { id: "D0001" } });
      assert.ok(dishD0001);

      // Add eligible dish D0001 (ignores any extra price field if client tries to send one)
      const add1 = await cartAddPost(
        makeRequest(
          "http://localhost:3000/api/cart/items",
          "POST",
          { dishId: "D0001", quantity: 1, priceSnapshot: 1 },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(add1.status, 200);
      const cart1 = (await add1.json()) as {
        cart: {
          subtotal: number;
          defaultBudget: number | null;
          withinBudget: boolean | null;
          items: { id: string; dishId: string; quantity: number; priceSnapshot: number }[];
        };
      };
      assert.equal(cart1.cart.items.length, 1);
      assert.equal(cart1.cart.items[0]?.priceSnapshot, dishD0001.price);
      assert.equal(cart1.cart.subtotal, dishD0001.price);
      assert.equal(cart1.cart.withinBudget, true);

      const itemId = cart1.cart.items[0]!.id;

      // Adding D0001 again increments quantity
      const add2 = await cartAddPost(
        makeRequest(
          "http://localhost:3000/api/cart/items",
          "POST",
          { dishId: "D0001", quantity: 2 },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(add2.status, 200);
      const cart2 = (await add2.json()) as {
        cart: { subtotal: number; items: { quantity: number }[] };
      };
      assert.equal(cart2.cart.items[0]?.quantity, 3);
      assert.equal(cart2.cart.subtotal, dishD0001.price * 3);

      // Update quantity via PATCH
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
      const patched = (await patchRes.json()) as {
        cart: { subtotal: number; items: { quantity: number }[] };
      };
      assert.equal(patched.cart.items[0]?.quantity, 2);
      assert.equal(patched.cart.subtotal, dishD0001.price * 2);

      // Cross-user access by User B must be rejected with 403
      const crossPatch = await cartItemPatch(
        makeRequest(
          `http://localhost:3000/api/cart/items/${itemId}`,
          "PATCH",
          { quantity: 5 },
          { authorization: `Bearer ${userB.token}` },
        ),
        { params: Promise.resolve({ id: itemId }) },
      );
      assert.equal(crossPatch.status, 403);

      const crossDelete = await cartItemDelete(
        makeRequest(
          `http://localhost:3000/api/cart/items/${itemId}`,
          "DELETE",
          undefined,
          { authorization: `Bearer ${userB.token}` },
        ),
        { params: Promise.resolve({ id: itemId }) },
      );
      assert.equal(crossDelete.status, 403);

      // Reject invalid dish ID
      const invalidDish = await cartAddPost(
        makeRequest(
          "http://localhost:3000/api/cart/items",
          "POST",
          { dishId: "D9999", quantity: 1 },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(invalidDish.status, 404);

      // Reject dish from closed restaurant
      const closedDish = await prisma.dish.findFirst({
        where: {
          vegType: "veg",
          allergens: { isEmpty: true },
          restaurant: { isOpen: false },
        },
      });
      assert.ok(closedDish);
      const closedAdd = await cartAddPost(
        makeRequest(
          "http://localhost:3000/api/cart/items",
          "POST",
          { dishId: closedDish.id, quantity: 1 },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(closedAdd.status, 409);

      // Reject dish violating user's diet (nonveg dish for veg user)
      const nonvegDish = await prisma.dish.findFirst({
        where: {
          vegType: "nonveg",
          restaurant: { isOpen: true },
        },
      });
      assert.ok(nonvegDish);
      const dietViolation = await cartAddPost(
        makeRequest(
          "http://localhost:3000/api/cart/items",
          "POST",
          { dishId: nonvegDish.id, quantity: 1 },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(dietViolation.status, 422);

      // Reject dish containing user's allergen (D0003 has gluten + tree_nut)
      const allergenViolation = await cartAddPost(
        makeRequest(
          "http://localhost:3000/api/cart/items",
          "POST",
          { dishId: "D0003", quantity: 1 },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(allergenViolation.status, 422);

      // Reject mixed-restaurant cart while preserving existing R001 item
      const otherRestaurantDish = await prisma.dish.findFirst({
        where: {
          restaurantId: { not: "R001" },
          vegType: "veg",
          allergens: { isEmpty: true },
          restaurant: { isOpen: true },
        },
      });
      assert.ok(otherRestaurantDish);
      const mixedCart = await cartAddPost(
        makeRequest(
          "http://localhost:3000/api/cart/items",
          "POST",
          { dishId: otherRestaurantDish.id, quantity: 1 },
          { authorization: `Bearer ${userA.token}` },
        ),
      );
      assert.equal(mixedCart.status, 409);

      // Verify original R001 item is still intact
      const currentCartRes = await cartGet(
        makeRequest("http://localhost:3000/api/cart", "GET", undefined, {
          authorization: `Bearer ${userA.token}`,
        }),
      );
      assert.equal(currentCartRes.status, 200);
      const currentCart = (await currentCartRes.json()) as {
        cart: { items: { id: string; dishId: string }[] };
      };
      assert.equal(currentCart.cart.items.length, 1);
      assert.equal(currentCart.cart.items[0]?.dishId, "D0001");

      // Remove item via DELETE
      const deleteRes = await cartItemDelete(
        makeRequest(
          `http://localhost:3000/api/cart/items/${itemId}`,
          "DELETE",
          undefined,
          { authorization: `Bearer ${userA.token}` },
        ),
        { params: Promise.resolve({ id: itemId }) },
      );
      assert.equal(deleteRes.status, 200);
      const afterDelete = (await deleteRes.json()) as {
        cart: { items: unknown[]; subtotal: number };
      };
      assert.equal(afterDelete.cart.items.length, 0);
      assert.equal(afterDelete.cart.subtotal, 0);
    });
  });
});
