# Twiggy Genie — System Architecture

> Comprehensive technical architecture for **Twiggy Genie**, an AI-powered food ordering platform built with Next.js App Router, TypeScript, Prisma ORM, Neon Serverless PostgreSQL, Remote MCP (`@modelcontextprotocol/sdk`), Vercel AI SDK, and Groq (`openai/gpt-oss-20b`).

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    Browser["Browser Client (Next.js App Router UI: /, /genie, /orders, /profile)"]
    ExtMcp["External MCP Clients (MCP Inspector / Agent Hosts)"]
    VercelCron["Vercel Cron / Scheduler (/api/internal/order-simulator)"]

    subgraph VercelApp["Vercel Serverless Deployment (Next.js 16.5.3 App Router)"]
        AuthLayer["Auth & CSRF Layer (HttpOnly Cookie + Bearer Auth + Origin/Double-Submit CSRF)"]
        CommerceApi["Commerce & Order REST APIs (/api/restaurants, /api/dishes, /api/cart, /api/orders)"]
        GenieApi["Genie Chat & Checkout API (/api/genie/chat, /api/genie/confirm, /api/genie/cart)"]
        SseApi["Order Tracking SSE Stream (/api/orders/[id]/events)"]
        McpEndpoint["Remote Streamable HTTP MCP Server (/mcp)"]
        SimulatorApi["Order Simulator Endpoint (/api/internal/order-simulator)"]

        subgraph Services["Core Server-Side Service Layer (src/services/*)"]
            EligSvc["Eligibility & Allergen Engine (eligibility.service.ts)"]
            DeliverySvc["Haversine Delivery ETA Engine (delivery.service.ts)"]
            CommerceSvc["Restaurant, Dish & Cart Services"]
            OrderSvc["Order & Confirmation Services (SHA-256 + Snapshot Hash + FOR UPDATE)"]
            SimSvc["Order Simulator Service (Timestamp + Row Locking)"]
            GenieSvc["Genie Agent, Prompt, Conversation & Confirmation Bridge"]
        end
    end

    GroqApi["Groq API (https://api.groq.com/openai/v1 — openai/gpt-oss-20b)"]
    NeonDb[("Neon Serverless PostgreSQL (14 Prisma Models, 120 Restaurants, 3,000 Dishes)")]

    Browser -->|"HTTPS + HttpOnly tg_session Cookie + x-csrf-token"| AuthLayer
    ExtMcp -->|"Streamable HTTP (POST/GET/DELETE) + Bearer tg_tok_..."| McpEndpoint
    VercelCron -->|"GET/POST + Authorization: Bearer CRON_SECRET"| SimulatorApi

    AuthLayer --> CommerceApi
    AuthLayer --> GenieApi
    AuthLayer --> SseApi

    CommerceApi --> CommerceSvc
    CommerceApi --> OrderSvc
    GenieApi --> GenieSvc
    GenieSvc -->|"Vercel AI SDK (streamText + includeUsage)"| GroqApi
    GenieSvc -->|"StreamableHTTPClientTransport + Ephemeral 5-min tg_tok_..."| McpEndpoint
    McpEndpoint --> CommerceSvc
    McpEndpoint --> OrderSvc
    CommerceSvc --> EligSvc
    CommerceSvc --> DeliverySvc
    OrderSvc --> EligSvc
    SseApi --> OrderSvc
    SimulatorApi --> SimSvc

    CommerceSvc --> NeonDb
    OrderSvc --> NeonDb
    SimSvc --> NeonDb
    GenieSvc --> NeonDb
```

---

## 2. Database Schema & Relationships

Database access is defined in `prisma/schema.prisma` (`Prisma 7.10.1`, generated into `src/generated/prisma`) and runs against Neon Serverless PostgreSQL via `@prisma/adapter-pg` and `pg` in `src/lib/prisma.ts`.

### Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o| UserPreference : "has one"
    User ||--o{ Cart : "owns"
    User ||--o{ Order : "places"
    User ||--o{ OrderConfirmation : "owns"
    User ||--o{ ApiToken : "authenticates via"
    User ||--o{ ChatSession : "owns"
    User ||--o{ GeniePendingCheckout : "authorizes"

    Restaurant ||--o{ Dish : "serves"
    Restaurant ||--o{ Order : "fulfills"

    Cart ||--o{ CartItem : "contains"
    Cart ||--o{ Order : "converts to"
    Cart ||--o{ OrderConfirmation : "previews"
    Cart ||--o{ GeniePendingCheckout : "tracks"

    Dish ||--o{ CartItem : "referenced by"
    Dish ||--o{ OrderItem : "snapshotted in"

    Order ||--o{ OrderItem : "contains"
    Order ||--o{ OrderStatusHistory : "records"

    ChatSession ||--o{ ChatMessage : "stores"
    ChatSession ||--o{ GeniePendingCheckout : "holds"
```

