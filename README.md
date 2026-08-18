# Inventory Management System

A small inventory + warehouse + order management backend built with **Express 5**, **Prisma 7**, and **PostgreSQL** — modeled as a service layer over atomic, transaction-threaded inventory primitives.

## Stack

- **Runtime:** Node.js + TypeScript (strict)
- **API:** Express 5, Zod validation
- **DB:** PostgreSQL via Prisma 7 (multi-file schema in `backend/models/*.prisma`)
- **Auth:** bcrypt + JWT, role-based guards (ADMIN / STAFF / CUSTOMER)
- **Testing:** Vitest
- **Jobs:** node-cron (reservation expiry, low-stock alerts), in-process event bus

## Setup

```bash
npm install
cp .env.example .env   # set DATABASE_URL, JWT_SECRET, PORT
npm run db:seed        # creates admin + sample data (idempotent)
npm run dev            # nodemon on http://localhost:5000
```

Seeded credentials:

| Role     | Email                  | Password  |
| -------- | ---------------------- | --------- |
| ADMIN    | admin@example.com      | admin123  |
| CUSTOMER | (register via API)     | —         |

## Scripts

| Script            | What it does                              |
| ----------------- | ----------------------------------------- |
| `npm run dev`     | nodemon dev server                        |
| `npm run build`   | `tsc` emit to `dist/`                     |
| `npm run typecheck` | `tsc --noEmit`                          |
| `npm test`        | Vitest (concurrency spike)                |
| `npm run db:seed` | idempotent seed                           |

Schema changes: `npx prisma migrate dev --name <name> --schema backend/models`, then `npx prisma generate`.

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
└── tests/                    Phase 2 concurrency spike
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

## API surface

All responses: `{ success: true, data }` or `{ success: false, message }`.

| Area            | Endpoints                                                                                          | Auth           |
| --------------- | -------------------------------------------------------------------------------------------------- | -------------- |
| Health          | `GET /api/health` (DB ping + uptime, 200/503)                                                      | public         |
| Auth            | `POST /api/auth/register`, `POST /api/auth/login`                                                  | public         |
| Catalog         | `GET/POST /api/products`, `/api/suppliers`, `/api/locations` + `PUT/DELETE /:id`                    | read public, writes STAFF+, delete ADMIN |
| Inventory       | `GET /api/inventory`, `GET /api/inventory/available/:productId` (public); `GET /api/inventory/movements` (audit trail); `POST /adjust`, `/return` | STAFF+         |
| Orders          | `POST /api/orders` (place), `GET /`, `GET /:id`, `POST /:id/pay`, `/ship`, `/deliver`, `/cancel`    | auth; ship/deliver STAFF+ |
| Purchase orders | `POST /api/purchase-orders`, `GET /`, `GET /:id`, `POST /:id/receive`, `/close`, `/cancel`          | STAFF+         |
| Transfers       | `POST /api/transfers`, `GET /`, `GET /:id`, `POST /:id/approve`, `/start`, `/complete`, `/cancel`   | STAFF+         |
| Reports         | `GET /api/reports/valuation`, `/cogs`, `/low-stock`                                                 | STAFF+         |

### Core flows

**Order:** `placeOrder` picks the best location (preferred → priority), reserves atomically per line, and writes `RESERVATION_PLACED` movements — all in one transaction. Then `pay → ship → deliver`; shipping consumes reservations and writes `SALE` movements. Products that allow backorders get `BACKORDERED` status; others reject with 409 when stock is insufficient.

**Purchasing:** `createPurchaseOrder` (DRAFT) → `receive` (auto SENT → PARTIALLY_RECEIVED/RECEIVED, WAC cost update + `PURCHASE_RECEIPT` movement) → `close`.

**Transfer:** PENDING → APPROVED (availability check at source) → IN_TRANSIT → COMPLETED (source `TRANSFER_OUT` −qty, destination `TRANSFER_IN` +qty with cost basis carried over).

**Audit trail:** `GET /api/inventory/movements` returns the stock ledger, newest first, with product/location/performer joined in. Every filter is optional — `referenceType` (`ORDER` \| `PURCHASE_ORDER` \| `TRANSFER` \| `ADJUSTMENT`), `referenceId`, `productId`, `locationId`, `type` (e.g. `SALE`, `RESERVATION_PLACED`), `performedById`, plus `limit` (≤200) and `offset`. E.g. trace every change caused by one order:

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "/api/inventory/movements?referenceType=ORDER&referenceId=<orderId>"
```

## Testing

Two suites prove the two halves of the atomicity story:

```bash
npm test
```

- **Spike test** — 10 concurrent `reserveStock(1)` calls at 1 unit of stock: exactly one wins, proving the `WHERE`-clause guard serializes on the row lock (no overselling).
- **Order concurrency test** — the same spike at the order level: 5 concurrent `placeOrder` calls each ordering 1 unit of a 1-unit product. Exactly one order commits; the other four reject with `InsufficientStockError` and their whole transaction (order, item, reservation, movement) rolls back. Final state: one reservation on one unit — nothing oversold.
- **Order rollback test** — `placeOrder` with two lines where line 1 fully commits inside the transaction (order, item, reservation, movement, reserved stock) and line 2 throws: asserts the whole thing rolls back — zero orphan orders, items, reservations, or movements, and `quantityReserved` back at 0. Same suite covers `shipOrder` failing mid-consumption (a released reservation makes a later `consumeReservedStock` throw): the already-consumed stock and `SALE` movement are undone, reservations stay `ACTIVE`, and the order never leaves `PAID`.
- **Purchase order rollback test** — `receivePO` with two lines where the first receive succeeds (PO item updated, stock incremented, `PURCHASE_RECEIPT` movement written) and the second throws (`InventoryItemNotFoundError`): asserts the whole transaction rolls back — no partial stock update, no orphan movement, PO status reverted. Also covers over-receiving past the ordered quantity (validation guard) and receiving against a closed PO (state guard).

It creates a fresh product/location with exactly **1 unit** of stock, fires **10 concurrent** `reserveStock(1)` calls, and asserts exactly one succeeds while the other nine throw `InsufficientStockError` — a read-then-write implementation fails this test.

## Known conventions (project rules)

- Every model write method takes an optional `tx` (defaults to the shared client).
- Every stock change writes a `StockMovement` — no exceptions.
- Money math uses `Prisma.Decimal` / `numeric` casts — never floats.
- `quantityAvailable` is computed at the response layer, never stored.
- Multi-file Prisma schema is native on Prisma 7 (`prisma.config.ts` → `schema: "backend/models"`).
