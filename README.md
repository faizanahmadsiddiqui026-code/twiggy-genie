# Twiggy Genie

**Your cravings. Your preferences. Your Genie.**

## Project Overview

Twiggy Genie is an AI-powered food ordering platform designed around four core pillars:

1. **Food Commerce Backend** — Restaurant discovery, menu exploration, cart management, and order workflows backed by PostgreSQL (Neon) and Prisma ORM.
2. **Remote MCP Server** — Structured, typed commerce tools exposed via the Official MCP TypeScript SDK.
3. **Genie Ordering Assistant** — Conversational AI assistant powered by Gemini that respects dietary rules, allergen constraints, spice levels, delivery ETAs, and confirmation guardrails.
4. **Web Application** — Responsive Next.js App Router storefront and ordering interface.

## Technology Stack

- **Framework:** Next.js (App Router) with React & TypeScript (strict mode)
- **Styling:** Tailwind CSS
- **Runtime & Package Manager:** Node.js & npm
- **Validation:** Zod
- **Database & ORM:** PostgreSQL (Neon) + Prisma ORM (`7.x` with `@prisma/adapter-pg` and `pg`)
- **MCP Integration (upcoming phases):** Official MCP TypeScript SDK
- **Deployment Target:** Vercel

## Prerequisites

- Node.js `>= 20.x` (tested on Node.js `v24.18.0`)
- npm `>= 10.x`
- A Neon PostgreSQL project (for database connectivity and migrations)

## Installation Steps

1. Install dependencies (automatically runs `prisma generate` via `postinstall`):

   ```bash
   npm install
   ```

2. Create a local environment file from the example template if you are configuring credentials manually:

   ```bash
   cp .env.example .env.local
   ```

   Never commit `.env`, `.env.local`, or hardcode secrets in source code.

3. Verify the competition dataset integrity:

   ```bash
   npm run verify:dataset
   ```

## Neon Database Setup

