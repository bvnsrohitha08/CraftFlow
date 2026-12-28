# CraftFlow — Artisan Business Workspace

**CraftFlow** is a full-stack custom-order, production, fulfilment, and financial management platform built for independent artisans across disciplines such as pottery, embroidery, tailoring, crochet, weaving, woodworking, painting, and handmade jewellery.

---

## Features

- **Artisan-Only Authentication & Onboarding**: Secure JWT + bcrypt authentication (`OWNER` role) with a guided 3-step studio onboarding flow (`ArtisanProfile`).
- **Customer Directory & Saved Addresses**: Internal customer records with multiple saved shipping addresses and default-address management.
- **Dynamic Product Templates**: Craft-independent customizable product templates supporting `text`, `textarea`, `number`, `select`, `checkbox`, and `date` fields.
- **Custom Order Management & Reference Images**: Multi-item custom orders with immutable template/customer snapshots, inline customer creation, reference image uploads, revision tracking, and manual customer approval logging.
- **Item-Level Production Tracking**: Track completed quantities per item, production history, and timezone-aware deadline readiness (`Asia/Kolkata` default).
- **Delivery & Fulfilment Management**: Full support for `COURIER`, `LOCAL_DELIVERY`, and `CUSTOMER_PICKUP` workflows with dispatch locks and on-time performance metrics.
- **Payments, Expenses & Profitability (INR)**: Integer-paise financial calculations, idempotent payments, voiding with audit reasons, order expenses, and profit margins.
- **Smart Reminders & Notifications**: Background reminder scheduler and persistent notifications for delivery deadlines, overdue payments, and scheduled pickups.
- **Studio Dashboard & Calendar**: Live business analytics, production workload summaries, and day/week/month scheduling views.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 6, Tailwind CSS, React Router v7, TanStack React Query, Zustand, Axios, Recharts, Lucide React, Sonner |
| **Backend** | Node.js (ES Modules), Express 4, Mongoose 8, MongoDB, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `cors`, `dotenv` |
| **Database** | MongoDB Atlas (recommended) or Local MongoDB |

---

## Project Architecture

```text
CraftFlow/
├── backend/                  # Express REST API & MongoDB/Mongoose models
│   ├── src/
│   │   ├── config/           # Database connection & env validation
│   │   ├── controllers/      # Route handlers
│   │   ├── middleware/       # Auth, role, security, upload & error middleware
│   │   ├── models/           # Mongoose schemas (User, ArtisanProfile, Customer, Order, etc.)
│   │   ├── routes/           # Express API routers
│   │   ├── services/         # Business logic layer
│   │   ├── storage/          # Local reference-image storage adapter
│   │   └── utils/            # Money/paise, deadlines, calendar, analytics, scheduler & test suites
│   ├── .env.example
│   └── package.json
├── frontend/                 # React + Vite SPA
│   ├── public/images/        # Watercolor studio artwork & brand illustrations
│   ├── src/
│   │   ├── components/       # UI primitives, layout shell & module widgets
│   │   ├── hooks/            # React Query & auth hooks
│   │   ├── layouts/          # PublicLayout & shared WorkspaceLayout
│   │   ├── pages/            # Landing, Auth, Onboarding, Dashboard & workspace modules
│   │   ├── routes/           # Router & auth/profile guards
│   │   ├── services/         # Axios API clients
│   │   ├── stores/           # Zustand auth store
│   │   └── styles/           # Design tokens & shared watercolor canvas CSS
│   ├── .env.example
│   └── package.json
└── scripts/                  # Windows startup helper scripts
```

---

## Prerequisites

- **Node.js** v18+ (LTS recommended; verified on Node.js v24)
- **npm** v9+
- **MongoDB Atlas** cluster (or a running local MongoDB instance on `127.0.0.1:27017`)

---

## MongoDB Atlas Configuration

