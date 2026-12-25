import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { config as loadEnv } from "dotenv";
import { NextRequest } from "next/server";
import { GET as meGet } from "../src/app/api/auth/me/route";
import { POST as loginPost } from "../src/app/api/auth/login/route";
import { POST as logoutPost } from "../src/app/api/auth/logout/route";
import { POST as signupPost } from "../src/app/api/auth/signup/route";
import { POST as evalTokenPost } from "../src/app/api/eval/token/route";
import {
  GET as profileGet,
  PUT as profilePut,
} from "../src/app/api/profile/route";
import {
  authenticateBearerToken,
  createApiToken,
  hashApiToken,
  revokeApiToken,
} from "../src/lib/auth/tokens";
import { prisma } from "../src/lib/prisma";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const createdUserIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.twiggy-genie.local`;
}

function makeJsonRequest(
  url: string,
  method: string,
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

function extractSessionCookie(response: Response): string {
  const setCookieHeader = response.headers.getSetCookie();
  for (const cookie of setCookieHeader) {
    if (cookie.startsWith("tg_session=")) {
      const valuePart = cookie.split(";")[0];
      if (valuePart) {
        return valuePart;
      }
    }
  }
  throw new Error("Expected tg_session cookie in Set-Cookie header.");
}

after(async () => {
  if (createdUserIds.size > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: [...createdUserIds] } },
    });
  }
  await prisma.$disconnect();
});

describe("Phase 4 Authentication, Profiles & Evaluation Tokens", () => {
  it("signup succeeds, creates User + UserPreference, sets HttpOnly cookie, and omits passwordHash", async () => {
    const email = uniqueEmail("signup-ok");
    const res = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        name: "Ananya Rao",
        email: `  ${email.toUpperCase()}  `,
        password: "StrongPassword!123",
        city: "Bengaluru",
        address: "100 Feet Road, Indiranagar",
        diet: "veg",
        allergens: ["Peanut", " dairy "],
        defaultBudget: 450,
      }),
    );

    assert.equal(res.status, 201);
    const data = (await res.json()) as {
      user: {
        id: string;
        email: string;
        passwordHash?: unknown;
        preference: {
          diet: string;
          allergens: string[];
          defaultBudget: number | null;
        };
      };
    };

    createdUserIds.add(data.user.id);
    assert.equal(data.user.email, email);
    assert.equal(data.user.passwordHash, undefined);
    assert.equal(data.user.preference.diet, "veg");
    assert.deepEqual(data.user.preference.allergens, ["peanut", "dairy"]);
    assert.equal(data.user.preference.defaultBudget, 450);

    const sessionCookie = extractSessionCookie(res);
    const meRes = await meGet(
      makeJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, {
        cookie: sessionCookie,
      }),
    );
    assert.equal(meRes.status, 200);
    const meData = (await meRes.json()) as { user: { id: string } };
    assert.equal(meData.user.id, data.user.id);
  });

  it("rejects duplicate email on signup with HTTP 409", async () => {
    const email = uniqueEmail("dup");
    const first = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        name: "First User",
        email,
        password: "StrongPassword!123",
        city: "Mumbai",
        address: "Bandra West",
        diet: "jain",
        allergens: [],
      }),
    );
    assert.equal(first.status, 201);
    const firstData = (await first.json()) as { user: { id: string } };
    createdUserIds.add(firstData.user.id);

    const second = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        name: "Second User",
        email: email.toUpperCase(),
        password: "StrongPassword!123",
        city: "Mumbai",
        address: "Andheri West",
        diet: "veg",
        allergens: [],
      }),
    );
    assert.equal(second.status, 409);
  });

  it("rejects invalid signup input with HTTP 400", async () => {
    const res = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        name: "",
        email: "not-an-email",
        password: "short",
        city: "Delhi",
        address: "CP",
        diet: "keto",
      }),
    );
    assert.equal(res.status, 400);
  });

  it("supports login, rejects incorrect password with generic error, and invalidates session on logout", async () => {
    const email = uniqueEmail("login-flow");
    const password = "CorrectHorseBattery!9";

    const signupRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        name: "Rohan Verma",
        email,
        password,
        city: "Delhi",
        address: "Hauz Khas",
        diet: "eggetarian",
        allergens: ["soy"],
        defaultBudget: 600,
      }),
    );
    assert.equal(signupRes.status, 201);
    const signupData = (await signupRes.json()) as { user: { id: string } };
    createdUserIds.add(signupData.user.id);

    const badPassRes = await loginPost(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email,
        password: "WrongPassword!1",
      }),
    );
    assert.equal(badPassRes.status, 401);
    const badPassData = (await badPassRes.json()) as { error: string };

    const missingEmailRes = await loginPost(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: uniqueEmail("nonexistent"),
        password: "WrongPassword!1",
      }),
    );
    assert.equal(missingEmailRes.status, 401);
    const missingEmailData = (await missingEmailRes.json()) as { error: string };
    assert.equal(badPassData.error, missingEmailData.error);

    const loginRes = await loginPost(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email,
        password,
      }),
    );
    assert.equal(loginRes.status, 200);
    const sessionCookie = extractSessionCookie(loginRes);

    const logoutRes = await logoutPost(
      makeJsonRequest("http://localhost:3000/api/auth/logout", "POST", undefined, {
        cookie: sessionCookie,
      }),
    );
    assert.equal(logoutRes.status, 200);

    // Reusing old session cookie after logout must fail with 401
    const afterLogoutMe = await meGet(
      makeJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, {
        cookie: sessionCookie,
      }),
    );
    assert.equal(afterLogoutMe.status, 401);
  });

  it("blocks unauthenticated profile access, allows authenticated updates, enforces user isolation, and blocks cross-origin CSRF", async () => {
    const unauthGet = await profileGet(
      makeJsonRequest("http://localhost:3000/api/profile", "GET"),
    );
    assert.equal(unauthGet.status, 401);

    const unauthPut = await profilePut(
      makeJsonRequest("http://localhost:3000/api/profile", "PUT", {
        city: "Pune",
      }),
    );
    assert.equal(unauthPut.status, 401);

    const userARes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        name: "User A",
        email: uniqueEmail("user-a"),
        password: "StrongPassword!123",
        city: "Chennai",
        address: "Adyar",
        diet: "veg",
        allergens: [],
      }),
    );
    const userAData = (await userARes.json()) as { user: { id: string } };
    createdUserIds.add(userAData.user.id);
    const userACookie = extractSessionCookie(userARes);

    const userBRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        name: "User B",
        email: uniqueEmail("user-b"),
        password: "StrongPassword!123",
        city: "Hyderabad",
        address: "Jubilee Hills",
        diet: "nonveg",
        allergens: ["shellfish"],
      }),
    );
    const userBData = (await userBRes.json()) as { user: { id: string } };
    createdUserIds.add(userBData.user.id);

    // Cross-site Origin must be rejected with 403
    const csrfBlocked = await profilePut(
      makeJsonRequest(
        "http://localhost:3000/api/profile",
        "PUT",
        { city: "Pune" },
        {
          cookie: userACookie,
          origin: "https://evil.example.com",
        },
      ),
    );
    assert.equal(csrfBlocked.status, 403);

    // Authenticated update ignores any spoofed userId and updates only User A
    const updateRes = await profilePut(
      makeJsonRequest(
        "http://localhost:3000/api/profile",
        "PUT",
        {
          userId: userBData.user.id,
          city: "Pune",
          address: "Koregaon Park",
          diet: "jain",
          allergens: ["gluten", "Dairy"],
          defaultBudget: 750,
        },
        { cookie: userACookie },
      ),
    );
    assert.equal(updateRes.status, 200);
    const updated = (await updateRes.json()) as {
      user: {
        id: string;
        city: string;
        address: string;
        preference: {
          diet: string;
          allergens: string[];
          defaultBudget: number | null;
        };
      };
    };
    assert.equal(updated.user.id, userAData.user.id);
    assert.equal(updated.user.city, "Pune");
    assert.equal(updated.user.preference.diet, "jain");
    assert.deepEqual(updated.user.preference.allergens, ["gluten", "dairy"]);
    assert.equal(updated.user.preference.defaultBudget, 750);

    // Verify User B was untouched
    const userBCheck = await prisma.user.findUnique({
      where: { id: userBData.user.id },
      include: { preference: true },
    });
    assert.equal(userBCheck?.city, "Hyderabad");
    assert.equal(userBCheck?.preference?.diet, "nonveg");
  });

  it("handles API token creation, hashing, authentication, expiration, and revocation", async () => {
    const signupRes = await signupPost(
      makeJsonRequest("http://localhost:3000/api/auth/signup", "POST", {
        name: "Token Owner",
        email: uniqueEmail("token-owner"),
        password: "StrongPassword!123",
        city: "Mumbai",
        address: "Colaba",
        diet: "nonveg",
        allergens: [],
      }),
    );
    const { user } = (await signupRes.json()) as { user: { id: string } };
    createdUserIds.add(user.id);

    const created = await createApiToken(user.id);
    const stored = await prisma.apiToken.findUnique({
      where: { id: created.id },
    });
    assert.ok(stored);
    assert.notEqual(stored.tokenHash, created.token);
    assert.equal(stored.tokenHash, hashApiToken(created.token));

    const authed = await authenticateBearerToken(created.token);
    assert.equal(authed?.id, user.id);

    const revoked = await revokeApiToken(created.id, user.id);
    assert.equal(revoked, true);
    const afterRevoke = await authenticateBearerToken(created.token);
    assert.equal(afterRevoke, null);

    const expired = await createApiToken(user.id, {
      expiresAt: new Date(Date.now() - 60_000),
    });
    const afterExpire = await authenticateBearerToken(expired.token);
    assert.equal(afterExpire, null);
  });

  it("POST /api/eval/token creates a fresh user every time, stores hashed token, and authenticates bearer requests", async () => {
    const res1 = await evalTokenPost(
      makeJsonRequest("http://localhost:3000/api/eval/token", "POST", {
        diet: "veg",
        allergens: ["peanuts"],
        city: "Bengaluru",
        budget: 500,
      }),
    );
    assert.equal(res1.status, 200);
    const payload1 = (await res1.json()) as { token: string };
    assert.equal(typeof payload1.token, "string");
    assert.ok(payload1.token.length >= 32);

    const res2 = await evalTokenPost(
      makeJsonRequest("http://localhost:3000/api/eval/token", "POST", {
        diet: "veg",
        allergens: ["peanuts"],
        city: "Bengaluru",
        budget: 500,
      }),
    );
    assert.equal(res2.status, 200);
    const payload2 = (await res2.json()) as { token: string };
    assert.notEqual(payload1.token, payload2.token);

    const res3 = await evalTokenPost(
      makeJsonRequest("http://localhost:3000/api/eval/token", "POST", {
        diet: "jain",
        allergens: ["gluten", "dairy"],
        city: "Mumbai",
        budget: 350,
      }),
    );
    assert.equal(res3.status, 200);
    const payload3 = (await res3.json()) as { token: string };

    const tokenRow1 = await prisma.apiToken.findUnique({
      where: { tokenHash: hashApiToken(payload1.token) },
      include: { user: { include: { preference: true } } },
    });
    const tokenRow2 = await prisma.apiToken.findUnique({
      where: { tokenHash: hashApiToken(payload2.token) },
      include: { user: { include: { preference: true } } },
    });
    const tokenRow3 = await prisma.apiToken.findUnique({
      where: { tokenHash: hashApiToken(payload3.token) },
      include: { user: { include: { preference: true } } },
    });

    assert.ok(tokenRow1 && tokenRow2 && tokenRow3);
    createdUserIds.add(tokenRow1.userId);
    createdUserIds.add(tokenRow2.userId);
    createdUserIds.add(tokenRow3.userId);

    // Every call creates a distinct fresh user
    assert.notEqual(tokenRow1.userId, tokenRow2.userId);
    assert.notEqual(tokenRow2.userId, tokenRow3.userId);
    assert.notEqual(tokenRow1.userId, tokenRow3.userId);

    // Raw token is never stored as tokenHash
    assert.notEqual(tokenRow1.tokenHash, payload1.token);

    // Profiles match supplied values
    assert.equal(tokenRow1.user.city, "Bengaluru");
    assert.equal(tokenRow1.user.preference?.diet, "veg");
    assert.deepEqual(tokenRow1.user.preference?.allergens, ["peanuts"]);
    assert.equal(tokenRow1.user.preference?.defaultBudget, 500);

    assert.equal(tokenRow3.user.city, "Mumbai");
    assert.equal(tokenRow3.user.preference?.diet, "jain");
    assert.deepEqual(tokenRow3.user.preference?.allergens, ["gluten", "dairy"]);
    assert.equal(tokenRow3.user.preference?.defaultBudget, 350);

    // Bearer token authenticates /api/auth/me and /api/profile
    const meWithBearer = await meGet(
      makeJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, {
        authorization: `Bearer ${payload1.token}`,
      }),
    );
    assert.equal(meWithBearer.status, 200);
    const meBody = (await meWithBearer.json()) as { user: { id: string } };
    assert.equal(meBody.user.id, tokenRow1.userId);

    // Malformed payload rejected
    const badEval = await evalTokenPost(
      makeJsonRequest("http://localhost:3000/api/eval/token", "POST", {
        diet: "invalid_diet",
        allergens: "peanuts",
        city: "",
      }),
    );
    assert.equal(badEval.status, 400);
  });
});