This project uses [Neon](https://neon.com) Serverless PostgreSQL with Prisma ORM (`prisma/schema.prisma` and `prisma.config.ts`).

1. **Link or pull Neon environment variables** (if not already linked via `neon init`):

   ```bash
   neon env pull
   ```

2. **Environment variables required:**

   | Variable | Purpose |
   | --- | --- |
   | `DATABASE_URL` | Pooled Neon PostgreSQL connection string used by the Next.js app runtime (`@prisma/adapter-pg`). |
   | `DIRECT_URL` | Direct (non-pooled) Neon PostgreSQL connection string used by Prisma CLI migrations (`prisma.config.ts`). |
   | `GROQ_API_KEY` | Groq API key for the OpenAI-compatible AI endpoint (`https://api.groq.com/openai/v1`). |
   | `GROQ_MODEL` | Groq free-tier tool-calling model ID (default `openai/gpt-oss-20b`). |
   | `AUTH_SECRET` | Secret for authentication/session signing and confirmation encryption. |
   | `APP_URL` | Base URL of the web application (`http://localhost:3000` locally). |
   | `MCP_SERVER_URL` | Remote MCP server endpoint URL (used in upcoming MCP phases). |

   > Note: When `neon init` pulls variables into `.env.local`, it provides `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct). Set `DIRECT_URL` to your unpooled connection string; `prisma.config.ts` reads `DIRECT_URL` and falls back to `DATABASE_URL_UNPOOLED` if needed.

## Prisma & Database Commands

| Command | Description |
| --- | --- |
| `npm run db:validate` | Validate `prisma/schema.prisma` |
| `npm run db:generate` | Generate the Prisma Client into `src/generated/prisma` |
| `npm run db:seed` | Import `restaurants.json` and `dishes.json` into Neon PostgreSQL (`prisma/seed.ts`) |
| `npm run db:verify` | Verify seeded database counts, IDs, foreign keys, and record integrity (`scripts/verify-db-data.ts`) |
| `npm run db:test` | Run `scripts/test-db.ts` to verify PostgreSQL connectivity |
| `npx prisma migrate dev --name init` | Create and apply a development migration against Neon |
| `npx prisma migrate deploy` | Apply pending migrations in staging/production |
| `npx prisma studio` | Launch Prisma Studio to inspect tables and records |

### Dataset Import & Reseeding

1. **Import order & validation:** `prisma/seed.ts` validates `dataset/restaurants.json` and `dataset/dishes.json` with Zod (`src/lib/dataset.ts`), normalizes allergen arrays, and imports restaurants before dishes inside a single Prisma transaction (`prisma.$transaction`).
2. **Expected record counts:**
   - `120` restaurants (`R001`–`R120`) across 6 cities
   - `3,000` dishes (`D0001`–`D3000`, `spice_level` spanning `0`–`5`)
   - `0` invalid `restaurantId` references
3. **Safe idempotent reseeding:** `npm run db:seed` uses bulk `createMany({ skipDuplicates: true })` and updates only changed restaurant/dish records by primary key. It never deletes `User`, `UserPreference`, `Cart`, `CartItem`, `Order`, `OrderItem`, `OrderConfirmation`, `ApiToken`, `ChatSession`, or `ChatMessage` rows, and rolls back automatically if an error occurs.
4. **Verify and inspect:**
   - Run `npm run db:verify` to check PostgreSQL counts, IDs, city breakdowns, diet categories, allergen stats, and field-level integrity against the JSON source files.
   - Run `npx prisma studio` to browse `Restaurant` and `Dish` records visually in your browser.

## Development Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server at `http://localhost:3000` |
| `npm run build` | Generate Prisma Client and build the production application |
| `npm run start` | Start the production build server |
| `npm run lint` | Run ESLint across the project |
| `npm run typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `npm run test` | Run automated tests (`auth`, `commerce`, `orders`, `order-simulator`, `mcp`) |
| `npm run orders:simulate` | Manually trigger the development order status simulator (`--force` to skip wait delays) |
| `npm run verify:dataset` | Validate the `dataset/` files, counts, schemas, and ID integrity |

## Commerce API

All Commerce business logic lives in reusable services (`src/services/restaurant.service.ts`, `src/services/dish.service.ts`, `src/services/cart.service.ts`, `src/services/delivery.service.ts`, and `src/services/eligibility.service.ts`).

### Endpoints

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/restaurants` | Optional | Search/filter restaurants (`city`, `cuisine`, `minRating`, `maxPriceBand`, `isOpen`, `maxDeliveryMinutes`, `sortBy=rating\|deliveryEta\|price`, `page`, `limit`). |
| `GET /api/restaurants/[id]` | Optional | Restaurant profile, location, opening status, delivery ETA, and menu summary (`404` if missing). |
| `GET /api/restaurants/[id]/menu` | Optional (mandatory profile rules enforced if authenticated) | Paginated restaurant menu (`diet`, `allergens`, `minPrice`, `maxPrice`, `spiceLevel`, `jainFriendly`, `sortBy`, `page`, `limit`). |
| `GET /api/dishes` | Optional (mandatory profile rules enforced if authenticated) | Search dishes across open restaurants (`city`, `restaurantId`, `cuisine`, `diet`, `allergens`, `maxPrice`, `minRating`, `spiceLevel`, `maxPrepMinutes`, `jainFriendly`, `page`, `limit`). |
| `GET /api/dishes/[id]` | Optional | Dish details, restaurant metadata, delivery ETA, and user eligibility status (`404` if missing). |
| `GET /api/cart` | Required (`401` if unauthenticated) | Fetch the authenticated user's active cart, subtotal, budget comparison, and delivery ETA. |
| `POST /api/cart/items` | Required (`401` if unauthenticated) | Add `{ dishId, quantity }` to the active cart after verifying all safety guardrails. |
| `PATCH /api/cart/items/[id]` | Required (`401` / `403` cross-user) | Update `{ quantity }` for an active cart item after re-verifying safety guardrails. |
| `DELETE /api/cart/items/[id]` | Required (`401` / `403` cross-user) | Remove an item from the authenticated user's active cart. |

### Examples

```bash
# Search restaurants in Bengaluru sorted by delivery ETA
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3000/api/restaurants?city=Bengaluru&isOpen=true&sortBy=deliveryEta&page=1&limit=10"

# Fetch R001 menu filtered by spice level (user's profile diet & allergens still enforced)
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3000/api/restaurants/R001/menu?spiceLevel=1"

# Add an eligible dish to the authenticated user's cart
curl -X POST http://localhost:3000/api/cart/items \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"dishId":"D0001","quantity":2}'
```

Sample cart response (`200 OK`):

```json
{
  "cart": {
    "id": "cmy...",
    "status": "ACTIVE",
    "restaurant": {
      "id": "R001",
      "name": "Chaat Hub 1",
      "city": "Bengaluru",
      "cuisine": "South Indian",
      "is_open": true,
      "open_hours": "10:00-23:00"
    },
    "items": [
      {
        "id": "cmy...",
        "cartId": "cmy...",
        "dishId": "D0001",
        "quantity": 2,
        "priceSnapshot": 343,
        "lineTotal": 686
      }
    ],
    "itemCount": 1,
    "totalQuantity": 2,
    "subtotal": 686,
    "defaultBudget": 1000,
    "withinBudget": true
  }
}
```

### Dietary, Allergen, ETA & Cart Rules

- **Dietary Rules:** `veg` allows only `veg`; `jain` allows only `veg` with `jain_friendly = true`; `eggetarian` allows `veg` and `egg`; `nonveg` allows `veg`, `egg`, and `nonveg`. When authenticated, query parameters can narrow results further but never relax stored `UserPreference` constraints.
- **Allergen Rules:** Normalizes aliases (`peanuts` → `peanut`, `tree nut` → `tree_nut`, `milk`/`lactose` → `dairy`, `soya` → `soy`, `eggs` → `egg`, `wheat` → `gluten`) and rejects missing or `"unknown"` allergen metadata conservatively.
- **Delivery ETA Formula:** Computes Haversine distance (km) between restaurant and saved user coordinates:
  `travelMinutes = (distanceKm / DELIVERY_AVG_SPEED_KMH) * 60`, `ETA = ceil(prepMinutes + travelMinutes + DELIVERY_BUFFER_MINUTES)` (defaults: `24 km/h`, `5 min` buffer). Returns `available: false` when user coordinates are missing or invalid.
- **Cart Restrictions:** One active cart can hold items from only one restaurant (`409 MIXED_RESTAURANT_CART` if mixed). Prices are always snapshotted from the database (`Dish.price`), closed restaurants (`409 RESTAURANT_CLOSED`) and ineligible dishes (`422 DISH_INELIGIBLE`) are rejected, and cross-user cart item access returns `403`.
- **Error Format:** Errors return structured JSON `{ "error": "<message>", "code": "<optional_code>", "details": <optional_details> }` with appropriate HTTP status codes (`400`, `401`, `403`, `404`, `409`, `422`).

## Order Management & Secure Checkout

Order lifecycle and confirmation security live in `src/services/order.service.ts` and `src/services/order-confirmation.service.ts`.

### Endpoints

| Method & Path | Auth | Description |
| --- | --- | --- |
| `POST /api/orders/preview` | Required | Revalidates the active cart against DB prices, restaurant open status, and user diet/allergens, then returns totals, ETA, and a short-lived `confirmationId`. |
| `POST /api/orders/acknowledge-high-value` | Required | Required when `totalAmount > ₹2,000`. Verifies the active high-value preview and issues a final placeable `confirmationId`. |
| `POST /api/orders` | Required | Accepts `{ confirmationId }`, atomically verifies & consumes the confirmation inside a locked transaction, creates `Order` (`PLACED`) + `OrderItem`s, and marks the cart `CHECKED_OUT`. |
| `GET /api/orders` | Required | Lists all orders belonging to the authenticated user (newest first). |
| `GET /api/orders/[id]` | Required | Returns full details, items, totals, status, and delivery ETA for an order owned by the authenticated user (`403` for other users). |
| `POST /api/orders/[id]/cancel` | Required | Cancels an order owned by the user when in `PLACED` or `ACCEPTED` status; rejects cancellation once `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, or `CANCELLED`. |

### Checkout Security & Business Rules

- **Confirmation ID Security:** Confirmation IDs are generated with `crypto.randomBytes(32)` (`tg_conf_...`) and stored only as SHA-256 digests (`OrderConfirmation.confirmationId`). Raw confirmation IDs are never stored in the database or logged.
- **Short Expiry:** Confirmations expire after `300` seconds (5 minutes, configurable via `ORDER_CONFIRMATION_TTL_SECONDS`). Expired confirmations return HTTP `410`.
- **Cart Snapshot Validation & Invalidation:** Each preview hashes `{ userId, cartId, restaurantId, items, subtotal, deliveryCharge, totalAmount }` with SHA-256 (`cartSnapshotHash`). Any cart mutation (`POST /api/cart/items`, `PATCH`, `DELETE`) immediately sets `invalidatedAt` on outstanding confirmations, and checkout rejects any snapshot or price mismatch (`409`).
- **High-Value Rule (`> ₹2,000`):** Orders `<= ₹2,000` (including exactly `₹2,000`) receive a placeable confirmation directly from `POST /api/orders/preview`. Orders `> ₹2,000` return `requiresHighValueAcknowledgement: true` with a non-placeable preview token and require a separate `POST /api/orders/acknowledge-high-value` call before `POST /api/orders` can succeed.
- **Concurrency Safety:** `POST /api/orders` acquires a PostgreSQL `FOR UPDATE` row lock on `OrderConfirmation` and performs conditional atomic `consumedAt` claiming so duplicate simultaneous requests yield exactly one `201` order and `409 Conflict` on duplicates.
- **Order Status Lifecycle:** Supports `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, and `CANCELLED` with validated state transitions (`isValidOrderStatusTransition`). Cancellation is permitted in `PLACED` and `ACCEPTED` before preparation starts.

## Order Status Simulator & Live Tracking

### Order Lifecycle & History (`OrderStatusHistory`)

- Normal progression: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.
- `CANCELLED` is a terminal state reachable only from `PLACED` or `ACCEPTED`.
- Every order creation (`PLACED`), simulator progression, and cancellation writes an immutable `OrderStatusHistory` row with a `@@unique([orderId, newStatus])` database constraint to prevent duplicate history entries.
- `GET /api/orders/[id]` returns `404` for both missing orders and orders belonging to another user to prevent order ID disclosure.

### Status Simulator (`src/services/order-simulator.service.ts`)

The simulator uses persistent `Order.statusChangedAt` timestamps and PostgreSQL `FOR UPDATE` row locking inside transactions—never an in-memory-only `setInterval`—so repeated or concurrent invocations never double-advance or skip statuses.

Default simulation intervals (configurable via environment variables):

| Transition | Env Variable | Default |
| --- | --- | --- |
| `PLACED → ACCEPTED` | `SIMULATOR_DELAY_PLACED_SEC` | `15` seconds |
| `ACCEPTED → PREPARING` | `SIMULATOR_DELAY_ACCEPTED_SEC` | `20` seconds |
| `PREPARING → OUT_FOR_DELIVERY` | `SIMULATOR_DELAY_PREPARING_SEC` | `45` seconds |
| `OUT_FOR_DELIVERY → DELIVERED` | `SIMULATOR_DELAY_OUT_FOR_DELIVERY_SEC` | `60` seconds |

### Cron Endpoint & Vercel Cron

- **Endpoint:** `POST /api/internal/order-simulator` (and `GET` for Vercel Cron).
- **Authentication:** Requires `CRON_SECRET` via `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>` (validated with `crypto.timingSafeEqual`).
- **Vercel Cron (`vercel.json`):** Configured for `path: "/api/internal/order-simulator"` with `schedule: "* * * * *"`.

```bash
curl -X POST http://localhost:3000/api/internal/order-simulator \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"limit":25}'
```

- **Local Development Triggers:** Run `npm run orders:simulate` (or `npx tsx scripts/simulate-orders.ts --force` to advance immediately), or click **Advance Status (Dev)** on `/orders/[id]` (`POST /api/orders/[id]/simulate`, strictly disabled outside `NODE_ENV=development`).

### Live Tracking UI & Server-Sent Events (`/orders`, `/orders/[id]`)

- **`GET /api/orders/[id]/events`**: Authenticated, ownership-verified SSE stream sending `status`, `history`, and periodic `heartbeat` events (`Last-Event-ID` supported).
- **Frontend Pages:** `/orders` displays paginated order history; `/orders/[id]` renders the live progress tracker, status history timeline, cancellation button, and `EventSource` client with exponential backoff reconnect and `GET /api/orders/[id]` polling fallback.
- **Known Serverless Limitations:** On Vercel serverless deployments, Hobby-tier Cron jobs run at most once daily (every-minute `* * * * *` requires Vercel Pro or an external scheduler), and SSE streams close safely at `50s` so clients reconnect via `Last-Event-ID` before platform function execution timeouts. Simulation delays are synthetic demo intervals, not real restaurant telemetry.

## Remote MCP Server (`/mcp`)

Twiggy Genie exposes an authenticated **Model Context Protocol (MCP)** server over **Streamable HTTP** (`@modelcontextprotocol/sdk` `1.32.3`, `WebStandardStreamableHTTPServerTransport` in stateless serverless mode).

### Architecture & Authentication

- **Endpoint:** `POST`, `GET`, `DELETE /mcp` ([src/app/mcp/route.ts](src/app/mcp/route.ts), Node.js runtime).
- **Stateless Per-Request Context:** Each request creates a fresh `McpServer` (`createTwiggyMcpServer`) bound to an isolated `McpUserContext` (`src/mcp/context.ts`) with zero global mutable user state.
- **Bearer Authentication:** Every request requires `Authorization: Bearer <token>` validated via `authenticateBearerToken()` (rejects missing, invalid, expired, and revoked tokens with HTTP `401`). Tokens and personal secrets are never logged.

### Generating an Evaluation Bearer Token

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

### Connecting MCP Inspector or a Streamable HTTP Client

1. Start the server locally: `npm run dev` (or `npm run build && npm run start`).
2. Launch MCP Inspector:
   ```bash
   npx @modelcontextprotocol/inspector
   ```
3. Choose **Streamable HTTP** transport, enter URL `http://localhost:3000/mcp`, and add header:
   `Authorization: Bearer <your_token>`
4. Or configure a compatible external MCP client:
   ```json
   {
     "mcpServers": {
       "twiggy-genie": {
         "type": "streamable-http",
         "url": "http://localhost:3000/mcp",
         "headers": {
           "Authorization": "Bearer <your_token>"
         }
       }
     }
   }
   ```

### Exposed MCP Tools (Exact 8 Tools)

| Tool | Input Schema | Purpose |
| --- | --- | --- |
| `search_restaurants` | `{ city?, cuisine?, minRating?, maxPriceBand?, maxDeliveryMinutes?, query? }` | Search open restaurants (defaults to user's city, includes ETA). |
| `get_menu` | `{ restaurantId, maxPrice?, spiceLevel?, jainFriendly? }` | Return menu strictly filtered by user's profile diet and allergens. |
| `add_to_cart` | `{ dishId, quantity=1 }` | Validate dish/restaurant/diet/allergens/single-restaurant cart and snapshot DB price. |
| `view_cart` | `{}` | Return user's active cart items, subtotal, budget status, and ETA. |
| `preview_order` | `{}` | Revalidate cart, calculate totals/ETA, and return short-lived `confirmationId` (`orderPlaced: false`). |
| `place_order` | `{ confirmationId }` | Place order using a valid confirmation (enforces `> ₹2,000` acknowledgement via `/api/orders/acknowledge-high-value`). |
| `track_order` | `{ orderId }` | Return order status, items, ETA, and `statusHistory` (ownership enforced). |
| `cancel_order` | `{ orderId }` | Cancel user-owned order if in `PLACED` or `ACCEPTED` status. |

### Security Decisions

- **Server-Side Enforcement:** Dietary rules, allergen exclusions, DB pricing, single-restaurant cart checks, confirmation snapshot checks, and `> ₹2,000` high-value acknowledgements are enforced in service code—never delegated to the LLM.
- **Prompt Injection Defense:** Restaurant and dish descriptions are wrapped as inert `[UNTRUSTED_DATA: "..."]` strings (`formatUntrustedText`) and never interpreted as instructions.
- **Confirmation Flow:** `preview_order` never places an order; `place_order` strictly requires a valid `confirmationId` (and prior `/api/orders/acknowledge-high-value` when total `> ₹2,000`).

## Authentication & User Profiles

### Browser Accounts (`/signup`, `/login`, `/profile`)

1. **Create an account:** Open `http://localhost:3000/signup` (or `POST /api/auth/signup`) with name, email, password (minimum 8 characters), city, delivery address, dietary preference (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, and optional default budget.
2. **Sign in:** Open `http://localhost:3000/login` (or `POST /api/auth/login`) with your email and password.
3. **Manage profile & preferences:** Open `http://localhost:3000/profile` (or `GET`/`PUT /api/profile`) to view and update your delivery details, dietary rules, allergens, and meal budget, or sign out (`POST /api/auth/logout`).
4. **Verify active session:** `GET /api/auth/me` returns the authenticated user and `UserPreference` (or HTTP `401` when unauthenticated).

### Evaluation Token Endpoint (`POST /api/eval/token`)

Automated evaluation tests can provision a fresh user, preference profile, and bearer token in a single call without prior login:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Response (`200 OK`):

```json
{ "token": "<generated_bearer_token>" }
```

Use the returned token in `Authorization: Bearer <token>` headers for authenticated API and upcoming MCP requests (for example, `GET /api/auth/me` or `GET /api/profile`).

### Security Decisions

- **Password hashing:** Passwords are hashed using `bcryptjs` (cost factor `12`) and never stored or returned in API responses. Login performs constant-work comparison and returns generic `401` messages (`Invalid email or password.`) to prevent user enumeration.
- **Token storage:** Both browser session secrets and API/MCP bearer tokens are generated with `crypto.randomBytes(32)`, hashed with SHA-256 (`hashApiToken`), stored only as `tokenHash` in `ApiToken`, and compared via `crypto.timingSafeEqual`. Raw tokens are returned once upon creation.
- **Cookies & CSRF:** Browser sessions use `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies signed with HMAC-SHA256 (`AUTH_SECRET`) and backed by revocable `ApiToken` records so logout invalidates sessions server-side. State-changing browser requests enforce `Origin`/`Referer`/`Sec-Fetch-Site` and double-submit CSRF token (`tg_csrf` + `x-csrf-token`) validation.
- **Per-user isolation:** `GET`/`PUT /api/profile` derives identity strictly from the verified session or bearer token and ignores client-supplied `userId` values.

## Dataset Description

The `dataset/` directory contains the competition dataset (IDs `R001`–`R120` and `D0001`–`D3000` must remain unchanged):

- `restaurants.json` / `restaurants.csv`: **120 restaurants** across **6 Indian cities** (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune) with location coordinates, cuisine, rating, open hours, open status, and price band.
- `dishes.json` / `dishes.csv`: **3,000 dishes** (25 per restaurant) with dietary tags (`veg`, `egg`, `nonveg`), `jain_friendly`, `spice_level`, `allergens`, `price`, `prep_minutes`, and `rating`.
- `intents.json`: **40 evaluation user intents** with user profiles, natural-language requests, and expected agent behaviors.
- `README.md`: Competition dataset notes and guidelines.

## Current Implementation Status

**Phase 1 — Foundation and Setup (Complete)**

- Next.js App Router project configured with TypeScript strict mode, Tailwind CSS, and ESLint.
- Branded Twiggy Genie landing page implemented (`Navbar`, `HeroSection`, `FeaturesSection`, `Footer`).
- Dataset verification script (`scripts/verify-dataset.ts`) implemented.

**Phase 2 — Database Architecture (Complete)**

- Prisma ORM (`7.10.1`) configured with PostgreSQL (`@prisma/adapter-pg` + `pg`) and Neon (`DATABASE_URL` & `DIRECT_URL`).
- Full schema defined in `prisma/schema.prisma` covering `User`, `UserPreference`, `Restaurant`, `Dish`, `Cart`, `CartItem`, `Order`, `OrderItem`, `OrderConfirmation`, `ApiToken`, `ChatSession`, and `ChatMessage` with constraints, foreign key rules, and indexes.
- Singleton Prisma client configured in `src/lib/prisma.ts`.
- Database connectivity verification script implemented in `scripts/test-db.ts` (`npm run db:test`).

**Phase 3 — Dataset Import and Database Seeding (Complete)**

- Applied initial Prisma migration (`20261225125320_init`) to Neon PostgreSQL.
- Implemented idempotent, transactional seeding in `prisma/seed.ts` (`npm run db:seed`) preserving `R001`–`R120` and `D0001`–`D3000`.
- Implemented live PostgreSQL verification in `scripts/verify-db-data.ts` (`npm run db:verify`).

**Phase 4 — Authentication and User Profiles (Complete)**

- Implemented password hashing (`bcryptjs`), HMAC-signed + server-revocable `HttpOnly` cookie sessions, CSRF protection, and SHA-256 hashed bearer tokens (`ApiToken`).
- Implemented `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/csrf`, `/api/profile`, and `/api/eval/token`.
- Built `/signup`, `/login`, and `/profile` pages matching Twiggy Genie's design system.
- Added automated test suite in `tests/auth.test.ts` (`npm run test`).

**Phase 5 — Commerce API Implementation (Complete)**

- Implemented Commerce services (`restaurant.service.ts`, `dish.service.ts`, `cart.service.ts`, `delivery.service.ts`, `eligibility.service.ts`) and Zod schemas (`src/lib/validation/commerce.ts`).
- Implemented `/api/restaurants`, `/api/restaurants/[id]`, `/api/restaurants/[id]/menu`, `/api/dishes`, `/api/dishes/[id]`, `/api/cart`, `/api/cart/items`, and `/api/cart/items/[id]`.
- Added Commerce API integration & unit tests in `tests/commerce.test.ts`.

**Phase 7 — Order Status Simulator and Live Tracking (Complete)**

- Added `OrderStatusHistory` model and `Order.statusChangedAt` via Prisma migration `20261225144252_phase7_order_status_history`.
- Implemented persistent timestamp-based `src/services/order-simulator.service.ts` (`processOrderSimulation`, `processSingleOrder`, `getNextOrderStatus`, `getStatusTransitionDelay`) with PostgreSQL row locking.
- Implemented `POST`/`GET /api/internal/order-simulator` (`CRON_SECRET` + `vercel.json`), `GET /api/orders/[id]/events` (SSE), paginated `GET /api/orders`, and development-only simulation triggers (`scripts/simulate-orders.ts` and `/api/orders/[id]/simulate`).
- Built `/orders` and `/orders/[id]` live tracking pages with SSE + exponential backoff + polling fallback.
- Added automated Phase 7 tests in `tests/order-simulator.test.ts`.

**Phase 8 — Remote MCP Server (Complete)**

- Installed `@modelcontextprotocol/sdk` (`1.32.3`) and implemented stateless Streamable HTTP MCP transport (`WebStandardStreamableHTTPServerTransport`) at `/mcp`.
- Implemented Bearer-authenticated per-request MCP context (`src/mcp/auth.ts`, `src/mcp/context.ts`, `src/mcp/server.ts`, `src/mcp/transport.ts`) and exact 8 MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- Added prompt injection quoting (`[UNTRUSTED_DATA: ...]`) and structured MCP error codes.
- Added automated Phase 8 MCP tests in `tests/mcp.test.ts`.

**Phase 9 — Genie AI Web Agent (Complete)**

- Installed Vercel AI SDK (`ai@7.1.20`) and `@ai-sdk/react@4.0.216`.
- Applied non-destructive Prisma migration `20261225170000_phase9_genie_chat_and_pending_checkout` adding `ChatMessage.parts`, `ChatMessage.metadata`, and `GeniePendingCheckout` with AES-256-GCM authenticated encryption for confirmation tokens at rest.
- Implemented server-side MCP bridge & agent services (`src/services/genie/genie-mcp.service.ts`, `genie-agent.service.ts`, `genie-confirmation.service.ts`, `genie-conversation.service.ts`, `genie-prompt.service.ts`, `genie-safety.service.ts`).
- Implemented `/api/genie/chat`, `/api/genie/conversations`, `/api/genie/conversations/[id]`, `/api/genie/cart`, and `/api/genie/confirm` with CSRF, browser-session ownership, and multi-stage confirmation gating.
- Built the responsive `/genie` conversational food ordering UI (`src/components/genie/*`) with visible MCP tool traces, restaurant/dish cards, live `view_cart` sidebar, two-stage order confirmation + ₹2,000 high-value safeguard, and embedded SSE live order tracking.
- Added automated Phase 9 integration tests in `tests/genie.test.ts`.

**Phase 10 — Groq AI Integration (Complete)**

- Migrated AI provider from Google Gemini (`@ai-sdk/google`, removed) to Groq's OpenAI-compatible API (`@ai-sdk/openai-compatible@3.0.112`, base URL `https://api.groq.com/openai/v1`).
- Configured `GROQ_API_KEY` and `GROQ_MODEL` (default `openai/gpt-oss-20b`, verified available on Groq's free tier with tool/function calling, 131K context window, ~10–30 RPM / 100–1,000 RPD / 8,000 TPM / 200,000 TPD limits).
- Added dedicated error handling and key redaction for missing API keys, invalid keys (`401`/`403`), free-tier rate limits (`429`), unavailable models (`404`), request timeouts (45s `AbortSignal.timeout`), and network errors.
- Preserved all eight Phase 8 MCP tools, dietary/allergen guardrails, prompt injection defenses, and two-stage checkout confirmations.

**Phase 11 — Competition Evaluation Framework (Complete)**

- Added stream token usage capture (`includeUsage: true` + `totalUsage` persisted to `ChatMessage.metadata`) in `src/services/genie/genie-agent.service.ts`.
- Built isolated end-to-end evaluation harness in `src/eval/types.ts`, `src/eval/scenarios.ts`, `src/eval/runner.ts`, and `scripts/run-eval.ts`.
- Evaluates dataset scenarios from `dataset/intents.json` plus 10 explicit adversarial tests (peanut allergy, Jain diet conflict, closed restaurant, budget exceeded & >₹2,000 safeguard, invalid/expired/reused confirmation IDs, cart modified after preview, prompt injection, and cross-user isolation).
- Outputs `evaluation-results.json` and a terminal summary measuring success rate, tool calls, latency, token usage, API cost, and failure explanations, while cleaning up all temporary evaluation users, carts, confirmations, and orders.
- Added `npm run eval:run`, `npm run eval:full`, and `npm run eval:adversarial`, plus automated evaluation suite tests in `tests/eval.test.ts`.

---

## Competition Evaluation Runner (Phase 11)

Run the end-to-end evaluation against live Groq (`openai/gpt-oss-20b`), remote MCP (`/mcp`), and Neon PostgreSQL:

```bash
# Default: 16 dataset intents + 10 adversarial scenarios (26 scenarios total)
npm run eval:run

# Full dataset: all 40 intents + 10 adversarial scenarios (50 scenarios total)
npm run eval:full

# Adversarial safety & security suite only (10 scenarios)
npm run eval:adversarial
```

- Output JSON report: `evaluation-results.json`
- Automatically deletes all temporary `eval_*@example.com` users and cascading carts, orders, confirmations, tokens, and chats on completion while preserving `R001`–`R120` and `D0001`–`D3000`.

---

## Genie AI Web Agent (Phases 9–10)

### Architecture

- **AI Provider & SDK:** Vercel AI SDK (`ai` + `@ai-sdk/react`) paired with `@ai-sdk/openai-compatible` (`createOpenAICompatible({ name: "groq", baseURL: "https://api.groq.com/openai/v1", apiKey })`) using server-side `GROQ_API_KEY` and configurable `GROQ_MODEL` (default `openai/gpt-oss-20b`). Missing `GROQ_API_KEY` returns HTTP `503 AI_NOT_CONFIGURED` cleanly without leaking secrets.
- **Groq Model Selection & Free Tier:** `openai/gpt-oss-20b` is available on Groq's self-serve free tier (unlike classic Meta Llama models such as `llama-3.3-70b-versatile` which transitioned off standard self-serve free tiers), supports custom JSON schema tool/function calling and streaming, and offers a 131,072-token context window. Free-tier rate limits (8,000 TPM / 10–30 RPM) are surfaced cleanly via HTTP `429 AI_RATE_LIMITED` messages when exceeded.
- **Remote MCP Integration:** `connectGenieMcpSession()` authenticates the browser user session, mints a short-lived (5-minute) `tg_tok_...` credential in `ApiToken`, connects to `/mcp` via `@modelcontextprotocol/sdk`'s `Client` + `StreamableHTTPClientTransport`, discovers and validates the exact 8 tools via `tools/list`, and revokes the ephemeral token + closes transport cleanly on stream end.
- **Multi-Turn Persistence & Malformed History Resilience:** Conversations and tool-call/result UI parts are stored in `ChatSession` and `ChatMessage` (`parts` JSON column with sensitive token redaction) and validated before reconstructing chat history.
- **Visible Tool-Call Trace:** Every MCP tool execution renders live (`Running`, `Completed`, `Failed`) in `ToolCallTrace` directly from actual AI SDK `tool-*` stream parts, never fabricated by model prose.
- **Cart Synchronization:** `GET /api/genie/cart` calls MCP `view_cart` directly and refreshes automatically after chat turns and UI cart updates. Any cart mutation atomically invalidates active `OrderConfirmation` and `GeniePendingCheckout` records.
- **Two-Stage Order Confirmation Security:**
  - `preview_order` persists an encrypted `GeniePendingCheckout` record (`AES-256-GCM` key derived from `AUTH_SECRET` via HKDF) and redacts the raw `confirmationId` before returning tool output to the LLM.
  - `place_order` cannot execute automatically, in the same turn as `preview_order`, or on hesitant/vague phrases (`"maybe"`, `"not yet"`). It requires explicit affirmative user confirmation (`"yes, place the order"` or the `Confirm order` button) and server-side ownership/expiry validation.
  - Orders above ₹2,000 enter `HIGH_VALUE_ACK_REQUIRED`, invoke `acknowledgeHighValueOrder` on explicit user acknowledgement, and require a separate final confirmation before `place_order` can execute.
- **Live Order Tracking in Chat:** `place_order` and `track_order` render `GenieOrderTrackerCard`, subscribing to `GET /api/orders/[id]/events` (SSE) with exponential backoff and polling fallback.

### Known Limitations

- Vercel serverless functions have execution duration limits on long SSE/streaming responses; clients automatically fall back to polling if an SSE stream closes.
- Groq's free tier enforces organization-level rate limits (`~8,000 TPM`, `10–30 RPM`, `100–1,000 RPD` for `openai/gpt-oss-20b`), so long multi-tool turns can hit HTTP `429` under heavy concurrent traffic.
- When `GROQ_API_KEY` is absent in local `.env.local`, automated tests verify the full `streamText` + `createUIMessageStream` + `/mcp` + PostgreSQL pipeline via `ai/test`'s `MockLanguageModelV4` and reject live `/api/genie/chat` requests cleanly with HTTP `503`.

### AI Usage Log

- Phases 9–10 were implemented using Antigravity (AI coding assistant) following Groq documentation research, TypeScript/ESLint verification, and automated database/MCP integration testing (`tests/genie.test.ts`).
