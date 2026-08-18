# Inventory Management System

A small inventory + warehouse + order management backend built with **Express 5**, **Prisma 7**, and **PostgreSQL** — modeled as a service layer over atomic, transaction-threaded inventory primitives.

[![GitHub](https://img.shields.io/badge/GitHub-Abaidullah9%2FInventory--Management--System-181717?logo=github&logoColor=white)](https://github.com/Abaidullah9/Inventory-Management-System)
[![version](https://img.shields.io/github/package-json/v/Abaidullah9/Inventory-Management-System)](https://github.com/Abaidullah9/Inventory-Management-System/blob/master/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://github.com/Abaidullah9/Inventory-Management-System)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://github.com/Abaidullah9/Inventory-Management-System)
[![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)](https://github.com/Abaidullah9/Inventory-Management-System)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)](https://github.com/Abaidullah9/Inventory-Management-System)
[![License](https://img.shields.io/badge/license-ISC-green)](https://github.com/Abaidullah9/Inventory-Management-System/blob/master/package.json)

## Live demo

No public deployment yet — the API runs locally, and you can be poking at it in about two minutes:

1. **Clone** — `git clone https://github.com/Abaidullah9/Inventory-Management-System.git`
2. **Run** (needs Node ≥ 20 and PostgreSQL — see [Getting Started](#getting-started)):
   ```bash
   npm install && npm run db:migrate && npm run db:seed && npm run dev
   ```
3. **Open the interactive docs** — http://localhost:5000/api/docs (Swagger UI; every endpoint is tryable from the browser).
4. **Log in** as the seeded admin (`admin@example.com` / `admin123`), place → pay → ship → deliver an order, then watch every stock change appear in the audit trail at `GET /api/inventory/movements`.

For ready-to-run requests, import the [Postman collection](postman/) or follow the [API reference](#api-reference) below.

## Features

- **Atomic stock primitives** — every stock mutation is a single `UPDATE ... RETURNING` with its guard in the `WHERE` clause, so concurrent writers serialize on the Postgres row lock (no overselling, proven by tests).
- **Full order lifecycle** — place → pay → ship → deliver, with reservations, backorders, and a strict status state machine.
- **Purchasing & transfers** — purchase orders with weighted-average-cost receiving; inter-location transfers that carry the source cost basis.
- **Complete audit trail** — every stock change writes a `StockMovement` with a reference id/type and performer, traceable end to end.
- **Role-based access** — `ADMIN` / `STAFF` / `CUSTOMER` with JWT auth (bcrypt password hashing, 7-day tokens).
- **Background jobs** — reservation expiry (releases stock back to available) and low-stock alerts via `node-cron` + an in-process event bus.
- **Ops-ready** — `GET /api/health` DB probe, pino structured logging, Zod validation on every body/param/query.

## Tech Stack

- **Runtime:** Node.js + TypeScript (strict)
- **API:** Express 5, Zod validation
- **DB:** PostgreSQL via Prisma 7 (multi-file schema in `backend/models/*.prisma`)
- **Auth:** bcrypt + JWT, role-based guards (ADMIN / STAFF / CUSTOMER)
- **Testing:** Vitest (concurrency + rollback suites)
- **Jobs:** node-cron (reservation expiry, low-stock alerts), in-process event bus

## Getting Started

### Prerequisites

- Node.js ≥ 20
- PostgreSQL running locally (default connection: `postgresql://postgres:postgres@localhost:5432/ims_db`)

### Setup

```bash
npm install
cp .env.example .env   # set DATABASE_URL, JWT_SECRET, PORT
npm run db:generate    # generate the Prisma client
npm run db:migrate     # apply migrations (or `prisma migrate deploy`)
npm run db:seed        # creates admin + sample data (idempotent)
npm run dev            # nodemon on http://localhost:5000
```

### Environment variables

| Variable                 | Required | Default                | Purpose                                    |
| ------------------------ | -------- | ---------------------- | ------------------------------------------ |
| `DATABASE_URL`           | ✅       | —                      | PostgreSQL connection string               |
| `JWT_SECRET`             | ✅       | `dev-secret-change-me` | JWT signing secret (change for production) |
| `PORT`                   | —        | `5000`                 | HTTP port                                  |
| `RESERVATION_TTL_MINUTES` | —        | `30`                   | How long order reservations stay valid     |
| `LOG_LEVEL`              | —        | `info`                 | pino level: trace \| debug \| info \| warn \| error |

### Seeded data

`npm run db:seed` is idempotent — it creates:

| Kind       | Value                                        |
| ---------- | -------------------------------------------- |
| Admin user | `admin@example.com` / `admin123` (ADMIN)     |
| Suppliers  | ABC Electronics, Tech Distributors           |
| Locations  | Main Warehouse (priority 0), Downtown Retail (priority 1) |
| Products   | iPhone 15 128GB (1 on hand), MacBook Air 13 (25), Wireless Mouse (50, backorder OK) — all at Main Warehouse |

## Scripts

| Script            | What it does                              |
| ----------------- | ----------------------------------------- |
| `npm run dev`     | nodemon dev server                        |
| `npm run build`   | `tsc` emit to `dist/`                     |
| `npm run typecheck` | `tsc --noEmit`                          |
| `npm test`        | Vitest (concurrency spike + rollback suites) |
| `npm run db:migrate` | `prisma migrate dev --schema backend/models` |
| `npm run db:generate` | `prisma generate --schema backend/models` |
| `npm run db:seed` | idempotent seed                           |
| `npm run db:studio` | Prisma Studio UI                         |

---

## API Reference

> **Interactive docs:** run the server and open **http://localhost:5000/api/docs** (Swagger UI).
> The raw OpenAPI 3.0 spec (single source of truth in `backend/openapi.ts`) is also served at `/api/docs/swagger.json`.
> A ready-to-import Postman collection lives in [`postman/`](postman/).

### Conventions

- **Base URL:** `http://localhost:5000/api`
- **Auth:** send `Authorization: Bearer <token>` on protected routes. Tokens come from register/login and expire after **7 days**.
- **Success shape:** `{ "success": true, "data": ... }`
- **Error shape:** `{ "success": false, "message": "..." }`
- All IDs are UUID strings; dates are ISO-8601.
- Public read endpoints return only `isActive` records; delete is a soft delete (`isActive = false`).

### Error reference

| Status | Meaning                                                                 |
| ------ | ----------------------------------------------------------------------- |
| 400    | Validation error (Zod), invalid quantity, over-receiving a PO line      |
| 401    | Missing/invalid token, bad email or password                            |
| 403    | Wrong role, or a customer accessing another customer's order            |
| 404    | Resource not found (product, supplier, location, order, PO, transfer…)  |
| 409    | Insufficient stock, reservation mismatch, illegal state transition, duplicate email / unique conflict |
| 500    | Unexpected server error                                                 |

### Health

#### `GET /api/health` — public

Liveness/readiness probe: pings the database and reports process uptime.

```bash
curl http://localhost:5000/api/health
```

```json
{ "success": true, "data": { "status": "ok", "db": "connected",
  "uptime": 3600.42, "uptimeHuman": "1h 0m 4s",
  "timestamp": "2026-08-18T07:28:52.958Z" } }
```

Returns **503** with `status: "degraded"` and `db: "unreachable"` when the database cannot be reached.

### Auth

#### `POST /api/auth/register` — public → `201`

Body: `{ "email": string, "password": string }`

Self-registration always creates a `CUSTOMER` (never staff/admin). Duplicate email → `409`.

```bash
curl -X POST http://localhost:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"customer@example.com","password":"secret123"}'
```

```json
{ "success": true, "data": {
    "user": { "id": "…", "email": "customer@example.com", "role": "CUSTOMER", "isActive": true, "createdAt": "…" },
    "token": "eyJhbGciOiJIUzI1NiIs…" } }
```

#### `POST /api/auth/login` — public → `200`

Body: `{ "email": string, "password": string }` — same response shape. Bad credentials → `401`.

```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"admin123"}'
```

Grab the token for later examples:

```bash
TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"admin123"}' \
  | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).data.token))")
```

### Catalog

Products, suppliers, and locations share the same CRUD pattern: reads are **public**, creates/updates are **STAFF+**, deletes are **ADMIN** only (soft delete).

#### Products

| Method | Path            | Auth          | Body / Notes                                              |
| ------ | --------------- | ------------- | --------------------------------------------------------- |
| GET    | `/products`     | public        | Active products, newest first                             |
| GET    | `/products/:id` | public        | —                                                         |
| POST   | `/products`     | ADMIN, STAFF  | `sku`, `name`, `description?`, `price`, `allowBackorder?` |
| PUT    | `/products/:id` | ADMIN, STAFF  | same body as POST                                         |
| DELETE | `/products/:id` | ADMIN         | soft delete                                               |

Body schema:

```json
{ "sku": "MOUSE-WL-002", "name": "Wireless Mouse 2",
  "description": "Bluetooth, USB-C", "price": 5499, "allowBackorder": false }
```

- `sku`, `name` — required strings
- `description` — optional string or `null`
- `price` — required number > 0 (numeric string accepted, e.g. `"5499.00"`)
- `allowBackorder` — optional boolean, default `false`

```bash
curl -X POST http://localhost:5000/api/products \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"sku":"MOUSE-WL-002","name":"Wireless Mouse 2","price":5499}'
```

#### Suppliers

| Method | Path            | Auth          | Body                                        |
| ------ | --------------- | ------------- | ------------------------------------------- |
| GET    | `/suppliers`    | public        | —                                           |
| GET    | `/suppliers/:id`| public        | —                                           |
| POST   | `/suppliers`    | ADMIN, STAFF  | `name` (required), `contactEmail?`, `contactPhone?` |
| PUT    | `/suppliers/:id`| ADMIN, STAFF  | same body as POST                           |
| DELETE | `/suppliers/:id`| ADMIN         | soft delete                                 |

```json
{ "name": "Northern Components", "contactEmail": "sales@northern.com", "contactPhone": "0300-9999999" }
```

#### Locations

| Method | Path            | Auth          | Body                                               |
| ------ | --------------- | ------------- | -------------------------------------------------- |
| GET    | `/locations`    | public        | Ordered by `priority` ascending                    |
| GET    | `/locations/:id`| public        | —                                                  |
| POST   | `/locations`    | ADMIN, STAFF  | `name` (required), `type?`, `priority?`            |
| PUT    | `/locations/:id`| ADMIN, STAFF  | same body as POST                                  |
| DELETE | `/locations/:id`| ADMIN         | soft delete                                        |

- `type` — `"WAREHOUSE"` or `"RETAIL"`, default `"WAREHOUSE"`
- `priority` — non-negative integer (lower ships first), default `0`

```json
{ "name": "North Fulfillment", "type": "WAREHOUSE", "priority": 2 }
```

### Inventory

#### `GET /api/inventory` — public

All inventory rows with computed availability. Optional filters: `?productId=<id>&locationId=<id>`.

```bash
curl "http://localhost:5000/api/inventory?productId=<productId>"
```

```json
{ "success": true, "data": [
  { "id": "…", "productId": "…", "locationId": "…",
    "quantityOnHand": 25, "quantityReserved": 2, "quantityAvailable": 23,
    "averageUnitCost": "350000.0000", "reorderPoint": 5,
    "product": { "id": "…", "sku": "MACBOOK-AIR-13", "name": "MacBook Air 13-inch" },
    "location": { "id": "…", "name": "Main Warehouse", "type": "WAREHOUSE" } } ] }
```

`quantityAvailable` is always computed as `quantityOnHand - quantityReserved` — never stored.

#### `GET /api/inventory/available/:productId` — public

Available stock per location for one product, ordered by location priority (best fulfillment source first).

#### `GET /api/inventory/movements` — ADMIN, STAFF

The full stock **audit ledger**, newest first, with product / location / performer joined in. **Every filter is optional:**

| Query param      | Description                                            |
| ---------------- | ------------------------------------------------------ |
| `referenceType`  | `ORDER` \| `PURCHASE_ORDER` \| `TRANSFER` \| `ADJUSTMENT` |
| `referenceId`    | e.g. an order id — traces every change it caused       |
| `productId`      | Filter by product                                      |
| `locationId`     | Filter by location                                     |
| `type`           | Movement type (see enum list below)                    |
| `performedById`  | Who performed the change                               |
| `limit`          | 1–200, default 50                                      |
| `offset`         | ≥ 0, default 0                                         |

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:5000/api/inventory/movements?referenceType=ORDER&referenceId=<orderId>&limit=10"
```

```json
{ "success": true, "data": [
  { "id": "…", "type": "SALE", "quantity": -2, "unitCost": "350000.0000",
    "referenceId": "<orderId>", "referenceType": "ORDER",
    "product": { "id": "…", "sku": "MACBOOK-AIR-13", "name": "MacBook Air 13-inch" },
    "location": { "id": "…", "name": "Main Warehouse", "type": "WAREHOUSE" },
    "performedBy": { "id": "…", "email": "admin@example.com", "role": "ADMIN" },
    "createdAt": "…" } ] }
```

#### `POST /api/inventory/adjust` — ADMIN, STAFF

Cycle-count adjustment: force `quantityOnHand` to the physical count. Writes an `ADJUSTMENT` movement with the delta.

```json
{ "productId": "<productId>", "locationId": "<locationId>",
  "newCount": 24, "reason": "physical count" }
```

- `newCount` — non-negative integer (required)
- `reason` — optional string, default `"cycle count"`

#### `POST /api/inventory/return` — ADMIN, STAFF

Put returned stock back on hand.

```json
{ "productId": "<productId>", "locationId": "<locationId>",
  "quantity": 2, "condition": "RESELLABLE" }
```

- `quantity` — positive integer (required)
- `condition` — `"RESELLABLE"` or `"DAMAGED"`, default `"RESELLABLE"`
- Writes `RETURN_RESELLABLE` or `RETURN_DAMAGED` movement (referenceType `ORDER`)

### Orders

Order statuses: `PENDING → PAID → PICKING → PACKED → SHIPPED → DELIVERED`, plus `PARTIALLY_FULFILLED`, `BACKORDERED`, `CANCELLED`.

| Method | Path                  | Auth                | Notes                                            |
| ------ | --------------------- | ------------------- | ------------------------------------------------ |
| POST   | `/orders`             | any authenticated   | Place order (reserves stock atomically) → `201`  |
| GET    | `/orders`             | any authenticated   | Customers see own; STAFF/ADMIN see all           |
| GET    | `/orders/:id`         | any authenticated   | Customers restricted to own orders (`403` otherwise) |
| POST   | `/orders/:id/pay`     | any authenticated   | Owner only; `PENDING → PAID`                     |
| POST   | `/orders/:id/ship`    | ADMIN, STAFF        | Consumes reservations; `SALE` movements           |
| POST   | `/orders/:id/cancel`  | any authenticated   | Owner only; releases reservations                |
| POST   | `/orders/:id/deliver` | ADMIN, STAFF        | `SHIPPED → DELIVERED`                            |

#### `POST /api/orders` — place an order

```json
{ "items": [ { "productId": "<productId>", "quantity": 2 } ],
  "preferredLocationId": "<locationId>" }
```

- `items` — 1+ lines, each `{ productId, quantity }` (quantity is a positive integer)
- `preferredLocationId` — optional; fulfillment picks the preferred location first, then lowest `priority`

Behavior (all inside one transaction):
- Best location is picked per line (preferred → priority) and stock is **reserved atomically** (`RESERVATION_PLACED` movement).
- If no location has enough stock and the product **allows backorders**, the line goes to `quantityBackordered` and the order is created as `BACKORDERED`.
- Otherwise the order fails with `409 InsufficientStock` and **everything rolls back** — no orphan order/items/reservations/movements.
- Reservations expire after `RESERVATION_TTL_MINUTES` (default 30) via the cron job.

```bash
curl -X POST http://localhost:5000/api/orders \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"items":[{"productId":"<productId>","quantity":2}]}'
```

Response: the order with `items` and `reservations` (each with `expiresAt`), `status: "PENDING"` or `"BACKORDERED"`.

#### `POST /api/orders/:id/pay`

No body. `PENDING → PAID`. Only the owning customer (or staff/admin) can pay.

#### `POST /api/orders/:id/ship` — ADMIN, STAFF

No body. Consumes all `ACTIVE` reservations (stock on-hand decreases, `SALE` movements written, lines fulfilled). Order becomes `SHIPPED` when every line is fulfilled, otherwise `PARTIALLY_FULFILLED`. Cannot ship an order that isn't `PAID`/`PICKING`/`PACKED`.

#### `POST /api/orders/:id/cancel`

No body. Releases all `ACTIVE` reservations back to available stock (`RESERVATION_RELEASED` movements) and sets `CANCELLED`. Only cancellable from a pre-`SHIPPED` state.

#### `POST /api/orders/:id/deliver` — ADMIN, STAFF

No body. `SHIPPED → DELIVERED`.

### Purchase Orders

PO statuses: `DRAFT → SENT → PARTIALLY_RECEIVED → RECEIVED → CLOSED` (plus `CANCELLED`). All endpoints require **ADMIN, STAFF**.

| Method | Path                     | Notes                                            |
| ------ | ------------------------ | ------------------------------------------------ |
| POST   | `/purchase-orders`       | Create PO → `201`, status `DRAFT`                |
| GET    | `/purchase-orders`       | List, newest first                               |
| GET    | `/purchase-orders/:id`   | With items, supplier, location                   |
| POST   | `/purchase-orders/:id/receive` | Receive stock; auto `DRAFT → SENT`; WAC cost update |
| POST   | `/purchase-orders/:id/close` | `RECEIVED → CLOSED`                           |
| POST   | `/purchase-orders/:id/cancel` | Cancel while `DRAFT`/`SENT`/`PARTIALLY_RECEIVED` |

#### `POST /api/purchase-orders`

```json
{ "supplierId": "<supplierId>", "locationId": "<locationId>",
  "items": [ { "productId": "<productId>", "quantityOrdered": 20, "unitCost": 300000 } ] }
```

- `unitCost` — number > 0 (numeric string accepted); the receiving cost basis.

#### `POST /api/purchase-orders/:id/receive`

```json
{ "items": [ { "id": "<purchaseOrderItemId>", "quantityReceived": 20 } ] }
```

- `id` refers to a **PO line item** id (from the PO response).
- Receiving increments `quantityReceived`, increases on-hand via `receiveStock` (weighted-average cost update), and writes a `PURCHASE_RECEIPT` movement.
- Receiving more than ordered → `400`; receiving a `CLOSED`/`CANCELLED` PO → `409`. When all lines are complete the PO becomes `RECEIVED`, else `PARTIALLY_RECEIVED`.

### Transfers

Transfer statuses: `PENDING → APPROVED → IN_TRANSIT → COMPLETED` (plus `CANCELLED`). All endpoints require **ADMIN, STAFF**.

| Method | Path                     | Notes                                              |
| ------ | ------------------------ | -------------------------------------------------- |
| POST   | `/transfers`             | Create transfer → `201`, status `PENDING`          |
| GET    | `/transfers`             | List with locations                                |
| GET    | `/transfers/:id`         | With items + products                              |
| POST   | `/transfers/:id/approve` | Availability check at source location → `APPROVED` |
| POST   | `/transfers/:id/start`   | `APPROVED → IN_TRANSIT`                            |
| POST   | `/transfers/:id/complete`| Moves stock; carries source cost basis → `COMPLETED` |
| POST   | `/transfers/:id/cancel`  | `PENDING`/`APPROVED → CANCELLED`                   |

#### `POST /api/transfers`

```json
{ "fromLocationId": "<locationId>", "toLocationId": "<locationId>",
  "items": [ { "productId": "<productId>", "quantity": 5 } ] }
```

- `fromLocationId` and `toLocationId` must differ (`400` otherwise).
- **Approve** checks availability at the source location; insufficient stock → `409`.
- **Complete** removes stock at source (`TRANSFER_OUT`), adds at destination with the source's `averageUnitCost` (`TRANSFER_IN`), both written as movements.

### Reports — ADMIN, STAFF

| Method | Path                     | Returns                                                     |
| ------ | ------------------------ | ----------------------------------------------------------- |
| GET    | `/reports/valuation`     | `{ total, perProduct: [{ productId, sku, name, quantityOnHand, value }] }` — on-hand × weighted average cost |
| GET    | `/reports/cogs`          | `{ total, count }` — cost of goods sold from `SALE` movements |
| GET    | `/reports/low-stock`     | Items where `quantityOnHand ≤ reorderPoint`, with computed `quantityAvailable` |

```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:5000/api/reports/valuation
```

---

## Data Model Reference

### Roles

| Role      | Capabilities                                                        |
| --------- | ------------------------------------------------------------------- |
| ADMIN     | Everything, including soft deletes                                  |
| STAFF     | All operational writes (products, inventory, orders, POs, transfers) |
| CUSTOMER  | Browse catalog, place/pay/cancel **own** orders                     |

### Enums

**OrderStatus:** `PENDING` `PAID` `PICKING` `PACKED` `SHIPPED` `DELIVERED` `PARTIALLY_FULFILLED` `BACKORDERED` `CANCELLED`

**ReservationStatus:** `ACTIVE` `CONSUMED` `RELEASED` `EXPIRED`

**PurchaseOrderStatus:** `DRAFT` `SENT` `PARTIALLY_RECEIVED` `RECEIVED` `CLOSED` `CANCELLED`

**TransferStatus:** `PENDING` `APPROVED` `IN_TRANSIT` `COMPLETED` `CANCELLED`

**LocationType:** `WAREHOUSE` `RETAIL`

**MovementType** (the audit ledger): `PURCHASE_RECEIPT` `SALE` `RESERVATION_PLACED` `RESERVATION_RELEASED` `TRANSFER_OUT` `TRANSFER_IN` `RETURN_RESELLABLE` `RETURN_DAMAGED` `ADJUSTMENT`

**MovementReferenceType:** `ORDER` `PURCHASE_ORDER` `TRANSFER` `ADJUSTMENT`

### Background jobs

| Job                     | Schedule   | What it does                                                       |
| ----------------------- | ---------- | ------------------------------------------------------------------ |
| Expire reservations     | every minute | Releases `ACTIVE` reservations past `expiresAt` back to stock, marks them `EXPIRED`, writes `RESERVATION_RELEASED` movements |
| Low-stock alerts        | every 5 min | Emits a `low-stock` event on the in-process bus for items at/below their reorder point |

The in-process event bus (`backend/isc/`) also emits `order-placed`, `order-cancelled`, `purchase-order-received`, and `transfer-completed` — subscribers log them and emit mock emails.

---

## Architecture

```
backend/
├── app.ts / server.ts        Express wiring, jobs startup
├── config/                   env guard + Prisma client
├── models/                   Prisma schema (one .prisma file per model)
│   └── inventory-model.ts    ATOMIC stock primitives (raw UPDATE ... RETURNING)
│   └── stock-movement-model.ts
├── services/                 business logic per module (Zod schemas co-located)
├── controllers/              thin: validate → call service → sendSuccess
├── middleware/               auth, role-guard, validate, asyncHandler, error-handler
├── routes/                   one router per module
├── jobs/                     cron: expire reservations, low-stock alerts
├── isc/                      in-process event bus + subscribers (mock emails)
├── utils/                    errors, logger (pino), order/PO number generators
└── tests/                    concurrency + rollback suites
```

### The heart: `inventory-model.ts`

Every stock mutation is a single `UPDATE ... RETURNING` with its guard in the `WHERE` clause, so concurrent writers serialize on the Postgres row lock. All methods accept an optional `Prisma.TransactionClient` so callers compose them in one `prisma.$transaction` (see `order.service.ts: placeOrder`).

- `reserveStock` — available check + reserve in one statement
- `releaseReservedStock` / `consumeReservedStock` — cancel / fulfill paths
- `receiveStock` — on-hand increase + weighted-average cost in one statement (no float math; `Prisma.Decimal`)
- `addStock` / `removeStock` — returns, transfer-in/out (transfer carries the source cost basis)
- `setOnHand` — cycle-count adjustments, returns the delta

### Stock movement = audit trail

Every stock change writes a `StockMovement` with `referenceId` + `referenceType` (ORDER / PURCHASE_ORDER / TRANSFER / ADJUSTMENT) and an optional `performedById`, so every change is traceable ("why did on-hand go from 100 to 78?").

---

## Testing

Two suites prove the two halves of the atomicity story:

```bash
npm test
```

- **Spike test** — 10 concurrent `reserveStock(1)` calls at 1 unit of stock: exactly one wins, proving the `WHERE`-clause guard serializes on the row lock (no overselling).
- **Order concurrency test** — the same spike at the order level: 5 concurrent `placeOrder` calls each ordering 1 unit of a 1-unit product. Exactly one order commits; the other four reject with `InsufficientStockError` and their whole transaction (order, item, reservation, movement) rolls back. Final state: one reservation on one unit — nothing oversold.
- **Order rollback test** — `placeOrder` with two lines where line 1 fully commits inside the transaction and line 2 throws: asserts the whole thing rolls back — zero orphan orders, items, reservations, or movements, and `quantityReserved` back at 0. Same suite covers `shipOrder` failing mid-consumption (a released reservation makes a later `consumeReservedStock` throw): the already-consumed stock and `SALE` movement are undone, reservations stay `ACTIVE`, and the order never leaves `PAID`.
- **Purchase order rollback test** — `receivePO` with two lines where the first receive succeeds and the second throws: asserts the whole transaction rolls back — no partial stock update, no orphan movement, PO status reverted. Also covers over-receiving past the ordered quantity (validation guard) and receiving against a closed PO (state guard).
- **Health test** — boots the app and asserts `GET /api/health` reports DB connectivity and uptime.

## Known conventions (project rules)

- Every model write method takes an optional `tx` (defaults to the shared client).
- Every stock change writes a `StockMovement` — no exceptions.
- Money math uses `Prisma.Decimal` / `numeric` casts — never floats.
- `quantityAvailable` is computed at the response layer, never stored.
- Multi-file Prisma schema is native on Prisma 7 (`prisma.config.ts` → `schema: "backend/models"`).
