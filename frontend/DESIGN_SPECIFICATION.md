# CraftFlow — Master Frontend Design Specification

## 1. Visual Identity & Theme Tokens

**Application Name:** CraftFlow  
**Tagline:** Artisan Business Workspace  
**Theme:** Modern Teal & Coral (Light Mode Only)

| Element | Hex Token | Usage |
|---|---|---|
| Main Background | `#F4F9F7` | App canvas and workspace backdrop |
| Primary Teal | `#287D78` | Active sidebar pill, primary CTA buttons, key icons, chart primary |
| Primary Hover | `#206963` | Hover state for primary buttons & links |
| Soft Mint | `#D7ECE6` | Sidebar & pastel KPI icon badges / secondary surfaces |
| Subtle Mint | `#EAF5F1` | Sidebar wash, table header tint, quick-action mint tiles |
| Coral Accent | `#ED947E` | Lotus inner crown, profit series, notification badges, warm accents |
| Light Coral Background | `#FCEBE5` | Profit KPI wash, quick-action coral tiles, urgency pills |
| Accessible Coral Text | `#B8442F` | Text on `#FCEBE5` / `#FFFFFF` meeting contrast requirements |
| Card Background | `#FFFFFF` | Content cards, tables, modals, inputs, search pills |
| Primary Text | `#263D3B` | Headings, KPI numerals, nav text, table rows |
| Secondary Text | `#647872` | Subtitles, metadata, table headers, placeholders |
| Borders | `#DCE8E4` | Card outlines, dividers, inputs, table borders |

### Typography
- **Brand & Major Headings:** `'Playfair Display', Georgia, 'Times New Roman', serif`
- **Interface, Body, Navigation, Forms & Tables:** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`

### Strict Visual Exclusions
- No dark mode or theme switcher.
- No blue-and-white generic admin look, dominant brown tones, heavy gradients, or heavy drop shadows.
- Preserve generous whitespace, `rounded-2xl` soft cards (`1px solid #DCE8E4`), subtle shadows, and restrained watercolor/botanical craft illustrations stored locally in `frontend/public/images/`.

---

## 2. Artistic Identity & Local Visual Assets
- Represents independent handmade artisans broadly (pottery, embroidery, painting, crochet, weaving, handmade jewellery, paper crafts) rather than any single craft.
- **Brand Crest:** Lotus-inspired multi-petal coral & sage-teal emblem (`CraftFlowLogo`).
- **Workspace Illustrations:** Watercolor/gouache studio still-life artwork (`artisan-studio-sidebar.jpg` anchored at bottom of sidebar) and delicate sage botanical sprigs (`BotanicalHeaderSprig`, `BotanicalCornerSprig`).
- Subsequent phases (Step 13.2 Welcome / Sign In / Sign Up, Step 13.7 Templates) will incorporate matching local multi-craft editorial illustrations (embroidery hoop, ceramic pot, yarn basket, woven textiles, jewellery) without flattening screenshots into backgrounds.

---

## 3. Workspace Shell (All Authenticated Pages)
- **Left Sidebar (`Sidebar.jsx`, ~236px):** Soft mint wash (`#EDF7F3` -> `#E5F3EE`), `CraftFlowLogo` at top, single-column nav in exact order:
  1. `Dashboard` (`Home`)
  2. `Orders` (`ShoppingBag`)
  3. `Customers` (`Users`)
  4. `Product Templates` (`Layers`)
  5. `Production` (`Wrench`)
  6. `Calendar` (`Calendar`)
  7. `Deliveries` (`Truck`)
  8. `Finances` (`Wallet`)
  9. `Notifications` (`Bell` + circular coral unread count badge)
  10. `Settings` (`Settings`, separated slightly below)
  - Active item: solid `#287D78` teal rounded pill with white icon & text.
  - Bottom: local craft still-life artwork blended cleanly.
  - Adapts into a slide-over drawer on mobile/tablet (`< lg`).