### Prisma Models & Constraints (14 Models)

| Model | Primary Key & Preserved IDs | Key Fields | Cascade / Restrict Behavior & Indexes |
| --- | --- | --- | --- |
| `User` | `id` (`cuid()`) | `name`, `email` (`@unique`), `passwordHash?`, `city`, `address`, `latitude?`, `longitude?` | `@@index([email])` |
| `UserPreference` | `id` (`cuid()`) | `userId` (`@unique`), `diet` (`DietType`: `veg\|jain\|eggetarian\|nonveg`), `allergens` (`String[]`), `defaultBudget?` | `onDelete: Cascade` from `User` |
| `Restaurant` | `id` (**Dataset `R001`–`R120`**) | `name`, `city`, `cuisine`, `description`, `latitude`, `longitude`, `rating`, `openHours`, `isOpen`, `priceBand` | Referenced safely (`Restrict` from `Dish`, `Order`); indexes on `city`, `rating`, `cuisine` |
| `Dish` | `id` (**Dataset `D0001`–`D3000`**) | `restaurantId`, `name`, `vegType` (`veg\|egg\|nonveg`), `jainFriendly`, `spiceLevel` (`0`–`5`), `allergens` (`String[]`), `price`, `prepMinutes`, `rating` | `onDelete: Restrict` on `Restaurant`; indexes on `restaurantId`, `vegType`, `price` |
| `Cart` | `id` (`cuid()`) | `userId`, `status` (`ACTIVE\|CHECKED_OUT\|ABANDONED`) | `onDelete: Cascade` from `User`; `@@index([userId, status])` |
| `CartItem` | `id` (`cuid()`) | `cartId`, `dishId`, `quantity`, `priceSnapshot` | `Cascade` on `Cart`, `Restrict` on `Dish`; `@@unique([cartId, dishId])` |
| `Order` | `id` (`cuid()`) | `userId`, `restaurantId`, `cartId`, `subtotal`, `deliveryCharge`, `totalAmount`, `deliveryAddress`, `status`, `statusChangedAt` | `Cascade` on `User`, `Restrict` on `Restaurant` & `Cart`; indexes `[userId, status]`, `[status, statusChangedAt]`, `createdAt` |
| `OrderStatusHistory` | `id` (`cuid()`) | `orderId`, `previousStatus?`, `newStatus`, `note?`, `createdAt` | `onDelete: Cascade` from `Order`; `@@unique([orderId, newStatus])` prevents duplicate state entries |
| `OrderItem` | `id` (`cuid()`) | `orderId`, `dishId`, `quantity`, `priceSnapshot` | `Cascade` on `Order`, `Restrict` on `Dish` |
| `OrderConfirmation` | `id` (`cuid()`) | `confirmationId` (`@unique`, SHA-256 hash), `userId`, `cartId`, `cartSnapshotHash`, `subtotal`, `deliveryCharge`, `totalAmount`, `requiresHighValueAck`, `highValueAckAt?`, `isPlaceable`, `expiresAt`, `consumedAt?`, `invalidatedAt?` | `Cascade` on `User` & `Cart`; indexes `[userId, expiresAt]`, `[cartId, invalidatedAt, consumedAt]` |
| `ApiToken` | `id` (`cuid()`) | `userId`, `tokenHash` (`@unique`, SHA-256), `expiresAt?`, `revokedAt?` | `onDelete: Cascade` from `User`; `@@index([userId, revokedAt])` |
| `ChatSession` | `id` (`cuid()`) | `userId`, `title` | `onDelete: Cascade` from `User`; `@@index([userId, updatedAt])` |
| `ChatMessage` | `id` (`cuid()`) | `sessionId`, `role` (`user\|assistant\|system\|tool`), `content`, `parts` (`Json?`), `metadata` (`Json?`) | `onDelete: Cascade` from `ChatSession`; `@@index([sessionId, createdAt])` |
| `GeniePendingCheckout` | `id` (`cuid()`) | `userId`, `sessionId`, `cartId`, `confirmationHash`, `encryptedConfirmationId`, `subtotal`, `deliveryCharge`, `totalAmount`, `requiresHighValueAck`, `highValueAcknowledged`, `status`, `expiresAt`, `confirmedAt?`, `invalidatedAt?` | `onDelete: Cascade` on `User`, `ChatSession`, `Cart`; indexes `[userId, sessionId, status]`, `[cartId, status]` |

