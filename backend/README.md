# CraftFlow Backend

## 1. What is CraftFlow?
**CraftFlow** is a deadline-driven custom-order and business management platform for independent artisans across domains such as jewelry makers, tailors, embroidery artists, pottery makers, woodworkers, bangle makers, painters, and other handmade-product creators. Artisans manually enter customer and order records, record external customer approvals, track item-level production, and monitor fulfilment deadlines.

### Project Scope & Roadmap
- **Implemented (Steps 1–12):** Artisan-only authentication (`OWNER`), Artisan Business Profile, internal Customer & address management, Dynamic Product Templates, Custom Order Management with snapshots, Order Modification & Manual Approval, Item-Level Production Tracking, Deadline Readiness (`Asia/Kolkata`), Delivery & Fulfilment Management (`COURIER`, `LOCAL_DELIVERY`, `CUSTOMER_PICKUP`), Payments & Financial Management (INR / integer paise), Smart Reminders & Notifications (`Notification` model, timezone-aware reminder rules, recovery & reconciliation, background scheduler), Dashboard & Business Analytics, Calendar & Order Scheduling, and Security Hardening + End-to-End Integration Testing.
- **Removed from Scope:** Social media API integrations (WhatsApp/Instagram APIs), message management, and AI message extraction are not part of CraftFlow.

---

## 2. Technology Stack
- **Runtime:** Node.js
- **Framework:** Express.js
- **Database:** MongoDB (via Mongoose)
- **Language:** JavaScript (ES Modules)
- **Authentication & Security:** JSON Web Tokens (`jsonwebtoken`), Password Hashing (`bcryptjs`)
- **Environment Management:** `dotenv`
- **Cross-Origin Resource Sharing:** `cors`
- **Development Tool:** `nodemon`

---

## 3. How to Install Dependencies
Navigate into the `backend` directory and run:

```bash
npm install
```

---

## 4. Environment Variables
Copy the example environment file `.env.example` to create your local `.env` configuration:

```bash
cp .env.example .env
```

### Environment Configuration:
```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/craftflow
NODE_ENV=development
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d
SEED_OWNER_NAME=CraftFlow Owner
SEED_OWNER_EMAIL=owner@craftflow.com
SEED_OWNER_PASSWORD=your_dev_owner_password
CRAFTFLOW_TIMEZONE=Asia/Kolkata
CRAFTFLOW_REMINDERS_ENABLED=true
CRAFTFLOW_REMINDER_INTERVAL_MINUTES=15
CRAFTFLOW_REMINDER_TIME=09:00
CORS_ORIGIN=http://localhost:5173
STORAGE_DRIVER=local
BODY_SIZE_LIMIT=100kb
AUTH_RATE_LIMIT_MAX=100
AUTH_RATE_LIMIT_WINDOW_MS=900000
```

Startup validation (`src/config/env.js`) requires a non-empty `JWT_SECRET` (and enforces a non-placeholder `>= 16`-char secret plus `MONGO_URI` in `NODE_ENV=production`), validates `CRAFTFLOW_TIMEZONE`, and validates `STORAGE_DRIVER` (`local` or `gridfs`, defaulting to `gridfs` in `production` for persistent Render + Atlas deployments and `local` in development).

---

## 5. How to Run the Backend & Seed the Development Owner

### Development Mode (with Nodemon auto-reload)
```bash
npm run dev
```

### Production Mode
```bash
npm start
```

### Seed Development Owner Account
Set `SEED_OWNER_EMAIL` and `SEED_OWNER_PASSWORD` (and optionally `SEED_OWNER_NAME`) in `.env`, then run:

```bash
npm run seed:owner
```

The seed script creates or verifies a single development `OWNER` account without creating `STAFF` or `CUSTOMER` accounts and without deleting any existing MongoDB users.

---

## 6. Architecture & Data Models

### Artisan-Only Accounts & Security
- **Artisan-Only User Model:** CraftFlow uses artisan-only accounts (`role: 'OWNER'`).
- **Registration Creates `OWNER`:** Public registration (`POST /api/auth/register`) always creates an `OWNER` account; any client-supplied `role` is ignored.
- **No Customer Accounts:** Customers do not register or log in as application users. Customer records will be managed internally by artisans as business records in the upcoming Customer module.
- **Legacy Account Protection:** Existing non-`OWNER` records in MongoDB are not automatically deleted, and are blocked from logging in or accessing protected routes.
- **Password & Token Security:** Passwords are salted and hashed with `bcryptjs` (10 rounds), excluded from default Mongoose queries (`select: false`), and stripped from JSON/object transformations.

### Artisan Business Profile Model
- Model: `ArtisanProfile` (`src/models/ArtisanProfile.js`)
- Unique 1-to-1 relationship between `User` (`role: OWNER`) and `ArtisanProfile` (`ownerId`).
- Supports flexible craft categories without hardcoding any specific domain logic (e.g. `"Jewelry"`, `"Tailoring"`, `"Pottery"`, `"Woodworking"`, `"Handmade Accessories"`, `"Custom Gifts"`, or any custom string).
- Includes contact information, address details, business description, and social media/website links (`socialLinks`).

