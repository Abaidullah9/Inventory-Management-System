Building this yourself is the absolute best way to master backend architecture, database transactions, and concurrency. Because this system has strict rules around money and stock, **the order in which you build things matters just as much as the code itself.**

If you build all the CRUD endpoints first and try to "add concurrency later," you will have to rewrite half your app. 

Here is your **Step-by-Step Execution Plan** to build this like a senior engineer, avoiding burnout and architectural dead-ends.

---

### 🛠️ Phase 0: The Setup (Don't skip this)
Before writing business logic, set up your environment for success.
1. **Database:** Use Docker for PostgreSQL. Don't install it locally; it's a headache. 
   `docker run --name ims-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres`
2. **API Client:** Download **Bruno** or **Insomnia**. Do not use Postman (it's gotten bloated). Bruno stores your API collections as code in your repo.
3. **Database GUI:** Install **Prisma Studio** (built-in via `npx prisma studio`) or **TablePlus** to visually inspect your tables while you build.
4. **Testing Framework:** Set up `Jest` and `ts-jest` immediately. You will need this for Phase 2.

---

### 🏗️ Phase 1: The Foundation (Days 1-2)
**Goal:** Get the skeleton standing and the database talking.
1. **Initialize Project:** `yarn init`, install Express, TypeScript, Nodemon, Prisma.
2. **Folder Structure:** Create the exact folder tree from the prompt (`middleware`, `source/controller`, `source/service`, etc.).
3. **Prisma Schema:** Paste the exact schema we defined. Run `npx prisma migrate dev --name init`.
4. **Core Middleware:** Write `response-handler.ts` (standardizes `{ success: true, data: ... }`) and `error-handler.ts` (catches your custom errors like `InsufficientStockError`).
5. **Hello World:** Create a dummy `ping-route.ts` that returns "IMS is running" to prove Express and TS are compiling.

---

### 🧪 Phase 2: The "Spike" / Proof of Concept (Day 3)
**Goal:** Prove the hardest part works *before* you build 20 endpoints. 
*Do not build Auth or Products yet.* 
1. **Seed Data:** Write a quick script to insert 1 Product, 1 Location, and 1 InventoryItem with `quantityOnHand = 1`.
2. **The Model:** Write `inventory-model.ts` with the atomic `reserveStock(productId, locationId, qty, tx)` method using `$executeRaw`.
3. **The Test (Crucial):** Write a Jest test that fires **10 concurrent promises** trying to reserve that 1 item at the exact same millisecond.
4. **Assert:** The test must pass if **exactly 1** promise succeeds and **9** throw `InsufficientStockError`. 
   * *If this test passes, you have won. The rest of the app is just standard CRUD. If it fails, tweak your SQL/Transactions until it passes.*

---

### 📦 Phase 3: Core Catalog & Auth (Days 4-6)
**Goal:** Standard CRUD and security.
1. **Auth:** Build `user-model`, `user-service`, `auth-controller`. Implement `bcrypt` for hashing and `jsonwebtoken` for tokens. Write the `auth.ts` and `role-guard.ts` middleware.
2. **Suppliers, Products, Locations:** Build these out. They are simple. 
   * *Pro-tip:* Use Zod for request validation in the controllers.
3. **Soft Deletes:** Ensure your `delete` endpoints just set `isActive = false`.

---

### 🛒 Phase 4: The Critical Path - Orders (Days 7-10)
**Goal:** Build the heart of the system.
1. **Order Model & DTOs:** Define the Zod schemas for placing an order.
2. **The `placeOrder` Service:** This is your masterpiece. 
   * Open `prisma.$transaction(async (tx) => { ... })`.
   * Pass `tx` to your inventory model to reserve stock.
   * Pass `tx` to your reservation model to create the TTL row.
   * Pass `tx` to your stock-movement model to write the audit log.
   * Create the Order.
3. **Payment & Shipping Endpoints:** Build the logic to transition an order from `PENDING` -> `PAID` -> `SHIPPED`, ensuring you consume the reservation and decrement `quantityOnHand`.
4. **Cancellation:** Build the logic to release the reservation if an order is cancelled.

---

### 🚚 Phase 5: Purchasing & Stock IN (Days 11-13)
**Goal:** Bring stock into the system and handle money.
1. **Purchase Orders:** Build the CRUD for POs.
2. **Receiving Logic:** This is where you implement the **Weighted Average Cost** math. 
   * Fetch current `onHand` and `averageUnitCost`.
   * Calculate the new average.
   * Update the inventory and write the `PURCHASE_RECEIPT` movement in a transaction.
3. **Decimal Math:** Use `decimal.js` here. Do not use standard JS `+` or `*` on floats.

---

### ⏳ Phase 6: Asynchronous & Side Effects (Days 14-16)
**Goal:** Implement the ISC event system and Cron jobs.
1. **Event Emitter:** Set up a simple Node `EventEmitter` or a pub/sub pattern in your `source/isc` folder.
2. **Emit Post-Commit:** Go back to your `order-service` and `purchase-order-service`. *After* the `$transaction` resolves, emit the `StockMovementEvent`.
3. **Subscribers:** Write the subscribers that listen to these events (e.g., logging to the console, or sending a mock email).
4. **Cron Jobs:** 
   * Install `node-cron`.
   * Write `expire-reservations.ts`. Query expired reservations, loop through them, and run a transaction to release the stock and update the status.
   * Write `low-stock-alerts.ts`.

---

### 🔄 Phase 7: Transfers, Returns, Adjustments (Days 17-19)
**Goal:** Handle the edge cases of warehouse management.
1. **Transfers:** Build the two-step flow (Approve -> Complete). Ensure the `IN_TRANSIT` state is respected.
2. **Returns:** Build the logic to inspect and either add back to `onHand` or mark as damaged.
3. **Adjustments:** Build the cycle-count endpoint where an admin forces the `onHand` number to match a physical count.

---

### 📊 Phase 8: Reporting & Polish (Days 20-21)
**Goal:** Read-only views and final cleanup.
1. **Reports:** Write the Prisma aggregation queries (`groupBy`, `_sum`) for stock valuation and COGS.
2. **Mappers:** Build your mappers to compute `quantityAvailable` on the fly before sending the JSON response to the frontend.
3. **Documentation:** Write a solid `README.md`.

---

### 💡 4 Golden Rules for Building This Yourself

#### 1. How to use AI as your "Pair Programmer"
Since you are building it yourself, **do not** ask the AI to "write the order service." Instead, use it to unblock specific architectural knots. 
* *Good Prompt:* "I'm writing the `placeOrder` service in TypeScript. I have my `prisma.$transaction(async (tx) => {})` block. Show me the exact syntax for how I pass this `tx` variable into my `inventory-model.ts` method so it uses the transaction client instead of the global Prisma client."
* *Good Prompt:* "I'm getting a Prisma `P2025` (Record not found) error when trying to update the reservation status to CONSUMED. What is the exact raw SQL or Prisma syntax to atomically check if `status === 'ACTIVE'` before updating?"

#### 2. Log Everything in the Service Layer
When debugging race conditions, `console.log` is useless because logs print out of order. Use a structured logger like **Pino**.
```typescript
logger.info({ orderId, productId, locationId, txId: tx.id }, "Reserving stock");
```

#### 3. Never trust the Frontend
Even if you build a frontend later, assume every request is a malicious hacker trying to buy 10,000 items for $0.00. Validate *everything* with Zod in the controller before it ever touches your service layer.

#### 4. The "Git Commit" Checkpoint Strategy
Commit your code at these exact milestones. If you mess up Phase 4, you want to be able to `git reset --hard` to the end of Phase 3 without losing your Auth and Product logic.
* `feat: foundation and db schema`
* `feat: auth and user management`
* `feat: catalog (products, locations, suppliers)`
* `feat: atomic inventory reservations (spike test passing)`
* `feat: placeOrder critical path`
* `feat: purchasing and weighted average cost`
* `feat: cron jobs and ISC events`

Take it one module at a time. Start with **Phase 0 and Phase 1** today. When you get to the atomic SQL update in Phase 2 and see it successfully block 9 out of 10 concurrent requests, you'll feel like an absolute wizard. You've got this!