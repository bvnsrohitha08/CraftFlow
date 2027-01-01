# 🌿 CraftFlow — Artisan Business Workspace

**🚀 Live Application:** [https://craftflow-gamma.vercel.app/](https://craftflow-gamma.vercel.app/)

**CraftFlow** is a full-stack custom-order, production, fulfilment, and financial management platform built for independent artisans across disciplines such as pottery, embroidery, tailoring, crochet, weaving, woodworking, painting, and handmade jewellery.

---

## ✨ Features

- **Artisan-Only Authentication & Onboarding:** Secure JWT + bcrypt authentication (`OWNER` role) with a guided 3-step studio onboarding flow (`ArtisanProfile`).
- **Customer Directory & Saved Addresses:** Internal customer records with multiple saved shipping addresses and default-address management.
- **Dynamic Product Templates:** Craft-independent customizable product templates supporting `text`, `textarea`, `number`, `select`, `checkbox`, and `date` fields.
- **Custom Order Management & Reference Images:** Multi-item custom orders with immutable template/customer snapshots, inline customer creation, reference image uploads, revision tracking, and manual customer approval logging.
- **Item-Level Production Tracking:** Track completed quantities per item, production history, and timezone-aware deadline readiness (`Asia/Kolkata` default).
- **Delivery & Fulfilment Management:** Full support for `COURIER`, `LOCAL_DELIVERY`, and `CUSTOMER_PICKUP` workflows with dispatch locks and on-time performance metrics.
- **Payments, Expenses & Profitability (INR):** Integer-paise financial calculations, idempotent payments, voiding with audit reasons, order expenses, and profit margins.
- **Smart Reminders & Notifications:** Background reminder scheduler and persistent notifications for delivery deadlines, overdue payments, and scheduled pickups.
- **Studio Dashboard & Calendar:** Live business analytics, production workload summaries, and day/week/month scheduling views.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite 6, Tailwind CSS, React Router v7, TanStack React Query, Zustand, Axios, Recharts, Lucide React, Sonner |
| **Backend** | Node.js (ES Modules), Express 4, Mongoose 9, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `cors`, `dotenv` |
| **Database** | MongoDB Atlas or Local MongoDB |
| **Image Storage** | MongoDB GridFS |
| **Frontend Deployment** | Vercel |
| **Backend Deployment** | Render |
| **Version Control** | Git & GitHub |

---

## 🏗️ Project Architecture

```text
CraftFlow/
├── backend/                  # Express REST API & MongoDB/Mongoose models
│   ├── src/
│   │   ├── config/           # Database connection & env validation
│   │   ├── controllers/      # Route handlers
│   │   ├── middleware/       # Auth, role, security, upload & error middleware
│   │   ├── models/           # Mongoose schemas
│   │   ├── routes/           # Express API routers
│   │   ├── services/         # Business logic layer
│   │   ├── storage/          # Local & MongoDB GridFS storage adapters
│   │   └── utils/            # Money, deadlines, analytics, scheduler & tests
│   ├── .env.example
│   └── package.json
├── frontend/                 # React + Vite SPA
│   ├── public/images/        # Watercolor artwork & brand illustrations
│   ├── src/
│   │   ├── components/       # UI primitives, layout & module widgets
│   │   ├── hooks/            # React Query & auth hooks
│   │   ├── layouts/          # PublicLayout & shared WorkspaceLayout
│   │   ├── pages/            # Public, auth & workspace modules
│   │   ├── routes/           # Router & auth/profile guards
│   │   ├── services/         # Axios API clients
│   │   ├── stores/           # Zustand auth store
│   │   └── styles/           # Design tokens & shared watercolor CSS
│   ├── .env.example
│   ├── vercel.json
│   └── package.json
└── scripts/                  # Windows startup helper scripts
```

---

## 📋 Prerequisites

- **Node.js** `>= 22.0.0` (Node 22 LTS recommended for Mongoose 9 compatibility)
- **npm** v10+
- **MongoDB Atlas** cluster or a running local MongoDB instance on `127.0.0.1:27017`
- **Git**

---

## 🗄️ MongoDB Atlas Configuration

1. Create a cluster in [MongoDB Atlas](https://www.mongodb.com/atlas), for example, `CraftFlowCluster`.
2. Under **Database Access**, create a restricted database user with `readWrite` permission scoped only to your CraftFlow database.
3. For public demos or staging deployments, use a separate database name, such as `craftflow_demo`, isolated from your personal or production studio database.
4. Under **Network Access**, allow your local IP address for development and the appropriate outbound IP addresses or ranges of your deployment service.
5. Copy your connection string and include the database name before the query parameters:

   ```text
   mongodb+srv://<username>:<url-encoded-password>@<cluster-host>/craftflow?retryWrites=true&w=majority
   ```

> **Note:** URL-encode special characters in database passwords. For example, `@` becomes `%40`.

> **Windows DNS Note:** If Node.js reports `querySrv ECONNREFUSED` when resolving `mongodb+srv://`, use the standard non-SRV multi-host connection string provided by MongoDB Atlas.

---

## 🔐 Environment Variables

Copy the example environment files and configure them with your local values.

**Never commit `.env` files, database credentials, or JWT secrets to GitHub.**

### Backend (`backend/.env`)

```bash
cp backend/.env.example backend/.env
```

| Variable | Description | Example / Default |
| --- | --- | --- |
| `PORT` | Backend HTTP port | `5000` |
| `MONGO_URI` | MongoDB Atlas or local connection string | `mongodb://127.0.0.1:27017/craftflow` |
| `NODE_ENV` | Runtime environment | `development` |
| `JWT_SECRET` | Strong random authentication secret | Generate a secure random secret |
| `JWT_EXPIRES_IN` | JWT expiration duration | `7d` |
| `CORS_ORIGIN` | Allowed frontend origins, comma-separated | `http://localhost:5173` |
| `STORAGE_DRIVER` | Reference image storage driver (`local` or `gridfs`) | `local` in development, `gridfs` in production |
| `TRUST_PROXY` | Trust a single reverse-proxy hop | Automatically enabled in production |
| `CRAFTFLOW_TIMEZONE` | Timezone for reminders and deadlines | `Asia/Kolkata` |
| `CRAFTFLOW_REMINDERS_ENABLED` | Enable background reminder scheduler | `true` |
| `CRAFTFLOW_REMINDER_INTERVAL_MINUTES` | Reminder polling interval | `15` |
| `CRAFTFLOW_REMINDER_TIME` | Daily reminder trigger time | `09:00` |
| `BODY_SIZE_LIMIT` | JSON request body limit | `100kb` |
| `AUTH_RATE_LIMIT_MAX` | Maximum authentication requests per window | `100` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | Authentication rate-limit window in milliseconds | `900000` |
| `SEED_OWNER_NAME` | Optional manual seed account name | — |
| `SEED_OWNER_EMAIL` | Optional manual seed account email | — |
| `SEED_OWNER_PASSWORD` | Optional manual seed account password | — |

Generate a secure JWT secret using:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Frontend (`frontend/.env`)

```bash
cp frontend/.env.example frontend/.env
```

| Variable | Description | Default |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Backend API base URL | `http://localhost:5000/api` |

---

## ⚙️ Installation & Startup

### 1. Clone the Repository

```bash
git clone https://github.com/bvnsrohitha08/CraftFlow.git
cd CraftFlow
```

### 2. Install Backend Dependencies

```bash
cd backend
npm ci
```

### 3. Install Frontend Dependencies

```bash
cd ../frontend
npm ci
```

### 4. Configure Environment Variables

Create the backend and frontend `.env` files using their respective `.env.example` templates.

### 5. Start the Backend

Open a terminal from the project root:

```bash
cd backend
npm start
```

Alternatively, use development mode:

```bash
npm run dev
```

Backend API health endpoint:

```text
http://localhost:5000/api/health
```

### 6. Start the Frontend

Open another terminal from the project root:

```bash
cd frontend
npm run dev
```

Visit:

[http://localhost:5173](http://localhost:5173/)

Create your first artisan owner account directly through **Get Started** on the landing page.

> **Windows Shortcut:** Both servers can also be launched using `START_CRAFTFLOW.cmd` after installing dependencies and configuring environment variables.

---

## ☁️ Production Deployment

CraftFlow is deployed using a decoupled cloud architecture:

| Service | Platform |
| --- | --- |
| Frontend | Vercel |
| Backend REST API | Render |
| Database | MongoDB Atlas |
| Persistent Reference Images | MongoDB GridFS |

### 1. Backend on Render

| Setting | Value |
| --- | --- |
| Service Type | Web Service |
| Root Directory | `backend` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |
| Node.js Version | 22 |

#### Production Environment Variables

```env
NODE_ENV=production
NODE_VERSION=22
MONGO_URI=<your-mongodb-atlas-connection-string>
JWT_SECRET=<your-secure-production-secret>
JWT_EXPIRES_IN=7d
CORS_ORIGIN=https://craftflow-gamma.vercel.app
STORAGE_DRIVER=gridfs
CRAFTFLOW_TIMEZONE=Asia/Kolkata
CRAFTFLOW_REMINDERS_ENABLED=true
CRAFTFLOW_REMINDER_INTERVAL_MINUTES=15
CRAFTFLOW_REMINDER_TIME=09:00
BODY_SIZE_LIMIT=100kb
```

Do not configure `SEED_OWNER_*` variables in production unless specifically required for an authorized manual seeding operation.

### 2. Frontend on Vercel

| Setting | Value |
| --- | --- |
| Root Directory | `frontend` |
| Framework Preset | Vite |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

#### Environment Variables

```env
VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api
```

SPA routing is configured through `frontend/vercel.json`, enabling direct navigation and page refreshes on React Router routes.

---

## 🖼️ Persistent Reference Image Storage

CraftFlow uses MongoDB GridFS to store reference images persistently in production through the `referenceImages` bucket.

- Reference images survive backend restarts and redeployments.
- Image access is protected through authenticated API endpoints.
- Upload validation enforces file type, file size, and image count restrictions.
- Reference image deletion removes the associated stored file.
- The storage adapter architecture supports future integration with external cloud storage providers such as Cloudinary.

> **Storage Limit:** The configured MongoDB Atlas free-tier cluster provides 512 MB of total storage shared between application data and reference images. Monitor storage usage as the number of orders grows.

---

## ⏰ Free-Tier Deployment Considerations

Render free-tier services may spin down after periods of inactivity.

- Initial requests may experience a cold-start delay.
- The frontend API client uses a 60-second request timeout.
- The reminder scheduler performs an immediate catch-up evaluation when the backend starts.
- Application records and GridFS reference images remain persistent in MongoDB Atlas.

---

## 🛡️ Security

CraftFlow implements security measures including:

- JWT-based authentication.
- Bcrypt password hashing.
- Owner-scoped database access.
- Role-based authorization.
- Authentication rate limiting.
- Strict CORS configuration.
- Protected reference image retrieval.
- Request and file upload validation.
- Production error-message redaction.
- HTTP Strict Transport Security (HSTS).
- Environment-based secret management.
- Reverse-proxy configuration for production deployments.

---

## 🧪 Testing & Production Build

### Frontend Production Build

```bash
cd frontend
npm run build
```

### Backend Regression Testing

CraftFlow includes 16 automated backend regression test suites covering:

- Authentication
- Artisan profiles
- Customers
- Product templates
- Orders
- Reference images
- Inline customer creation
- Order modifications
- Production management
- Fulfilment
- Financial management
- Notifications
- Dashboard analytics
- Calendar management
- Integration workflows
- Security

> **Important:** Always run automated tests against isolated local test databases. Never run regression tests against your production database.

#### Windows PowerShell

```powershell
cd backend
$env:MONGO_URI = "mongodb://127.0.0.1:27017/craftflow_test"
$env:MONGO_URI_TEST = "mongodb://127.0.0.1:27017/craftflow_test_integration"
npm run test:all
```

#### macOS / Linux

```bash
cd backend
MONGO_URI="mongodb://127.0.0.1:27017/craftflow_test" \
MONGO_URI_TEST="mongodb://127.0.0.1:27017/craftflow_test_integration" \
npm run test:all
```

### Pre-Deployment Verification

| Verification | Result |
| --- | --- |
| Frontend Production Build | ✅ Passed |
| Backend Regression Tests | ✅ 16/16 Passed |
| Browser End-to-End Workflow | ✅ Passed |
| Desktop & Mobile Responsiveness | ✅ Verified |
| MongoDB Atlas Connectivity | ✅ Verified |
| GridFS Storage Lifecycle | ✅ Passed |
| Dependency Vulnerability Audit | ✅ 0 vulnerabilities at the time of verification |

---

## 📚 Additional Documentation

- [Backend Documentation](backend/README.md)
- [Frontend Documentation](frontend/README.md)
- [Frontend Design Specification](frontend/DESIGN_SPECIFICATION.md)

---

**🌿 CraftFlow — Helping artisans focus on creativity while managing their business with ease.**