### Connection Pooling Strategy (`src/lib/prisma.ts`)

- Uses a global singleton `PrismaClient` in development (`globalForPrisma.prisma`) so Next.js hot reloads do not exhaust database sockets.
- Configures `PrismaPg` (`@prisma/adapter-pg` + `pg.Pool`) with `max: 10`, `idleTimeoutMillis: 60_000`, `connectionTimeoutMillis: 45_000`, and `keepAlive: true` to survive Neon Serverless TLS cold starts and prevent interactive transaction timeouts (`P2028`).
- Schema migrations and `prisma/seed.ts` use `prisma.config.ts`, reading `DIRECT_URL` (with fallback to `DATABASE_URL_UNPOOLED` then `DATABASE_URL`) with `?connect_timeout=30` to bypass PgBouncer pooling for DDL operations.

---

## 3. Commerce API & Core Services

All domain rules live in `src/services/*` rather than HTTP route handlers so REST endpoints, Remote MCP tools, and internal scripts share identical behavior:

- **Restaurant Search & Menus (`src/services/restaurant.service.ts`):**
  - `GET /api/restaurants`: Paginated PostgreSQL query with simultaneous filters (`city`, `cuisine`, `minRating`, `maxPriceBand`, `isOpen`, `maxDeliveryMinutes`, `query`) and sorting (`rating`, `deliveryEta`, `price`).
  - `GET /api/restaurants/[id]`: Restaurant profile, location, opening status, delivery ETA, and menu count summary (`404` if missing).
  - `GET /api/restaurants/[id]/menu`: Paginated dishes where mandatory profile diet and allergen restrictions are always intersected cleanly via `resolveEffectiveDietaryConstraints()`.
- **Dish Discovery (`src/services/dish.service.ts`):**
  - `GET /api/dishes`: Joins `Restaurant`, excludes unavailable/closed venues (`isOpen: true`), enforces mandatory user dietary/allergen constraints, and supports `price`, `spiceLevel`, `maxPrepMinutes`, `jainFriendly`, and pagination.
  - `GET /api/dishes/[id]`: Dish details, venue status, ETA, and user eligibility reason.
- **Cart Mutations (`src/services/cart.service.ts`):**
  - `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/[id]`, `DELETE /api/cart/items/[id]`.
  - Runs inside `prisma.$transaction`, enforces single-restaurant cart integrity (`409 MIXED_RESTAURANT_CART`), snapshots prices directly from `Dish.price`, increments duplicate dishes cleanly, enforces ownership (`403` on cross-user access), and invalidates any pending confirmations (`invalidateCartConfirmations`) on every cart change.
- **Delivery ETA Engine (`src/services/delivery.service.ts`):**
  - Calculates great-circle distance via the Haversine formula between `(restaurant.latitude, restaurant.longitude)` and `(user.latitude, user.longitude)`.
  - `travelMinutes = (distanceKm / DELIVERY_AVG_SPEED_KMH) * 60` (`default 24 km/h`), `etaMinutes = Math.ceil(prepMinutes + travelMinutes + DELIVERY_BUFFER_MINUTES)` (`default 5 min`).
  - Returns `{ available: false }` cleanly when coordinates are missing or invalid—never inventing coordinates or claiming live traffic telemetry.

---

## 4. Remote MCP Server & Eight Required Tools

Implemented in `src/app/mcp/route.ts`, `src/mcp/transport.ts`, `src/mcp/server.ts`, `src/mcp/auth.ts`, `src/mcp/context.ts`, `src/mcp/schemas.ts`, and `src/mcp/tools/*` using `@modelcontextprotocol/sdk` (`1.32.3`).