### Customer Management Model
- Model: `Customer` (`src/models/Customer.js`)
- Internal artisan-owned customer records (`ownerId` indexed reference to `User`, many customers per `OWNER`).
- Customers do not have CraftFlow login accounts and phone numbers are not required to be unique (different customers can share a phone number without automatic merging, and phone numbers can be updated freely).
- Supports multiple saved shipping/contact addresses per customer (`addresses[]`), ensuring at most one default address (`isDefault: true`) whenever addresses exist.

### Dynamic Product Template Model
- Model: `ProductTemplate` (`src/models/ProductTemplate.js`)
- Artisan-owned product template definitions (`ownerId` indexed reference to `User`) describing customizable products without hardcoding craft-specific categories or fields.
- Includes `templateName`, artisan-defined `category`, optional `description`, `isActive` flag, and ordered customizable `fields[]`.
- Supported customizable field types: `text`, `textarea`, `number`, `select` (requires non-empty `options[]`), `checkbox`, `date`.
- Prevents duplicate field labels (case-insensitive) within a template and orders fields by `position`.

### Custom Order Management Model
- Model: `Order` (`src/models/Order.js`)
- Artisan-owned custom orders (`ownerId` and `customerId` indexed, unique `orderNumber`) linked to a single active `ProductTemplate` per order. Every new purchase creates a separate `Order` document.
- **Stable Item Identifiers & Items:** Each item in `items[]` uses a permanent Mongoose subdocument `id` (`_id`), preserved across updates and item reordering, while `itemNumber` is used only for display ordering. Duplicate or unknown item identifiers on `PATCH /api/orders/:id` are rejected (`400`). Ordered `quantity` must be a positive integer (`unitPrice >= 0` optional).
- **Item-Level Production Tracking:** Each item stores `completedQuantity` (integer `0 <= completedQuantity <= quantity`, default `0`), server-derived `productionStatus` (`NOT_STARTED` for `0`, `IN_PROGRESS` for `0 < completed < quantity`, `COMPLETED` for `completed === quantity`), `productionStartedAt`, `productionCompletedAt`, and `productionNotes`. Note that `NOT_STARTED` indicates zero recorded completed units and does not necessarily mean the artisan has performed no work.
- **Calculated Production Summary:** Server computes `productionSummary` (`totalOrderedQuantity`, `totalCompletedQuantity`, `remainingQuantity`, `totalItems`, `completedItems`, `productionProgressPercentage = (totalCompletedQuantity / totalOrderedQuantity) * 100`, `productionStatus`) dynamically on reads without persisting redundant summary fields. Legacy orders missing production fields safely default to `0` completed units.
- **Embedded Production History & Modification Safety:** Meaningful item progress changes and corrections are recorded in embedded `productionHistory[]` (`itemId`, `previousCompletedQuantity`, `updatedCompletedQuantity`, `notes`, `updatedBy`, `updatedAt`) with optimistic concurrency protection (`409 Conflict`). Order modifications preserve `completedQuantity` on quantity increases, reject unsafe quantity reductions below `completedQuantity` (`409`), and require `resetProduction: true` + `reason` before changing designs or removing items with completed production.
- **Snapshots & Address Saving:** Stores `templateSnapshot`, `customerSnapshot`, and `deliveryAddress` (copied from a saved customer address or newly entered, optionally saved to the customer via `saveAddressToCustomer: true`).
- **In-Document Modification History:** Tracks `revisionNumber` (all meaningful modifications), `customerRevisionNumber` (customer-facing edits: `items`, `deliveryAddress`, `expectedDeliveryDate`), and embedded `modificationHistory[]`.
- **Manual Customer Approval:** Tracks `approvalStatus` (`PENDING`, `APPROVED`, `REJECTED`), `approvedRevisionNumber`, `approvedCustomerRevisionNumber`, `approvalChannel` (`WHATSAPP`, `INSTAGRAM`, `PHONE`, `IN_PERSON`, `OTHER`), `approvalNotes`, and `approvalHistory[]`. Recording approval or rejection requires an explicit `customerRevisionNumber` matching the current customer-facing revision. Internal `notes` updates and production updates do not invalidate or outdate valid customer approvals.
- **Revised Lifecycle Transitions & Deletion:** Enforces `NEW -> CONFIRMED | CANCELLED`, `CONFIRMED -> IN_PROGRESS | CANCELLED`, `IN_PROGRESS -> READY_FOR_DELIVERY | CANCELLED`, `READY_FOR_DELIVERY -> DISPATCHED | AWAITING_PICKUP | IN_PROGRESS (requires reason) | CANCELLED`, `DISPATCHED -> DELIVERED`, `AWAITING_PICKUP -> PICKED_UP | READY_FOR_DELIVERY (requires reason) | CANCELLED`, `DELIVERED -> COMPLETED`, and `PICKED_UP -> COMPLETED`. `COMPLETED` and `CANCELLED` remain terminal; cancellation is blocked after dispatch or pickup handover; orders do not auto-complete after delivery or pickup. Permanent deletion (`DELETE`) is allowed only for unmodified `NEW` orders without modification, approval, production, or fulfilment history.
- **Delivery & Fulfilment Management:** Supports `COURIER` (`courierName`, optional `trackingNumber`, HTTP/HTTPS `trackingUrl`), `LOCAL_DELIVERY` (optional `deliveryPersonName`, `deliveryPersonPhone`), and `CUSTOMER_PICKUP` (`pickupLocation`, optional `scheduledPickupDate`, `pickupInstructions`; `deliveryAddress` is optional for pickup orders). Tracks server-validated timestamps (`dispatchedAt`, `deliveredAt`, `pickedUpAt`, `completedAt`), `receivedBy`, embedded `fulfilmentHistory[]`, and calculated `fulfilmentSummary`. Customer-facing fulfilment edits (`method`, `pickupLocation`, `scheduledPickupDate`) invalidate approval and return `CONFIRMED` to `NEW` or `AWAITING_PICKUP` to `READY_FOR_DELIVERY`/`IN_PROGRESS`; internal courier/delivery-person/notes updates preserve approval. After dispatch or handover, products, quantities, delivery addresses, and fulfilment methods are locked.
- **Deadline & On-Time Performance:** Calculated dynamically on the server via `src/utils/deadline.js` (`deadlineSummary` and `fulfilmentSummary`) in `Asia/Kolkata` (configurable via `CRAFTFLOW_TIMEZONE`). Deadline alerts remain active for `NEW`, `CONFIRMED`, `IN_PROGRESS`, `READY_FOR_DELIVERY`, `DISPATCHED`, and `AWAITING_PICKUP`, and stop (`CLOSED`, `isOverdue: false`) for `DELIVERED`, `PICKED_UP`, `COMPLETED`, and `CANCELLED`. On-time fulfilment (`wasDeliveredOnTime`, `daysLate`) compares `deliveredAt`/`pickedUpAt` against `expectedDeliveryDate` by calendar date (returning `null` when either timestamp is unavailable, including legacy records).
- **Monetary Precision, Pricing & Currency (Step 8):** Supports `INR` stored and calculated internally as integer paise (`unitPricePaise`, `deliveryChargesPaise`, `discountPaise`, `amountPaise` via `src/utils/money.js`) while preserving backward-compatible rupee `unitPrice` inputs/outputs. Existing orders with legacy rupee `unitPrice` values (without `unitPricePaise`) are converted as rupees-to-paise (`unitPrice * 100`) on read without reinterpreting rupees as paise.
- **Order Pricing & Approval Integration:** Calculates `itemTotal = quantity * unitPrice`, `subtotal`, and `finalOrderAmount = subtotal + deliveryCharges - discount` (rejecting `discount > subtotal + deliveryCharges` and negative totals). Distinguishes explicitly zero-priced items from unpriced items (`UNPRICED`, `PARTIALLY_PRICED`, `PRICED`), returning `null` for derived totals when pricing is incomplete. Customer-facing pricing edits (`itemPrices`, `deliveryCharges`, `discount`, `paymentDueDate`) increment `customerRevisionNumber` and reset approval; internal `financialNotes` preserve approval. Pricing is locked after dispatch or pickup handover.
- **Embedded Payments, Voiding & Idempotency:** Records multiple `ACTIVE` / `VOIDED` payments inside `Order.payments[]` (`CASH`, `UPI`, `BANK_TRANSFER`, `CARD`, `OTHER`; types `ADVANCE`, `INSTALLMENT`, `FINAL`, `OTHER`) with optional `idempotencyKey` duplicate protection. Payments require `PRICED` status, positive amount `<= pendingBalance`, and non-future `paymentDate` (historical pre-order dates allowed). Payment collection is independent of production/delivery and permitted after `COMPLETED` (blocked on `CANCELLED`). Incorrect payments/expenses are voided with a mandatory `reason` (never deleted) and logged in `financialHistory[]`. If a subsequent price reduction lowers `finalOrderAmount` below `totalReceived`, `paymentStatus` becomes `OVERPAID` without altering historical payments. Cancelled orders expose `retainedCustomerFunds` and set collectible `pendingBalance` to `0`.
- **Order Expenses & Profitability:** Tracks embedded `expenses[]` (`MATERIAL`, `LABOUR`, `PACKAGING`, `DELIVERY`, `OTHER`) including after completion or cancellation. Dynamically computes `totalExpenses`, `expensesByCategory`, `estimatedOrderProfit = finalOrderAmount - totalExpenses`, `estimatedProfitMargin = (estimatedOrderProfit / finalOrderAmount) * 100` (`null` when order amount is `0`, unpriced, or cancelled), and `netRecordedCashFlow = totalReceived - totalExpenses`.
- **Payment Deadline Readiness:** Independently computes `paymentDeadlineSummary` (`paymentDueDate`, `daysUntilPaymentDue`, `isPaymentOverdue`, `paymentDeadlineStatus`) in `CRAFTFLOW_TIMEZONE` (`Asia/Kolkata` default) with statuses `UNPRICED`, `NO_DEADLINE`, `UPCOMING`, `DUE_SOON` (1–3 days), `DUE_TODAY`, `OVERDUE` (including `COMPLETED` orders with pending balances), `SETTLED`, and `CANCELLED`.
- **Smart Reminders & Notifications (Step 9):** Persistent `Notification` collection (unique per-owner `deduplicationKey`) tracking active and resolved alerts across `ORDER_DEADLINE` (7/3/1/0 days before delivery), `ORDER_OVERDUE`, `PAYMENT_DEADLINE` (7/3/1/0 days before due date), `PAYMENT_OVERDUE`, and `CUSTOMER_PICKUP` (`AWAITING_PICKUP` orders with `scheduledPickupDate` at 1/0 days or overdue). Priorities map to `LOW` (7 days), `MEDIUM` (3 days), `HIGH` (1 day), and `URGENT` (today or overdue). `isRead` tracks artisan acknowledgement separately from `isResolved` lifecycle completion.
- **Scheduler, Recovery & Targeted Reconciliation:** `src/utils/reminderScheduler.js` runs on server startup (when MongoDB is connected) and on `CRAFTFLOW_REMINDER_INTERVAL_MINUTES` (default `15`, `.unref()`'d timer, overlap-locked, graceful shutdown, configurable `CRAFTFLOW_REMINDERS_ENABLED=true`, `CRAFTFLOW_REMINDER_TIME=09:00`, `CRAFTFLOW_TIMEZONE=Asia/Kolkata`). Startup immediately catches up any missed reminders, and order/fulfilment/payment mutations trigger immediate per-order reconciliation (`reconcileOrderNotifications` / `resolveAllOrderNotifications`). Notification summary reports `countBasis: 'notifications'` (`totalUnread`, `activeUnread`, `activeUrgent`, plus unresolved per-type counts).
- **Dashboard & Business Analytics (Step 10):** Read-only owner-scoped analytics built dynamically on `src/utils/analytics.js` reusing existing production, deadline, fulfilment, finance, and integer-paise money helpers. Distinguishes active in-flight statuses, fulfilled awaiting completion (`DELIVERED`, `PICKED_UP`), explicitly completed (`COMPLETED`), and cancelled (`CANCELLED`). Period filters (`startDate`, `endDate`, `preset`, `trendGranularity`) evaluate actual creation and lifecycle dates (`completedAt`, `cancelledAt` — never substituting `updatedAt`, reporting unknown-date counts when unavailable), while live workload and deadline analytics remain independent of historical date filters. Financial analytics separates priced order value, approved order value, fulfilled order value, pending payments, retained cancelled funds, net cash flow, and profit margins while excluding voided records and incomplete pricing from order revenue totals.
- **Calendar & Order Scheduling (Step 11):** Derives calendar events dynamically from existing `Order` records without a separate `CalendarEvent` collection or duplicate deadline records (`ORDER_DEADLINE`, `PRODUCTION_START`, `PRODUCTION_END`, `CUSTOMER_PICKUP`, `PAYMENT_DUE` with statuses `UPCOMING`, `DUE_TODAY`, `OVERDUE`, `COMPLETED`, `CANCELLED`). Adds optional embedded `productionSchedule` (`plannedStartDate`, `plannedEndDate`, `schedulingNotes`, `updatedBy`, `updatedAt`) and `productionScheduleHistory[]` on `Order`. Scheduling validates `plannedEndDate >= plannedStartDate` and `plannedEndDate <= expectedDeliveryDate`, permits scheduling in `NEW`, `CONFIRMED`, and `IN_PROGRESS` without altering order status, customer approval, or actual production timestamps, requires an audited `reason` to clear an existing schedule, and surfaces `scheduleConflict` (`END_AFTER_EXPECTED_DELIVERY`) if `expectedDeliveryDate` is later pulled earlier rather than silently modifying dates. Views support `day`, Monday-start `week`, `month`, and bounded `custom` ranges (up to 93 days) in `CRAFTFLOW_TIMEZONE` (`Asia/Kolkata` default), including overlapping production spans and excluding cancelled/completed events from the default active view unless explicitly requested. Workload planning identifies multi-order days and reports `scheduledOrdersRemainingQuantity` explicitly without auto-distributing daily targets or assuming artisan capacity. Existing orders without schedules remain compatible without invented historical dates.
- **Security Hardening & Runtime Protections (Step 12):** Express app (`src/app.js`) applies HTTP security headers (`nosniff`, `DENY`, `no-referrer`, `same-site`, HSTS in production, `x-powered-by` disabled), explicit CORS allowlist handling via `CORS_ORIGIN`, `express.json({ limit })` (`BODY_SIZE_LIMIT`, `413` on oversized bodies, `400` on invalid JSON), recursive NoSQL `$`-operator and prototype-pollution key rejection (`sanitizeRequest`), public `/api/auth` rate limiting (`429` + `Retry-After`), strict string input guards on login credentials, `http`/`https`-only website URL validation on artisan profiles, and production error redaction (`500 Internal Server Error` without stack traces or DB internals).
- **Known Limitations & Scalability Notes:**
  - Feature scope: full-order delivery only, manual financial/order entry only, in-app persisted notifications only, manual production scheduling only (no Google Calendar/Outlook sync, email/SMS/WhatsApp/Instagram delivery, payment gateways, or auto-rescheduling).
  - Scalability notes: `GET /api/orders`, `GET /api/customers`, and `GET /api/product-templates` currently return full owner-scoped arrays (whereas `GET /api/notifications`, `GET /api/dashboard/deadlines`, and `GET /api/calendar/*` enforce limits/date bounds); embedded audit/financial/schedule history arrays grow inside `Order` documents; the auth rate limiter and scheduler overlap lock are in-process (single Node instance).
- **Frontend Integration Requirements:**
  - Authenticate every protected route with `Authorization: Bearer <token>` (`OWNER`-only workflow; do not expose customer/staff signup).
  - Pass monetary inputs in rupees (2 decimal places max) or integer paise (`amountPaise`), and handle `400`, `401`, `403`, `404`, `409` (state conflicts / stale `revisionNumber` or `customerRevisionNumber` / `expectedRevisionNumber`), `413`, and `429` cleanly.
  - Format calendar/deadline dates consistently with `Asia/Kolkata` (`YYYY-MM-DD` or explicit ISO timestamps) and preserve explicit approval (`customerRevisionNumber`) and clear `reason` prompts on voiding, withdrawals, reopening, and schedule clearing.

---

## 7. API Endpoints

### Health Endpoint
- **`GET /api/health`** (Public) - Server health check.

### Authentication Endpoints
- **`POST /api/auth/register`** (Public) - Register a new artisan `OWNER` account.
- **`POST /api/auth/login`** (Public) - Authenticate `OWNER` credentials and receive a JWT.
- **`GET /api/auth/me`** (Protected - `OWNER` only) - Retrieve the currently authenticated owner's safe profile.

### Artisan Business Profile Endpoints
- **`POST /api/artisan-profile`** (Protected - `OWNER` only) - Create primary business profile.
- **`GET /api/artisan-profile/me`** (Protected - `OWNER` only) - Get authenticated owner's business profile.
- **`PATCH /api/artisan-profile/me`** (Protected - `OWNER` only) - Update authenticated owner's business profile.

### Customer Management Endpoints
- **`POST /api/customers`** (Protected - `OWNER` only) - Add a new customer record.
- **`GET /api/customers`** (Protected - `OWNER` only) - Get all customers belonging to the authenticated owner (supports optional `?search=customerName` case-insensitive partial name search).
- **`GET /api/customers/:id`** (Protected - `OWNER` only) - Get a single customer belonging to the authenticated owner.
- **`PATCH /api/customers/:id`** (Protected - `OWNER` only) - Update customer details (including phone number).
- **`DELETE /api/customers/:id`** (Protected - `OWNER` only) - Delete a customer (guarded against future order references).
- **`POST /api/customers/:id/addresses`** (Protected - `OWNER` only) - Add a saved address to a customer.
- **`PATCH /api/customers/:id/addresses/:addressId`** (Protected - `OWNER` only) - Edit an existing saved address.
- **`DELETE /api/customers/:id/addresses/:addressId`** (Protected - `OWNER` only) - Delete a saved address.
- **`PATCH /api/customers/:id/addresses/:addressId/default`** (Protected - `OWNER` only) - Mark a saved address as the default address.

### Dynamic Product Template Endpoints
- **`POST /api/product-templates`** (Protected - `OWNER` only) - Create a new dynamic product template.
- **`GET /api/product-templates`** (Protected - `OWNER` only) - List templates belonging to the authenticated owner (supports optional `category` and `isActive` query filters).
- **`GET /api/product-templates/:id`** (Protected - `OWNER` only) - Get a single owned product template.
- **`PATCH /api/product-templates/:id`** (Protected - `OWNER` only) - Update template details and customizable fields.
- **`DELETE /api/product-templates/:id`** (Protected - `OWNER` only) - Delete an owned product template.

### Custom Order Endpoints
- **`POST /api/orders`** (Protected - `OWNER` only) - Create a custom order with multiple items for one customer and one active product template, capturing customer, delivery address, and template snapshots.
- **`GET /api/orders`** (Protected - `OWNER` only) - List orders belonging to the authenticated owner with `productionSummary`, `deadlineSummary`, `fulfilmentSummary`, and `financeSummary` (supports optional `status`, `customerId`, `productTemplateId`, `orderNumber`, `deadlineStatus`, `fulfilmentMethod`, `paymentStatus`, and `paymentDeadlineStatus` query filters).
- **`GET /api/orders/:id`** (Protected - `OWNER` only) - Get a single owned order with `productionSummary`, `deadlineSummary`, `fulfilmentSummary`, and `financeSummary`.
- **`PATCH /api/orders/:id`** (Protected - `OWNER` only) - Update permitted order details (`notes`, `expectedDeliveryDate`, `deliveryAddress`/`deliveryAddressId`, `items`) and record embedded revision history.
- **`GET /api/orders/:id/history`** (Protected - `OWNER` only) - Retrieve embedded modification history for an owned order.
- **`PATCH /api/orders/:id/approval`** (Protected - `OWNER` only) - Manually record customer approval or rejection (`APPROVED`, `REJECTED`) requiring an explicit current `customerRevisionNumber` and `approvalChannel`.
- **`GET /api/orders/:id/approval`** (Protected - `OWNER` only) - Retrieve current approval details and embedded approval history.
- **`GET /api/orders/:id/production`** (Protected - `OWNER` only) - Retrieve item-level production details and computed overall `productionSummary`.
- **`PATCH /api/orders/:id/items/:itemId/production`** (Protected - `OWNER` only) - Update `completedQuantity` and/or `productionNotes` for an item on an approved `IN_PROGRESS` order.
- **`GET /api/orders/:id/production/history`** (Protected - `OWNER` only) - Retrieve embedded production history for an owned order.
- **`GET /api/orders/:id/fulfilment`** (Protected - `OWNER` only) - Retrieve fulfilment details and calculated `fulfilmentSummary` for an owned order.
- **`PATCH /api/orders/:id/fulfilment`** (Protected - `OWNER` only) - Update permitted fulfilment details according to the order lifecycle.
- **`GET /api/orders/:id/fulfilment/history`** (Protected - `OWNER` only) - Retrieve embedded fulfilment history for an owned order.
- **`GET /api/orders/:id/finance`** (Protected - `OWNER` only) - Retrieve pricing, payment summary, expense summary, profitability, and payment deadline status.
- **`PATCH /api/orders/:id/pricing`** (Protected - `OWNER` only) - Update item prices, delivery charges, discount, `paymentDueDate`, or `financialNotes`.
- **`GET /api/orders/:id/payments`** (Protected - `OWNER` only) - List payment records and payment summary.
- **`POST /api/orders/:id/payments`** (Protected - `OWNER` only) - Record a payment (`{ amount, paymentDate, paymentMethod, paymentType, transactionReference?, notes?, idempotencyKey? }`).
- **`PATCH /api/orders/:id/payments/:paymentId/void`** (Protected - `OWNER` only) - Void an incorrect payment record with `{ reason }`.
- **`GET /api/orders/:id/expenses`** (Protected - `OWNER` only) - List expense records and profitability summary.
- **`POST /api/orders/:id/expenses`** (Protected - `OWNER` only) - Record an expense (`{ category, description, amount, expenseDate, notes?, idempotencyKey? }`).
- **`PATCH /api/orders/:id/expenses/:expenseId/void`** (Protected - `OWNER` only) - Void an incorrect expense record with `{ reason }`.
- **`GET /api/orders/:id/finance/history`** (Protected - `OWNER` only) - Retrieve embedded `financialHistory[]`.
- **`PATCH /api/orders/:id/status`** (Protected - `OWNER` only) - Update order status across production, dispatch, delivery/pickup handover, withdrawal, and final `COMPLETED` closure.
- **`DELETE /api/orders/:id`** (Protected - `OWNER` only) - Permanently delete only unmodified `NEW` orders without modification, approval, or production history.

### Notifications & Smart Reminders Endpoints
- **`GET /api/notifications`** (Protected - `OWNER` only) - List notifications belonging to the authenticated owner (supports optional `type`, `priority`, `isRead`, `isResolved`, `orderId`, `page`, and `limit` query filters).
- **`GET /api/notifications/summary`** (Protected - `OWNER` only) - Get active notification summary (`totalUnread`, `activeUnread`, `activeUrgent`, unresolved per-type counts, and `countBasis: 'notifications'`).
- **`PATCH /api/notifications/read-all`** (Protected - `OWNER` only) - Mark all unread notifications belonging to the authenticated owner as read.
- **`GET /api/notifications/:id`** (Protected - `OWNER` only) - Get a single owned notification (returns `404` if not found or owned by another artisan).
- **`PATCH /api/notifications/:id/read`** (Protected - `OWNER` only) - Mark a single owned notification as read (without altering `isResolved`).

### Dashboard & Business Analytics Endpoints
All endpoints support optional query filters `?startDate=...&endDate=...&preset=TODAY|LAST_7_DAYS|LAST_30_DAYS|THIS_MONTH|ALL_TIME&trendGranularity=DAY|WEEK|MONTH&deadlineLimit=1..100`.
- **`GET /api/dashboard`** (Protected - `OWNER` only) - Retrieve full dashboard overview, order analytics, production analytics, deadline analytics, financial analytics, and fulfilment performance.
- **`GET /api/dashboard/overview`** (Protected - `OWNER` only) - Retrieve order status counts, active/fulfilled/completed breakdown, deadline alerts, customers, active templates, pending payments, and notification counts.
- **`GET /api/dashboard/orders`** (Protected - `OWNER` only) - Retrieve order status/template/method distribution, dated lifecycle period counts, unknown-date counts, creation trends, and completion/cancellation rates.
- **`GET /api/dashboard/production`** (Protected - `OWNER` only) - Retrieve active non-cancelled production quantities, overall ratio-based completion percentage, and template workload grouping.
- **`GET /api/dashboard/deadlines`** (Protected - `OWNER` only) - Retrieve urgency-sorted lightweight lists and counts for delivery deadlines, payment deadlines, overdue items, no-deadline orders, and customer pickups.
- **`GET /api/dashboard/finance`** (Protected - `OWNER` only) - Retrieve integer-paise and INR financial analytics, distinguishing priced/approved/fulfilled/completed values, cash flow, expenses by category, and retained cancelled funds.
- **`GET /api/dashboard/fulfilment`** (Protected - `OWNER` only) - Retrieve fulfilment method distribution and on-time delivery performance (`onTimeDeliveryRate`, `averageDaysLate`, unknown count).

### Calendar & Order Scheduling Endpoints
- **`GET /api/calendar/events`** (Protected - `OWNER` only) - Retrieve dynamically derived calendar events grouped by date and overlapping production schedules (supports `?startDate=...&endDate=...&view=day|week|month|custom&eventType=...&eventStatus=...&orderStatus=...&productTemplateId=...`; default active view excludes cancelled/completed events unless filtered explicitly).
- **`GET /api/calendar/workload`** (Protected - `OWNER` only) - Retrieve daily workload counts (scheduled production orders, multi-order flags, deliveries due, scheduled pickups, payments due, remaining production quantities of overlapping scheduled orders, and scheduling conflicts).
- **`GET /api/calendar/unscheduled`** (Protected - `OWNER` only) - Retrieve active production-eligible orders (`NEW`, `CONFIRMED`, `IN_PROGRESS`) missing a complete production schedule.
- **`GET /api/orders/:id/schedule`** (Protected - `OWNER` only) - Retrieve `productionSchedule`, `scheduleConflict`, and `productionScheduleHistory` for an owned order.
- **`PATCH /api/orders/:id/schedule`** (Protected - `OWNER` only) - Set, reschedule, or explicitly clear (`clearSchedule: true` + `reason`) planned production dates with optimistic concurrency protection (`expectedRevisionNumber`), preserving customer approval and order status.

---

## 8. Request & Response Examples

### 1. Register Artisan Owner (`POST /api/auth/register`)
**Request:**
```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "TestPassword@123"
}
```

**Response (201 Created):**
```json
{
  "success": true,
  "message": "Artisan owner registered successfully",
  "data": {
    "user": {
      "id": "66f6...",
      "name": "Jane Doe",
      "email": "jane@example.com",
      "role": "OWNER",
      "isActive": true,
      "createdAt": "2026-09-21T21:30:00.000Z",
      "updatedAt": "2026-09-21T21:30:00.000Z"
    },
    "token": "eyJhbGciOiJIUzI1Ni..."
  }
}
```

### 2. Create Artisan Profile (`POST /api/artisan-profile`)
*Requires `Authorization: Bearer <OWNER_JWT_TOKEN>`*

**Request:**
```json
{
  "businessName": "Rohitha Creations",
  "businessDescription": "Custom handmade jewelry & accessories",
  "craftCategory": "Handmade Accessories",
  "contactEmail": "business@example.com",
  "contactPhone": "9876543210",
  "city": "Guntur",
  "state": "Andhra Pradesh",
  "country": "India",
  "postalCode": "522001",
  "socialLinks": {
    "instagram": "https://instagram.com/rohitha_creations",
    "whatsapp": "+919876543210",
    "website": "https://rohithacreations.com"
  }
}
```

**Response (201 Created):**
```json
{
  "success": true,
  "message": "Artisan profile created successfully",
  "data": {
    "profile": {
      "id": "66f7...",
      "ownerId": "66f6...",
      "businessName": "Rohitha Creations",
      "businessDescription": "Custom handmade jewelry & accessories",
      "craftCategory": "Handmade Accessories",
      "contactEmail": "business@example.com",
      "contactPhone": "9876543210",
      "city": "Guntur",
      "state": "Andhra Pradesh",
      "country": "India",
      "postalCode": "522001",
      "socialLinks": {
        "instagram": "https://instagram.com/rohitha_creations",
        "whatsapp": "+919876543210",
        "facebook": "",
        "website": "https://rohithacreations.com"
      },
      "businessLogo": "",
      "isActive": true,
      "createdAt": "2026-09-21T21:55:00.000Z",
      "updatedAt": "2026-09-21T21:55:00.000Z"
    }
  }
}
```

### 3. Update Artisan Profile (`PATCH /api/artisan-profile/me`)
*Requires `Authorization: Bearer <OWNER_JWT_TOKEN>`*

**Request:**
```json
{
  "city": "Vijayawada",
  "businessDescription": "Premium handmade artisan gifts"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Artisan profile updated successfully",
  "data": {
    "profile": {
      "id": "66f7...",
      "ownerId": "66f6...",
      "businessName": "Rohitha Creations",
      "businessDescription": "Premium handmade artisan gifts",
      "craftCategory": "Handmade Accessories",
      "contactEmail": "business@example.com",
      "contactPhone": "9876543210",
      "city": "Vijayawada",
      "state": "Andhra Pradesh",
      "country": "India",
      "postalCode": "522001",
      "socialLinks": {
        "instagram": "https://instagram.com/rohitha_creations",
        "whatsapp": "+919876543210",
        "facebook": "",
        "website": "https://rohithacreations.com"
      },
      "businessLogo": "",
      "isActive": true,
      "createdAt": "2026-09-21T21:55:00.000Z",
      "updatedAt": "2026-09-21T21:57:00.000Z"
    }
  }
}
```

---

## 9. Testing Instructions

> **Important:** Run automated test suites against an isolated local MongoDB database (`MONGO_URI` / `MONGO_URI_TEST`), never against your production or MongoDB Atlas database.

### Run Automated Verification Suites:
1. **Authentication Suite**:
   ```bash
   npm run test:auth
   ```
   *(or `node src/utils/testAuth.js`)*

2. **Artisan Profile Regression Suite**:
   ```bash
   npm run test:profile
   ```
   *(or `node src/utils/testArtisanProfile.js`)*

3. **Customer Management Suite**:
   ```bash
   npm run test:customer
   ```
   *(or `node src/utils/testCustomer.js`)*

4. **Dynamic Product Templates Suite**:
   ```bash
   npm run test:templates
   ```
   *(or `node src/utils/testProductTemplate.js`)*

5. **Custom Order Management Suite**:
   ```bash
   npm run test:orders
   ```
   *(or `node src/utils/testOrder.js`)*

6. **Order Reference Images Suite**:
   ```bash
   npm run test:refimages
   ```
   *(or `node src/utils/testReferenceImages.js`)*

7. **Inline Customer Order Suite**:
   ```bash
   npm run test:inlinecustomer
   ```
   *(or `node src/utils/testInlineCustomerOrder.js`)*

8. **Order Modification & Manual Approval Suite**:
   ```bash
   npm run test:modifications
   ```
   *(or `node src/utils/testOrderModification.js`)*

9. **Production Tracking & Deadline Readiness Suite**:
   ```bash
   npm run test:production
   ```
   *(or `node src/utils/testProduction.js`)*

10. **Delivery & Fulfilment Management Suite**:
    ```bash
    npm run test:fulfilment
    ```
    *(or `node src/utils/testFulfilment.js`)*

11. **Payments & Financial Management Suite**:
    ```bash
    npm run test:finance
    ```
    *(or `node src/utils/testFinance.js`)*

12. **Smart Reminders & Notifications Suite**:
    ```bash
    npm run test:notifications
    ```
    *(or `node src/utils/testNotifications.js`)*

13. **Dashboard & Business Analytics Suite**:
    ```bash
    npm run test:dashboard
    ```
    *(or `node src/utils/testDashboard.js`)*

14. **Calendar & Order Scheduling Suite**:
    ```bash
    npm run test:calendar
    ```
    *(or `node src/utils/testCalendar.js`)*

15. **End-to-End Integration Suite** *(uses isolated `MONGO_URI_TEST` / `craftflow_step12_integration` DB)*:
    ```bash
    npm run test:integration
    ```
    *(or `node src/utils/testIntegration.js`)*

16. **Security & Hardening Suite** *(uses isolated `MONGO_URI_TEST` / `craftflow_step12_security` DB)*:
    ```bash
    npm run test:security
    ```
    *(or `node src/utils/testSecurity.js`)*

17. **Run All 16 Test Suites Sequentially (stops on failure)**:
    ```bash
    npm run test:all
    ```