- **Top Header (`TopHeader.jsx`):** Botanical leaf accent behind center, `Playfair Display` personalized greeting (`Good morning/afternoon/evening, <Name>!`), subtitle, rounded-full search bar, bell button with unread indicator, and circular teal initial avatar + chevron profile dropdown (`Workspace Settings`, `Sign Out`).

---

## 4. Page-by-Page Specification & Backend Alignment

> **Core Alignment Rule:** Where an illustrative mockup displays features not supported by CraftFlow business rules, **preserve the exact visual aesthetic and layout** while adhering strictly to actual CraftFlow backend contracts.

1. **`/` Welcome Page (Step 13.2):** CraftFlow logo + header links (`Features`, `How It Works`, `About` smooth anchors + `Sign In` / `Get Started`), low-intensity botanical/multi-craft backdrop (embroidery hoop, clay pot, yarn basket), bold serif title + description, `Get Started ->` & `Sign In` CTAs, 4 feature cards (`Order Management`, `Production Tracking`, `Finances`, `Studio Calendar`). Remove dev/API status cards and preview links from user-facing welcome page.
2. **`/signin` Sign In (Step 13.2):** Split-screen illustrated auth card (pottery & yarn watercolor panel on left, `Welcome Back!` form on right with `Email Address`, `Password` + eye visibility toggle, `Sign In` button, `Create an Account` link). Connected to `POST /api/auth/login`. Omit unsupported `Remember me` / `Forgot Password?` controls.
3. **`/signup` Sign Up (Step 13.2):** Matching split-screen illustrated card (woven basket & yarn left panel, `Create Your Artisan Account` right form: `Full Name`, `Email Address`, `Password`, `Confirm Password`, eye toggles, `Create Account`, `Sign In` link). Connected to `POST /api/auth/register` (`OWNER`-only; no role selector or customer/staff signup).
4. **`/onboarding` Business Profile Onboarding (Step 13.3):** 3-step centered stepper (`1 Business Info`, `2 Artisan Details`, `3 Preferences / Review`) with Back/Next and `Skip for Now`. Fields mapped to `POST /api/artisan-profile`: flexible `businessName`, freeform `craftCategory` (not locked enum), `businessDescription`, `contactEmail`, `contactPhone`, `address`/`city`/`state`/`country`/`postalCode`, `socialLinks`, `businessLogo`.
5. **`/dashboard` Dashboard (Step 13.5):** Reproduces `/__dashboard-preview` layout:
   - Row 1: 3 tinted KPI cards with bottom wave (`Sales Value`, `Payments Received`, `Estimated Profit`) backed by `GET /api/dashboard` financial totals in INR. *Do not fabricate growth percentages if previous-period data is unavailable.*
   - Row 2 Left (60%): `Financial Overview` visualization backed by real backend period cash-flow/financial breakdowns (no fabricated time-series points).
   - Row 2 Right (40%): `Order Progress` donut chart backed by `GET /api/dashboard` status counts (`NEW`, `CONFIRMED`, `IN_PROGRESS`, `READY_FOR_DELIVERY`, `DISPATCHED`, `AWAITING_PICKUP`, `COMPLETED` — omitting `CANCELLED` from active progress breakdown or showing accurately).
   - Row 3 Left: `Upcoming Deadlines` (`GET /api/dashboard/deadlines`) with `View Calendar ->`.
   - Row 3 Right: `Quick Actions` 4-tile grid (`Create Order`, `Add Customer`, `New Template`, `Open Calendar`).
   - *Strictly excluded:* frequent customers, recent customers, template popularity analytics.