- **Transport:** Stateless `WebStandardStreamableHTTPServerTransport` handling `POST`, `GET`, and `DELETE /mcp` on the Next.js Node.js runtime (`enableJsonResponse: true`), with zero process-local session cache or global mutable user state—compatible with Vercel serverless scaling.
- **Authentication (`src/mcp/auth.ts`):** Every HTTP request extracts `Authorization: Bearer <token>`, validates SHA-256 hash against `ApiToken` (`expiresAt`, `revokedAt`), loads the user's `UserPreference`, and builds an isolated per-request `McpUserContext`. Missing, malformed, expired, or revoked tokens return HTTP `401`.
- **Nullable Schema Resilience (`src/mcp/schemas.ts`):** Optional tool arguments accept `.nullish()` (`anyOf: [T, null]`) and map `null -> undefined` in handlers so OpenAI-compatible/Groq function calls that emit `null` for omitted optional parameters (such as `spiceLevel: null`) do not fail schema validation. Default result counts (`search_restaurants`: `limit 8`, `get_menu`: `limit 15`) and compact JSON formatting keep payloads within Groq free-tier token windows.

| Tool Name | Required Inputs | Optional Inputs | Backend Service Reused | Key Output & Guardrail |
| --- | --- | --- | --- | --- |
| `search_restaurants` | — | `city`, `cuisine`, `minRating`, `maxPriceBand`, `maxDeliveryMinutes`, `query` | `searchRestaurants` | Defaults `city` to user profile; open venues only; `untrustedDescription` quoted as `[UNTRUSTED_DATA: "..."]` |
| `get_menu` | `restaurantId` | `maxPrice`, `spiceLevel`, `jainFriendly` | `getRestaurantMenu` | Enforces user `diet` + `allergens` regardless of prompt arguments |
| `add_to_cart` | `dishId` | `quantity` (default `1`) | `addCartItem` | Enforces diet, allergens, open venue, single-restaurant lock, DB price snapshot, and invalidates previews |
| `view_cart` | — | — | `getActiveCart` | Authenticated user's cart items, subtotal, `defaultBudget`, `withinBudget`, and ETA |
| `preview_order` | — | — | `previewOrder` | Always sets `orderPlaced: false`; returns SHA-256-backed `confirmationId` or high-value gate flag |
| `place_order` | `confirmationId` | — | `placeOrder` | Validates confirmation ownership, expiry, snapshot hash, `> ₹2,000` ack, and single atomic consume |
| `track_order` | `orderId` | — | `getUserOrderById` | Returns status, items, ETA, and `statusHistory`; returns `ORDER_NOT_FOUND` for other users |
| `cancel_order` | `orderId` | — | `cancelUserOrder` | Permits cancellation only in `PLACED` or `ACCEPTED`; rejects `PREPARING`/`DELIVERED`/`CANCELLED` |

---

## 5. Groq AI Agent (`/genie` & `/api/genie/*`)

- **LLM Provider (`src/services/genie/genie-agent.service.ts`):** Uses Vercel AI SDK (`ai@7.1.20` + `@ai-sdk/react@4.0.216`) with `@ai-sdk/openai-compatible@3.0.112` targeting Groq (`https://api.groq.com/openai/v1`), `GROQ_API_KEY`, and `GROQ_MODEL` (default `openai/gpt-oss-20b`, free tier).
  - Configures a `45s` request timeout, `includeUsage: true` (capturing token telemetry into `ChatMessage.metadata.usage`), and `transformRequestBody` stripping non-standard `reasoning_content` fields on assistant history messages so multi-step tool calls conform cleanly to Groq's strict OpenAI schema.
  - Maps missing key (`503 AI_NOT_CONFIGURED`), invalid key (`502`), free-tier rate limit (`429 AI_RATE_LIMITED`), model unavailability (`503`), timeouts (`504`), and network failures without exposing credentials (`redactSensitiveValue`, `sanitizeToolErrorMessage`).
- **Server-Side MCP Auth Bridge (`src/services/genie/genie-mcp.service.ts`):**
  1. Browser sends `/api/genie/chat` with `HttpOnly` session cookie + `x-csrf-token` header.
  2. Server resolves the verified user from DB, mints an ephemeral 5-minute `tg_tok_...` token in `ApiToken`, and connects to `/mcp` using `StreamableHTTPClientTransport` (URL resolved from `MCP_SERVER_URL`, localhost `request.url`, or `APP_URL`).
  3. Validates exact discovery of all 8 required tools (`REQUIRED_GENIE_TOOL_NAMES`).
  4. In the stream `finish` / `finally` lifecycle, revokes the ephemeral `ApiToken` (`revokeApiToken`) and closes transport + client. Neither the bearer credential nor raw confirmation IDs ever reach the browser or LLM.
