# CraftFlow Frontend

Modern Teal &amp; Coral watercolor studio frontend for **CraftFlow — Artisan Business Workspace**.

## Tech Stack
- React 18 (JavaScript) + Vite 6
- Tailwind CSS (`Playfair Display` + `Inter`)
- React Router DOM v7
- Axios + TanStack React Query
- Zustand (auth session store)
- Recharts, Lucide React &amp; Sonner

## Environment Configuration
Copy `.env.example` to `.env`:
```powershell
Copy-Item .env.example .env
```

`VITE_API_BASE_URL=http://localhost:5000/api`

## Start Development Server
```powershell
cd frontend
npm ci
npm run dev
```

- **App URL:** `http://localhost:5173`
- **Public Routes:** `/` (Landing), `/signin`, `/signup`
- **Authenticated Workspace:** `/onboarding`, `/dashboard`, `/orders`, `/customers`, `/templates`, `/production`, `/deliveries`, `/finances`, `/calendar`, `/notifications`, `/settings`
- **Design System Preview (dev only):** `http://localhost:5173/__design-system`

## Production Build
```powershell
npm run build
```