1. Create a cluster in [MongoDB Atlas](https://www.mongodb.com/atlas) (e.g., `CraftFlowCluster`).
2. Under **Database Access**, create a database user with read/write permissions.
3. Under **Network Access**, add your current IP address to the IP Access List.
4. Copy your connection string and include the `/craftflow` database path before the `?` query string:
   ```text
   mongodb+srv://<username>:<url-encoded-password>@<cluster-host>/craftflow?retryWrites=true&w=majority
   ```
   - **Special characters in passwords:** URL-encode reserved characters (for example, `@` → `%40`).
   - **Windows DNS note:** If Node.js reports `querySrv ECONNREFUSED` when resolving `mongodb+srv://`, use Atlas's standard non-SRV multi-host connection string (`mongodb://shard-00-00...:27017,shard-00-01...:27017,shard-00-02...:27017/craftflow?ssl=true&replicaSet=...&authSource=admin`).

---

## Environment Variables

Copy the example templates and fill in your local values. Never commit `.env` files.

### Backend (`backend/.env`)
```bash
cp backend/.env.example backend/.env
```
| Variable | Description | Example / Default |
|---|---|---|
| `PORT` | Backend HTTP port | `5000` |
| `MONGO_URI` | MongoDB Atlas or local connection string | `mongodb://127.0.0.1:27017/craftflow` |
| `NODE_ENV` | Runtime mode (`development` or `production`) | `development` |
| `JWT_SECRET` | Strong random secret (required; min 16 chars in production) | *(generate with `crypto.randomBytes(32).toString('hex')`)* |
| `JWT_EXPIRES_IN` | JWT expiration duration | `7d` |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated | `http://localhost:5173` |
| `CRAFTFLOW_TIMEZONE` | IANA timezone for deadlines & reminders | `Asia/Kolkata` |
| `CRAFTFLOW_REMINDERS_ENABLED` | Enable background reminder scheduler | `true` |
| `CRAFTFLOW_REMINDER_INTERVAL_MINUTES` | Scheduler polling interval (minutes) | `15` |
| `CRAFTFLOW_REMINDER_TIME` | Daily reminder trigger time (`HH:mm`) | `09:00` |
| `BODY_SIZE_LIMIT` | JSON request body limit | `100kb` |
| `AUTH_RATE_LIMIT_MAX` | Max requests per auth rate-limit window | `100` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | Auth rate-limit window in milliseconds | `900000` |
| `SEED_OWNER_NAME` / `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` | Optional; used **only** if manually running `npm run seed:owner` | — |

### Frontend (`frontend/.env`)
```bash
cp frontend/.env.example frontend/.env
```
| Variable | Description | Default |
|---|---|---|
| `VITE_API_BASE_URL` | Backend API base URL | `http://localhost:5000/api` |

---

## Installation & Startup

### 1. Install Dependencies
```bash
cd backend && npm ci
cd ../frontend && npm ci
```

### 2. Start Backend & Frontend
In Terminal 1 (Backend):
```bash
cd backend
npm start        # or `npm run dev` for nodemon auto-reload
```
Verify API health at `http://localhost:5000/api/health`.

In Terminal 2 (Frontend):
```bash
cd frontend
npm run dev
```
Open **http://localhost:5173** and create your first artisan owner account directly via **Get Started** (`/signup`).

> **Windows Shortcut:** You can also launch both servers via `START_CRAFTFLOW.cmd` once dependencies and `.env` files are configured.

---

## Testing & Production Build

### Frontend Production Build
```bash
cd frontend
npm run build
```

### Backend Regression Suites (16 Suites)
> **Important:** Always run automated backend tests against an **isolated local test database**—never against your production or Atlas database.

**Windows PowerShell:**
```powershell
cd backend
$env:MONGO_URI = "mongodb://127.0.0.1:27017/craftflow_test"
$env:MONGO_URI_TEST = "mongodb://127.0.0.1:27017/craftflow_test_integration"
npm run test:all
```

**macOS / Linux:**
```bash
cd backend
MONGO_URI="mongodb://127.0.0.1:27017/craftflow_test" \
MONGO_URI_TEST="mongodb://127.0.0.1:27017/craftflow_test_integration" \
npm run test:all
```

See [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md) for module-specific documentation.