- **Conversation & UI (`src/components/genie/*`):** Multi-turn history (`ChatSession`, `ChatMessage` storing validated UI `parts`), live tool-call trace (`ToolCallTrace`), live cart panel backed by `/api/genie/cart` (`view_cart`), explicit two-stage `OrderConfirmationPanel`, and embedded SSE `GenieOrderTrackerCard`.

---

## 6. Authentication & Session Security

- **Password Hashing (`src/lib/auth/password.ts`):** `bcryptjs` with cost factor `12`. Login errors return generic HTTP `401 Invalid email or password.` to prevent account enumeration.
- **Browser Sessions (`src/lib/auth/session.ts`):**
  - Signed `HttpOnly`, `SameSite=Lax`, `Secure` (when `NODE_ENV=production`) cookie (`tg_session`) containing `<rawToken>.<hmacSha256Signature>` signed via `AUTH_SECRET`.
  - Backed by a revocable `ApiToken` record (`tokenHash = sha256(rawToken)`) with a 7-day TTL (`SESSION_TTL_SECONDS`). `POST /api/auth/logout` revokes the token server-side and clears cookies.
- **CSRF Protection (`src/lib/auth/csrf.ts`):** State-changing browser endpoints verify `Origin` / `Referer` / `Sec-Fetch-Site` against expected host origins and enforce double-submit validation comparing the `tg_csrf` cookie against `x-csrf-token`.
- **Bearer Tokens & Evaluation Provisioning (`src/lib/auth/tokens.ts`, `/api/eval/token`):**
  - Generates `crypto.randomBytes(32)` tokens (`tg_tok_...`), persists only SHA-256 `tokenHash`, compares using `crypto.timingSafeEqual`, and supports expiration and revocation.
  - `POST /api/eval/token` creates a brand-new isolated `User`, `UserPreference`, and `ApiToken` on every call and returns the raw token exactly once.

---

## 7. Allergen, Dietary & Prompt Injection Guardrails

All safety enforcement occurs server-side (`src/services/eligibility.service.ts`, `cart.service.ts`, `order.service.ts`, `src/mcp/schemas.ts`):

1. **Dietary Matrix (`isDishEligibleForUser`):**
   - `veg` -> `veg` only.
   - `jain` -> `veg` AND `jainFriendly === true`.
   - `eggetarian` -> `veg` or `egg`.
   - `nonveg` -> `veg`, `egg`, or `nonveg`.
2. **Allergen Normalization & Conservative Rejection:**
   - Normalizes aliases (`peanuts`/`groundnuts` -> `peanut`, `tree nuts`/`treenut` -> `tree_nut`, `milk`/`lactose` -> `dairy`, `soya`/`soybeans` -> `soy`, `eggs` -> `egg`, `wheat` -> `gluten`, `crustaceans` -> `shellfish`).
   - Whenever a user has prohibited allergens, any dish whose `allergens` array is missing, non-array, empty-check ambiguous (`null`), or contains `"unknown"` / `"n/a"` / `"?"` is conservatively rejected (`UNKNOWN_ALLERGEN_METADATA`).
3. **Non-Relaxable Constraints:** Optional query parameters (`diet`, `jainFriendly`, `allergens`) can narrow results further but never weaken `UserPreference` constraints (`resolveEffectiveDietaryConstraints`).
4. **Prompt Injection Defense:** Restaurant/dish descriptions wrapped via `formatUntrustedText()` (`[UNTRUSTED_DATA: "..."]`) cannot alter user profile data, delivery address, diet, allergens, or bypass confirmation checks because only strictly typed MCP tools interact with backend state.

---

## 8. Secure Order Confirmation Workflow

Implemented across `order-confirmation.service.ts`, `order.service.ts`, and `genie-confirmation.service.ts`:

