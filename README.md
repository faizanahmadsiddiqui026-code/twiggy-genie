# Twiggy Genie

**Your cravings. Your preferences. Your Genie.**

Repository: <https://github.com/faizanahmadsiddiqui026-code/twiggy-genie>  
Technical Architecture: [ARCHITECTURE.md](./ARCHITECTURE.md)

## Project Overview

Twiggy Genie is an AI-powered food ordering platform built across four integrated layers:

1. **Food Commerce Backend** — Restaurant search, filtered menus, Haversine delivery ETA, cart validation, and transactional order checkout backed by Neon Serverless PostgreSQL and Prisma ORM (`7.10.1`).
2. **Remote MCP Server (`/mcp`)** — Stateless Streamable HTTP Model Context Protocol server powered by the official `@modelcontextprotocol/sdk` (`1.32.3`), exposing eight strictly typed, bearer-authenticated commerce tools.
3. **Genie Ordering Assistant (`/genie`)** — Conversational AI web agent powered by Vercel AI SDK and **Groq** (`openai/gpt-oss-20b` default model) that calls the remote MCP server via ephemeral user-scoped bearer credentials while enforcing mandatory dietary, allergen, budget, and two-stage confirmation guardrails in backend code.
4. **Web Application** — Responsive Next.js App Router storefront, authentication/profile portal (`/signup`, `/login`, `/profile`), live SSE order tracking (`/orders`, `/orders/[id]`), and interactive Genie workspace (`/genie`).

## Technology Stack

- **Framework:** Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript (strict mode)
- **Styling:** Tailwind CSS `4.3.3`
- **AI Provider & SDK:** Groq OpenAI-compatible API (`https://api.groq.com/openai/v1`, default `openai/gpt-oss-20b`) via Vercel AI SDK (`ai@7.1.20`, `@ai-sdk/react@4.0.216`, `@ai-sdk/openai-compatible@3.0.112`)
- **MCP Integration:** Official MCP TypeScript SDK (`@modelcontextprotocol/sdk@1.32.3`, `WebStandardStreamableHTTPServerTransport`)
- **Validation:** Zod (`3.25.x`)
- **Database & ORM:** Neon Serverless PostgreSQL + Prisma ORM (`7.10.1` with `@prisma/adapter-pg` and `pg`)
- **Deployment Target:** Vercel + Neon PostgreSQL

## Prerequisites