6. **`/orders` Orders List (Step 13.8):** Header + `+ New Order`, search bar + status/method/deadline filters + sorting, clean white card table (`Order ID`, `Customer`, `Items`, `Total (INR)`, `Status` dot-pill badge, `Due Date`, `Actions` eye/edit), numbered pagination footer.
7. **`/orders/new` Create Order (Step 13.8):** Multi-step stepper extending the design system: (1) Select/create customer, (2) Select single active template, (3) Configure multiple customized items from that template, (4) Pricing & fulfilment (saved/new address or `CUSTOMER_PICKUP`), (5) Review & create.
8. **`/orders/:id` Order Details (Step 13.8–13.12):** Breadcrumb + status badge + `Edit Order`, 2-column header cards (`Customer Details` + `Order Summary`), `Order Items` table, horizontal `Production Progress` step timeline (`Confirmed -> In Progress -> Ready -> Dispatched/Pickup -> Completed`), and organized tabs (`Overview`, `Customizations`, `Modifications & Approval`, `Production`, `Delivery`, `Payments & Expenses`, `History`). Manual artisan approval only (`customerRevisionNumber`); no public customer links.
9. **`/customers` Customers (Step 13.6):** Searchable customer list + `+ Add Customer`, clean table (`Name`, `Phone`, contact/addresses summary, order count/view/edit actions without popularity/top-spender ranking analytics), detail drawer/view showing saved addresses and customer's order list.
10. **`/templates` Product Templates (Step 13.7):** `+ New Template`, search & dynamic category filter pills + active filter, grid of craft-themed template cards showing template name, category, description, customization fields count, active/inactive badge, edit/delete actions, plus full 6-type dynamic field builder (`text`, `textarea`, `number`, `select`, `checkbox`, `date`, options, unit, required, order).
11. **`/production` Production Tracking (Step 13.10):** Header + filters, active production cards/table with item-level ordered/completed/remaining quantities, horizontal progress bars, production status badges, deadlines, and permitted progress updates respecting approval gates.
12. **`/deliveries` Deliveries (Step 13.11):** Overview tabs (`Ready for Delivery`, `Dispatched`, `Awaiting Pickup`, `Delivered / Picked Up`), courier tracking / local delivery / pickup details, status transitions respecting backend rules.
13. **`/finances` Finances (Step 13.12):** 4 KPI cards (`Sales Value`, `Payments Received`, `Expenses`, `Estimated Profit` + `Pending Payments`), real backend INR breakdown charts, payment & expense records + record/void flows (`reason` required, excluding voided from active sums, no fabricated charts).
14. **`/calendar` Calendar & Scheduling (Step 13.13):** Month/Week (Monday-start per backend `GET /api/calendar/events`)/Day controls, color-coded event indicators (`ORDER_DEADLINE`, `PRODUCTION_START`, `PRODUCTION_END`, `CUSTOMER_PICKUP`, `PAYMENT_DUE`), right-side selected-date panel + workload/conflict summary (`GET /api/calendar/workload`, `/unscheduled`), `GET/PATCH /api/orders/:id/schedule`.
15. **`/notifications` Notifications (Step 13.14):** Unread summary badge, category/priority/status filters (`GET /api/notifications`), list cards with `Mark as read`, `Mark all as read`, and direct link to `/orders/:id`. No external WhatsApp/SMS/email integrations.
16. **`/settings` Settings (Step 13.14):** Left sub-tabs (`Artisan Account`, `Business Profile`), editable `ArtisanProfile` fields (`businessName`, `craftCategory`, `businessDescription`, `contactEmail`, `contactPhone`, address, `socialLinks`, `businessLogo`), `Save Changes`, and `Logout`.

---

## 5. Phased Implementation Roadmap
- **Step 13.1** — Foundation & Visual Design Refinement *(Current Phase)*
- **Step 13.2** — Welcome, Sign In & Sign Up
- **Step 13.3** — Business Profile Onboarding
- **Step 13.4** — Sidebar & Application Layout
- **Step 13.5** — Dashboard
- **Step 13.6** — Customer Management
- **Step 13.7** — Dynamic Product Templates
- **Step 13.8** — Order Creation & Management
- **Step 13.9** — Modification & Approval
- **Step 13.10** — Production Tracking
- **Step 13.11** — Delivery & Fulfilment
- **Step 13.12** — Payments & Finances
- **Step 13.13** — Calendar & Scheduling
- **Step 13.14** — Notifications & Settings
- **Step 13.15** — Final Integration & UI Polishing