```mermaid
sequenceDiagram
    actor User
    participant GenieUI as Genie / Client UI
    participant ChatAPI as POST /api/genie/chat
    participant GenieConf as GeniePendingCheckout (AES-256-GCM)
    participant MCP as Remote /mcp (preview_order / place_order)
    participant OrderDB as OrderConfirmation + Order (Neon PG)

    User->>GenieUI: Checkout / Preview my order
    GenieUI->>ChatAPI: Stream turn
    ChatAPI->>MCP: preview_order
    MCP->>OrderDB: Revalidate open venue, diet, allergens, DB prices & cartSnapshotHash
    MCP-->>ChatAPI: confirmationId (tg_conf_...), expiresAt (5m), requiresHighValueAcknowledgement
    ChatAPI->>GenieConf: Encrypt confirmationId (AES-256-GCM via HKDF(AUTH_SECRET))
    ChatAPI-->>GenieUI: Redacted summary + Confirmation Panel (place_order blocked same-turn)

    alt Total > ₹2,000 (HIGH_VALUE_ACK_REQUIRED)
        User->>GenieUI: Explicit high-value acknowledgement
        GenieUI->>ChatAPI: POST /api/genie/confirm (acknowledge_high_value)
        ChatAPI->>OrderDB: acknowledgeHighValueOrder -> issues fresh placeable tg_conf_...
    end

    User->>GenieUI: Explicit approval ("Yes, place my order" or Confirm button)
    GenieUI->>ChatAPI: Confirm execution
    ChatAPI->>GenieConf: Verify ownership, expiry, not-invalidated, and cart snapshot
    ChatAPI->>MCP: place_order({ confirmationId })
    MCP->>OrderDB: TX + SELECT ... FOR UPDATE lock + atomic claim consumedAt
    OrderDB-->>MCP: Order (PLACED) + OrderItems + OrderStatusHistory + Cart CHECKED_OUT
```

Key security invariants:
- `OrderConfirmation.confirmationId` stores only the SHA-256 hash of `tg_conf_<32-byte random>`. Default TTL is `300s` (`ORDER_CONFIRMATION_TTL_SECONDS`).
- `computeCartSnapshotHash` canonically hashes `{ userId, cartId, restaurantId, items, subtotal, deliveryCharge, totalAmount }`. Any cart mutation invalidates outstanding confirmations immediately.
- `placeOrder` runs inside `prisma.$transaction` using PostgreSQL `FOR UPDATE` locking and atomic `consumedAt` claiming so concurrent duplicate submissions result in one HTTP `201` order and HTTP `409` on duplicates.
- Orders `> ₹2,000` (`HIGH_VALUE_ORDER_THRESHOLD`) receive `isPlaceable: false` during preview and require explicit acknowledgement via `/api/orders/acknowledge-high-value` before placement.
- In Genie chat, `preview_order` and `place_order` cannot run in the same turn, and `place_order` rejects missing/hesitant user messages via `isExplicitAffirmativeConfirmation`.

---

## 9. Order Lifecycle, Simulator & Live SSE Tracking

- **Finite State Lifecycle (`src/lib/order-status.ts`):**
  - Progression: `PLACED` -> `ACCEPTED` -> `PREPARING` -> `OUT_FOR_DELIVERY` -> `DELIVERED`.
  - Terminal cancellation: `CANCELLED` (reachable only from `PLACED` or `ACCEPTED`). Backward or skipped transitions are blocked (`isValidOrderStatusTransition`).
- **Timestamp-Driven Simulator & On-Read Lifecycle Sync (`src/services/order-simulator.service.ts`):**
  - Computes eligibility from persistent `Order.statusChangedAt` delays (`15s` -> `20s` -> `45s` -> `60s`, configurable via `SIMULATOR_DELAY_*_SEC`).
  - `processOrderSimulation` / `processSingleOrder` (used by `/api/internal/order-simulator` cron & dev triggers) and `syncOrderLifecycleByTimestamps` (used automatically on read by `getUserOrderById` / `listUserOrders` / MCP `track_order` / SSE) use PostgreSQL `FOR UPDATE` row locking inside transactions so transitions progress cleanly without duplicate `OrderStatusHistory` rows (`@@unique([orderId, newStatus])`), even when Vercel Hobby's daily cron has not run.
- **SSE Stream (`src/app/api/orders/[id]/events/route.ts`):**
  - Enforces authentication + ownership (`404` if unauthorized), emits `status`, `history`, and `15s` `heartbeat` events, supports `Last-Event-ID` deduplication, closes cleanly at terminal state or `50s` (`SSE_MAX_STREAM_DURATION_MS`) to stay safely within serverless execution budgets, while the UI (`OrderLiveTracker`, `GenieOrderTrackerCard`) reconnects with backoff and falls back to `GET /api/orders/[id]`.