- Node.js `>= 20.x` (verified on Node.js `v24.18.0`)
- npm `>= 10.x`
- A Neon PostgreSQL database (`DATABASE_URL` pooled and `DIRECT_URL` direct)
- A Groq API key from [Groq Console](https://console.groq.com/keys)

## Installation Steps

1. Install dependencies (automatically generates Prisma Client into `src/generated/prisma` via `postinstall`):

   ```bash
   npm install
   ```

2. Create a local environment file from the example template:

   ```bash
   cp .env.example .env.local
   ```

   Never commit `.env`, `.env.local`, `.env.production`, or private credentials.

3. Verify the competition dataset integrity:

   ```bash
   npm run verify:dataset
   ```

## Neon Database & Environment Setup

This project uses [Neon](https://neon.com) Serverless PostgreSQL with Prisma ORM (`prisma/schema.prisma` and `prisma.config.ts`).

1. **Pull Neon environment variables** (optional if configured manually in `.env.local`):

   ```bash
   neon env pull
   ```

2. **Environment variables (see `.env.example`):**

   | Variable | Purpose |
   | --- | --- |
   | `DATABASE_URL` | Pooled Neon PostgreSQL connection string used by `src/lib/prisma.ts` (`@prisma/adapter-pg`). |
   | `DIRECT_URL` | Direct (non-pooled) Neon PostgreSQL URL used by Prisma CLI migrations (`prisma.config.ts`, falls back to `DATABASE_URL_UNPOOLED`). |
   | `GROQ_API_KEY` | Server-side Groq API key (`https://api.groq.com/openai/v1`). Never exposed via `NEXT_PUBLIC_*`. |
   | `GROQ_MODEL` | Groq free-tier tool-calling model ID (default: `openai/gpt-oss-20b`). |
   | `AUTH_SECRET` | Server secret for HMAC session signing and HKDF AES-256-GCM confirmation encryption. |
   | `APP_URL` | Public base URL (`http://localhost:3000` locally; `https://<app>.vercel.app` in production). |
   | `MCP_SERVER_URL` | Remote Streamable HTTP MCP URL (`http://localhost:3000/mcp` locally; `https://<app>.vercel.app/mcp` in production). |
   | `DELIVERY_AVG_SPEED_KMH` | Delivery speed for Haversine ETA calculations (default: `24`). |
   | `DELIVERY_BUFFER_MINUTES` | Dispatch/handoff buffer added to ETA (default: `5`). |
   | `ORDER_CONFIRMATION_TTL_SECONDS` | Order preview confirmation expiry in seconds (default: `300`). |
   | `CRON_SECRET` | Bearer secret protecting `/api/internal/order-simulator` (matches Vercel Cron `Authorization` header). |
   | `SIMULATOR_DELAY_PLACED_SEC` | Simulated `PLACED -> ACCEPTED` interval (default: `15`). |
   | `SIMULATOR_DELAY_ACCEPTED_SEC` | Simulated `ACCEPTED -> PREPARING` interval (default: `20`). |
   | `SIMULATOR_DELAY_PREPARING_SEC` | Simulated `PREPARING -> OUT_FOR_DELIVERY` interval (default: `45`). |
   | `SIMULATOR_DELAY_OUT_FOR_DELIVERY_SEC` | Simulated `OUT_FOR_DELIVERY -> DELIVERED` interval (default: `60`). |

## Prisma & Database Commands

| Command | Description |
| --- | --- |
| `npm run db:validate` | Validate `prisma/schema.prisma` |
| `npm run db:generate` | Generate the Prisma Client into `src/generated/prisma` |
| `npm run db:seed` | Import `restaurants.json` (`R001`–`R120`) and `dishes.json` (`D0001`–`D3000`) idempotently |
| `npm run db:verify` | Verify live Neon DB counts (`120` restaurants, `3,000` dishes, `0` invalid refs, diets & allergens) |
| `npm run db:test` | Test live Neon PostgreSQL connectivity (`scripts/test-db.ts`) |
| `npx prisma migrate dev` | Create/apply development migrations against Neon |
| `npx prisma migrate deploy` | Apply committed migrations in staging/production |
| `npx prisma studio` | Launch Prisma Studio to inspect tables and rows |

### Dataset Import & Safe Reseeding

1. `prisma/seed.ts` validates `dataset/restaurants.json` and `dataset/dishes.json` with Zod (`src/lib/dataset.ts`), preserves original primary IDs (`R001`–`R120`, `D0001`–`D3000`) and `spice_level` values (`0`–`5`), normalizes allergen arrays, and seeds restaurants before dishes inside a transaction.
2. Re-running `npm run db:seed` is idempotent: it uses bulk `createMany({ skipDuplicates: true })` and safe primary-key updates while leaving `User`, `UserPreference`, `Cart`, `Order`, `OrderConfirmation`, `ApiToken`, `ChatSession`, `ChatMessage`, and `GeniePendingCheckout` rows untouched.

## Development & Test Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server at `http://localhost:3000` |
| `npm run build` | Generate Prisma Client and run Next.js production build |
| `npm run start` | Start the Next.js production server |
| `npm run typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across the repository |
| `npm run test` | Run all 7 integration suites (`auth`, `commerce`, `orders`, `order-simulator`, `mcp`, `genie`, `eval`) — 37 tests total |
| `npm run eval:run` | Run live Competition Evaluation (16 intents across all 6 cities + 10 adversarial tests = 26 scenarios) |
| `npm run eval:full` | Run live Competition Evaluation over all 40 dataset intents + 10 adversarial tests (50 scenarios) |
| `npm run eval:adversarial` | Run the 10 explicit adversarial safety & security scenarios |
| `npm run orders:simulate` | Manually advance eligible orders in development (`--force` skips delay timers) |
| `npm run verify:dataset` | Validate `dataset/` files, schemas, counts, and IDs locally |

## Commerce API

All commerce business logic lives in `src/services/restaurant.service.ts`, `dish.service.ts`, `cart.service.ts`, `delivery.service.ts`, and `eligibility.service.ts`.

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/restaurants` | Optional | Paginated search (`city`, `cuisine`, `minRating`, `maxPriceBand`, `isOpen`, `maxDeliveryMinutes`, `sortBy=rating\|deliveryEta\|price`, `page`, `limit`). |
| `GET /api/restaurants/[id]` | Optional | Restaurant profile, location, open status, ETA, and menu count summary (`404` if unknown). |
| `GET /api/restaurants/[id]/menu` | Optional (enforces stored profile when authenticated) | Paginated menu (`diet`, `allergens`, `minPrice`, `maxPrice`, `spiceLevel`, `jainFriendly`, `sortBy`, `page`, `limit`). |
| `GET /api/dishes` | Optional (enforces stored profile when authenticated) | Search dishes across open restaurants with diet, allergen, price, spice, prep-time, and rating filters. |
| `GET /api/dishes/[id]` | Optional | Dish metadata, restaurant info, delivery ETA, and eligibility flag. |
| `GET /api/cart` | Required (`401`) | Fetch active cart, DB price snapshots, subtotal, budget comparison, and delivery ETA. |
| `POST /api/cart/items` | Required (`401`) | Add `{ dishId, quantity }` after server-side open-venue, diet, allergen, and single-restaurant cart checks. |
| `PATCH /api/cart/items/[id]` | Required (`401` / `403`) | Update quantity after revalidating guardrails; invalidates active order confirmations. |
| `DELETE /api/cart/items/[id]` | Required (`401` / `403`) | Remove cart item and invalidate active order confirmations. |

## Authentication & Backend Safety

- **Browser & API Authentication:** Passwords hashed via `bcryptjs` (cost factor `12`). Browser sessions use `HttpOnly`, `SameSite=Lax`, `Secure` (production) HMAC-signed `tg_session` cookies backed by revocable SHA-256 `ApiToken` hashes (`src/lib/auth/*`). State-changing browser requests enforce origin checks + double-submit `tg_csrf` / `x-csrf-token` validation.
- **Bearer Tokens & `/api/eval/token`:** `POST /api/eval/token` provisions a fresh isolated `User`, `UserPreference`, and `tg_tok_...` bearer token (stored only as a SHA-256 `tokenHash`) on every call:

  ```bash
  curl -X POST http://localhost:3000/api/eval/token \
    -H "Content-Type: application/json" \
    -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
  ```

- **Dietary & Allergen Guardrails (`eligibility.service.ts`):**
  - `veg`: only `veg` dishes; `jain`: `veg` + `jainFriendly = true`; `eggetarian`: `veg` + `egg`; `nonveg`: `veg`, `egg`, `nonveg`.
  - Allergen aliases (`peanuts`/`groundnuts` -> `peanut`, `tree nuts` -> `tree_nut`, `milk`/`lactose` -> `dairy`, `soya` -> `soy`, `eggs` -> `egg`, `wheat` -> `gluten`, `crustaceans` -> `shellfish`) are canonicalized, and missing/unknown allergen metadata is conservatively rejected (`UNKNOWN_ALLERGEN_METADATA`).
  - Stored `UserPreference` constraints can never be relaxed via HTTP query parameters, tool inputs, or LLM prompts.
- **Prompt Injection Defense:** Restaurant and dish descriptions are returned wrapped inside `[UNTRUSTED_DATA: "..."]` strings (`formatUntrustedText`), and all state mutations (address, cart, diet, order placement) require authenticated service calls rather than model assertions.

## Remote MCP Server (`/mcp`)

- **SDK & Transport:** `@modelcontextprotocol/sdk` (`1.32.3`) using stateless `WebStandardStreamableHTTPServerTransport` at `POST`, `GET`, and `DELETE /mcp` (`src/app/mcp/route.ts`, Node.js runtime).
- **Zero Global Mutable State:** Every incoming `/mcp` request authenticates `Authorization: Bearer <token>` via `authenticateBearerToken()`, builds an isolated `McpUserContext`, and binds a fresh `McpServer` instance (`createTwiggyMcpServer`).
- **Exact Eight Exposed Tools (`src/mcp/tools/*`):**

  | Tool | Input Schema | Purpose |
  | --- | --- | --- |
  | `search_restaurants` | `{ city?, cuisine?, minRating?, maxPriceBand?, maxDeliveryMinutes?, query? }` | Search open restaurants in the user's city (or requested city) with ETA & untrusted description quoting. |
  | `get_menu` | `{ restaurantId, maxPrice?, spiceLevel?, jainFriendly? }` | Fetch eligible dishes filtered strictly by stored profile diet & allergens. |
  | `add_to_cart` | `{ dishId, quantity=1 }` | Validate safety guardrails, enforce single-restaurant cart rule, and snapshot DB prices. |
  | `view_cart` | `{}` | Return user's cart, item subtotals, default budget status, and delivery ETA. |
  | `preview_order` | `{}` | Revalidate cart, generate SHA-256-backed `tg_conf_...` token (`5m` TTL), set `orderPlaced: false`, and flag `> ₹2,000`. |
  | `place_order` | `{ confirmationId }` | Consume confirmation atomically (`SELECT ... FOR UPDATE`), enforce `> ₹2,000` ack, create `Order` (`PLACED`). |
  | `track_order` | `{ orderId }` | Return current status, items, ETA, and `OrderStatusHistory` (ownership-enforced `404` otherwise). |
  | `cancel_order` | `{ orderId }` | Cancel user-owned orders in `PLACED` or `ACCEPTED` status cleanly. |

## Order Management, Simulator & Live Tracking

- **Secure Checkout (`src/services/order.service.ts`, `order-confirmation.service.ts`):**
  - `POST /api/orders/preview` issues a `tg_conf_...` token stored only as SHA-256 (`300s` expiry), bound to user, cart, and canonical `cartSnapshotHash`.
  - Orders `> ₹2,000` receive `requiresHighValueAcknowledgement: true` and require `POST /api/orders/acknowledge-high-value` before `POST /api/orders` accepts placement.
  - Any cart mutation immediately invalidates active confirmations (`invalidatedAt`).
- **Lifecycle & Simulator (`order-simulator.service.ts`):**
  - `PLACED -> ACCEPTED (15s) -> PREPARING (20s) -> OUT_FOR_DELIVERY (45s) -> DELIVERED (60s)` plus terminal `CANCELLED`.
  - Driven by persistent `Order.statusChangedAt` timestamps + PostgreSQL `FOR UPDATE` locking + `@@unique([orderId, newStatus])` on `OrderStatusHistory`.
- **Cron & Tracking Compatibility:**
  - `GET`/`POST /api/internal/order-simulator` verified via `CRON_SECRET` (`crypto.timingSafeEqual`) with daily Vercel Cron schedule `"0 0 * * *"` in `vercel.json` (Vercel Hobby-plan compatible).
  - Order reads (`track_order` MCP tool, `GET /api/orders`, `GET /api/orders/[id]`, and `GET /api/orders/[id]/events` SSE) invoke `syncOrderLifecycleByTimestamps()` on-demand so elapsed transitions progress accurately (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`) even if the daily cron has not executed yet.

## Genie AI Web Agent (`/genie`)

- **Model & Provider:** Groq OpenAI-compatible API (`createOpenAICompatible` with `https://api.groq.com/openai/v1`), configured via `GROQ_API_KEY` and `GROQ_MODEL` (default `openai/gpt-oss-20b`), with `45s` timeout, `includeUsage: true` token persistence, and `reasoning_content` stripping in `transformRequestBody`.
- **Remote MCP Bridge (`genie-mcp.service.ts`):** Authenticates the browser user session, mints a short-lived (5-minute) `tg_tok_...` credential in `ApiToken`, calls `/mcp` over `StreamableHTTPClientTransport`, validates the 8 tools, and revokes the ephemeral token + closes the client when the stream finishes.
- **Two-Stage Confirmation Gate (`genie-confirmation.service.ts`):** `preview_order` encrypts the raw confirmation ID via AES-256-GCM (HKDF derived from `AUTH_SECRET`) into `GeniePendingCheckout` and redacts it from LLM output. `place_order` cannot execute automatically or in the same turn as `preview_order`, requiring explicit affirmative consent (and a separate acknowledgement flow above `₹2,000`).

## Competition Evaluation Framework & Observed Results

The evaluation framework (`src/eval/*`, `scripts/run-eval.ts`) tests real end-to-end flows with isolated temporary `eval_runner_*` users and cleans up all evaluation rows afterward (`restaurants=120`, `dishes=3000`, `leftoverEvalUsers=0`).

### Verification & Automated Test Suite

- `npx prisma validate` — **Pass**
- `npm run typecheck` (`tsc --noEmit`) — **Pass**
- `npm run lint` (`eslint`) — **Pass**
- `npm run build` (`prisma generate && next build`) — **Pass** (`30` routes compiled cleanly)
- `npm run db:verify` — **Pass** (`120` restaurants, `3,000` dishes, `0` invalid references)
- `npm run test` — **37/37 tests passing across 17 suites** (`tests/auth.test.ts`, `commerce.test.ts`, `orders.test.ts`, `order-simulator.test.ts`, `mcp.test.ts`, `genie.test.ts`, `eval.test.ts`), including deterministic verification of all 10 adversarial checks against Neon PostgreSQL and `/mcp`.

### Live Groq Evaluation Runs (`npm run eval:run`, 26 Scenarios)

| Run & Model | Scenarios Passed | Intents | Adversarial | Tool Calls | Avg Latency | Tokens Used | Est. API Cost | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1. `openai/gpt-oss-20b` (initial pre-trim) | **16/26** (`61.54%`) | `8/16` (`#1–#7`, `#11`) | `8/10` | `49` (`1.88/scen.`) | `99,153ms` | `134,529` | `$0.00` | Passed `intent-01`–`intent-07` cleanly until hitting Groq's daily `200,000 TPD` limit at `intent-08` |
| 2. `openai/gpt-oss-120b` (after payload trim) | **20/26** (`76.92%`) | `12/16` | `8/10` | `60` (`2.31/scen.`) | `61,406ms` | `148,197` (`138,628` in / `9,569` out) | `$0.00` | Zero TPD exhaustion; surfaced 6 edge bugs (`spiceLevel: null`, Neon TCP drops, `adv-08` prompt clarity, `adv-09` refusal regex) |
| 3. `qwen/qwen3.8-27b` (post-fix, current [evaluation-results.json](file:///e:/twiggy-genie/evaluation-results.json)) | **16/26** (`61.54%`) | `9/16` (incl. `intent-07`) | `7/10` | `73` (`2.81/scen.`) | `126,530ms` | `177,635` (`171,547` in / `6,088` out) | `$0.00` | Confirmed `.nullish()` fix (`intent-07` passed); failed multi-step checkouts (`intent-01`, `02`, `08`) on `7,000 ITPM` (`413`) and hit `200,000 TPD` at `intent-13` |

### Known Limitations

- **Groq Free-Tier Rate Limits:** Free-tier accounts enforce per-model caps (`100 RPD`, `200,000 TPD`, `8,000 TPM` on `openai/gpt-oss-20b`/`120b`; `7,000 ITPM` on `qwen/qwen3.8-27b`), so running 26+ multi-turn scenarios back-to-back can exhaust daily quota cleanly surfaced as HTTP `429`. Once `openai/gpt-oss-20b` daily quota resets (~24h), `npm run eval:run` runs against the configured default model.
- **Vercel Deployment Notes:**
  - Set `APP_URL` and `MCP_SERVER_URL` to your production `https://<domain>` / `https://<domain>/mcp` URLs in Vercel Environment Variables so `/api/genie/chat` reaches `/mcp` in production.
  - [vercel.json](./vercel.json) configures `GET /api/internal/order-simulator` on `"0 0 * * *"` (once per day) for full **Vercel Hobby** plan compatibility. Live order tracking (`track_order`, `/api/orders/[id]`, `/orders`, and SSE) independently advances eligible status transitions using persisted `statusChangedAt` timestamps even when the daily cron has not run.
  - SSE order tracking closes streams safely at `50s` within serverless function duration limits; UI clients automatically reconnect via `Last-Event-ID` or fall back to polling.

## Dataset Description

The `dataset/` directory preserves competition IDs `R001`–`R120` and `D0001`–`D3000`:

- `restaurants.json` / `restaurants.csv`: **120 restaurants** across **6 cities** (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune).
- `dishes.json` / `dishes.csv`: **3,000 dishes** (25 per restaurant) with dietary tags, `jain_friendly`, `spice_level` (`0`–`5`), allergens, price, prep minutes, and ratings.
- `intents.json`: **40 evaluation scenarios** covering preferences, allergies, clarify handling, prompt injection, and high-value guardrails.

## Deployment

Deployed using Vercel.
