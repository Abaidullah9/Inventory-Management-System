# Postman Collection

Ready-to-import collection + environment for the Inventory Management System API.

## Files

| File | What it is |
| ---- | ---------- |
| `Inventory-Management-System.postman_collection.json` | All 46 endpoints, grouped by module, with request bodies, auth headers, and ID-capture scripts |
| `Inventory-Management-System.postman_environment.json` | Local environment: `baseUrl`, `token`, and resource ID variables |

## Setup

1. Start the API (`npm run dev`) and make sure Postgres is up.
2. **Postman → Import** → import both files (collection + environment).
3. Select the **Inventory Management System (Local)** environment in the environment dropdown (top-right).
4. Open **Auth → POST /api/auth/login** and **Send** — the test script stores the JWT in the `token` variable automatically.

## Using it

- **Public reads** work immediately (Health, catalog lists, inventory).
- **Protected requests** pick up `Authorization: Bearer {{token}}` automatically after login.
- **ID variables are self-populating.** Run `GET /products`, `GET /suppliers`, `GET /locations` once and `productId`, `supplierId`, `locationId`, and `toLocationId` are captured from the first rows. Creating a product/supplier/location/order/PO/transfer captures the new ID as well.
- If a variable is empty, set it manually in the environment tab (e.g. run `POST /orders` first to get an `orderId`).

## Suggested happy-path walkthrough

1. `GET /api/health`
2. `POST /api/auth/login` (captures token)
3. `GET /api/products` · `GET /api/suppliers` · `GET /api/locations` (capture IDs)
4. `POST /api/orders` (captures `orderId`)
5. `POST /api/orders/:id/pay`
6. `POST /api/orders/:id/ship`
7. `POST /api/orders/:id/deliver`
8. `GET /api/inventory/movements` — see the audit trail your order created
9. `GET /api/reports/valuation` · `GET /api/reports/cogs`

For purchase orders and transfers, POST the resource first (this captures the new IDs), then run the state transitions in order: `receive → close` and `approve → start → complete`.

## Notes

- The seeded admin is `admin@example.com` / `admin123`. Register creates a `CUSTOMER` (no admin writes).
- Order reservations expire after `RESERVATION_TTL_MINUTES` (default 30), so a stale `orderId` may fail `ship` with a reservation mismatch — place a fresh order.
- Environment-scoped variables live in this environment; switch environments to target a different deployment (update `baseUrl`).