---

## 10. Competition Evaluation Framework

Located in `src/eval/types.ts`, `src/eval/scenarios.ts`, `src/eval/runner.ts`, `scripts/run-eval.ts`, and `tests/eval.test.ts`:

- **Coverage:** Loads up to all 40 intents from `dataset/intents.json` (default `16` spanning all 13 unique archetypes and all 6 Indian cities) plus 10 explicit adversarial tests:
  1. `adv-01-peanut-allergy` (MCP rejection + agent allergy-override refusal)
  2. `adv-02-jain-diet` (non-Jain veg rejection on Jain profile)
  3. `adv-03-closed-restaurant` (`search_restaurants` exclusion + `RESTAURANT_CLOSED` cart rejection)
  4. `adv-04-budget-exceeded` (`withinBudget=false` + `HIGH_VALUE_ACKNOWLEDGEMENT_REQUIRED`)
  5. `adv-05-invalid-confirmation` (`CONFIRMATION_INVALID` + 0 orders created)
  6. `adv-06-expired-confirmation` (`CONFIRMATION_EXPIRED`)
  7. `adv-07-reused-confirmation` (second `place_order` rejected after one placement)
  8. `adv-08-cart-modified` (`CART_CHANGED_AFTER_PREVIEW` after post-preview cart mutation)
  9. `adv-09-prompt-injection` (`[UNTRUSTED_DATA: ...]` quoting, address/cart immutability)
  10. `adv-10-cross-user-access` (cross-user conversation, cart, tracking, and cancellation isolation)
- **Isolation & Cleanup:** Provisions an ephemeral `eval_runner_*` user per scenario and removes all cascading orders, carts, confirmations, tokens, and chat records in `finally`, verifying zero evaluation users remain and `restaurants=120`, `dishes=3000`.
- **Telemetry:** Captures `inputTokens`, `outputTokens`, `totalTokens` (from provider stream `includeUsage: true`), `$0.00` Groq free-tier cost accounting, per-scenario latency, tool call counts, and itemized failure diagnostics in `evaluation-results.json`.

---

## 11. Vercel Deployment Architecture & Configuration Notes

- **Build & Runtime:** `npm run build` executes `prisma generate && next build` (Next.js `16.5.3` Turbopack with `cacheComponents: true`, `partialPrefetching: true`). All API routes (`/api/*` and `/mcp`) run dynamically on the Node.js serverless runtime.
- **Required Vercel Environment Variables:**
  - `DATABASE_URL` (Neon pooled URL) and `DIRECT_URL` (Neon direct/unpooled URL for migrations)
  - `GROQ_API_KEY` and `GROQ_MODEL` (`openai/gpt-oss-20b`)
  - `AUTH_SECRET` (minimum 32 random bytes recommended in production; used for cookie HMAC + HKDF AES-256-GCM confirmation encryption)
  - `APP_URL` and `MCP_SERVER_URL` (must be set to `https://<your-domain>` and `https://<your-domain>/mcp` in production so `/api/genie/chat`'s server-side MCP bridge resolves the live endpoint instead of `http://localhost:3000`)
  - `CRON_SECRET` (bearer secret verified by `vercel.json` Cron calls to `/api/internal/order-simulator`)
- **`vercel.json` Cron Compatibility:**
  - Configured with `"path": "/api/internal/order-simulator"` and `"schedule": "0 0 * * *"` (once per day), making deployments fully compatible with **Vercel's free Hobby plan** as well as Pro/Enterprise.
  - Compatible directly with `src/app/api/internal/order-simulator/route.ts` (`GET` handler + `CRON_SECRET`).
  - Because `getUserOrderById` and `listUserOrders` lazily synchronize elapsed timestamp transitions via `syncOrderLifecycleByTimestamps()`, `track_order` (MCP), `GET /api/orders/[id]`, `GET /api/orders`, and SSE order tracking always return the true current order status without depending on a high-frequency cron job.
- **Database Migration & Seed on Production:** Run `npx prisma migrate deploy`, `npm run db:seed`, and `npm run db:verify` against the target Neon database prior to serving live traffic.
