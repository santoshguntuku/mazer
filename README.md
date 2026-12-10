# PulseOps Console — Customized Mazer Admin Dashboard

A customized, data-driven SaaS Operations & Analytics dashboard built by adapting [**Mazer**](https://github.com/zuramai/mazer) (Bootstrap 5 + Vite + Nunjucks + SCSS + ES6).

This project implements a cohesive SaaS operations console (**PulseOps**) with custom UI/UX theming, responsive Bootstrap 5 layouts, interactive ApexCharts visualizations, and an asynchronous ES6 REST-style API layer backed by `public/data.json`.

---

## Key Customizations & Features

### 1. UI/UX & Theme Customization
- **Modern SaaS Palette (Light & Dark Modes)**:
  - Updated primary, semantic, surface, and sidebar tokens in `src/assets/scss/_variables.scss` and `src/assets/scss/themes/dark/_variables-dark.scss` (`#4f46e5` Indigo primary, `#0ea5e9` Sky, `#10b981` Emerald, `#f59e0b` Amber, `#ef4444` Rose, slate dark-mode surfaces).
  - Added custom component styles in `src/assets/scss/components/_pulseops.scss` and dark-mode refinements in `src/assets/scss/themes/dark/_mazer-dark.scss` (KPI cards, animated status dots, translucent semantic pills, API telemetry bar, skeleton loading shimmers, and JSON inspector viewer).
- **Custom Brand Identity & Unified App Shell**:
  - Replaced logo & favicon SVGs (`src/assets/static/images/logo/logo.svg`, `favicon.svg`) and updated `src/layouts/sidebar.html` with an adaptive brand lockup.
  - Upgraded `src/layouts/master.html` into a sticky top operations navbar (`layout-navbar navbar-fixed`) shared across all pages, featuring:
    - Responsive sidebar drawer toggle
    - Global quick search bar (debounced live filtering + cross-page redirect)
    - Persistent cluster scope switcher (`All Clusters`, `US-East Prod`, `EU-West Prod`, `Staging EU-1`)
    - Live Alerts dropdown hydrated from `data.json` with unread count & **Mark read** action
    - Operator profile menu with **Reset Demo Data** action
- **Customized Navigation & Pages**:
  - Reorganized `src/sidebar-items.json` to spotlight **Operations Overview** (`src/index.html`) and a dedicated **Audit & Event Ledger** (`src/operations-audit.html`) while preserving Mazer's UI Reference pages.
  - Updated `src/account-profile.html` to hydrate operator profile metadata from the shared API layer.

### 2. Data-Driven Architecture (`data.json` & ES6 API Service)
- **External Dataset (`public/data.json`)**:
  - Served at `./data.json` in both dev (`npm run dev`) and production (`dist/data.json` via `vite.config.js` `publicDir` configuration).
  - Contains operator metadata, unread alerts, multi-region cluster health metrics, cluster-specific KPI cards, 6M/12M revenue & API throughput time series, regional traffic sparklines, plan distribution ratios, team engineering activity, and 12 detailed operational/billing ledger records with nested JSON payloads.
- **ES6 Mock REST API (`src/assets/static/js/services/dashboardApi.js`)**:
  - Fetches `./data.json` asynchronously via `fetch()` with loading states and error banner fallback.
  - Simulates REST endpoints (`GET /api/v1/overview`, `GET /api/v1/events`, `POST /api/v1/events`, `PATCH /api/v1/events/:id`, `PATCH /api/v1/notifications/read-all`) with live latency tracking broadcast via `CustomEvent` to the UI telemetry bar.
  - Persists interactive user mutations (logging new events, updating incident status, marking alerts read, switching clusters) in `localStorage`, with one-click reset back to clean `data.json`.
  - Includes RFC-4180 CSV export (`exportEventsCsv`) and HTML escaping (`escapeHtml`) to prevent XSS on user-submitted event fields.

### 3. Interactive Components
- **Operations Overview (`src/index.html` + `src/assets/static/js/pages/dashboard.js`)**:
  - 4 cluster-reactive KPI cards with skeleton shimmers
  - Combo Bar + Area ApexChart (**Revenue & API Throughput**) with `6M` / `12M` switcher and automatic Light/Dark theme re-theming
  - 4 **Regional Traffic** sparkline charts & **Revenue by Tier** donut chart
  - Live **Cluster Health** progress monitors (CPU, memory, uptime, P95 latency)
  - Interactive **Recent Operations & Billing** table with row-click **Event Detail Inspector Modal** (`Mark Resolved` / `Flag Investigating`)
  - **Log Event Modal** (Bootstrap 5 validated form creating live events) & **Inspect JSON Modal** (live JSON snapshot + copy to clipboard)
- **Audit & Event Ledger (`src/operations-audit.html` + `src/assets/static/js/pages/operations-audit.js`)**:
  - Multi-facet filtering (search query, cluster, event type, status), multi-column sorting, client-side pagination, summary counters, CSV export, and modal creation/inspection.

---

## Project Structure (Key Modified & Added Files)

```text
mazer/
├── .github/workflows/deploy-pages.yml      # GitHub Pages CI/CD build & deploy workflow
├── .npmrc                                  # Enables legacy-peer-deps for Vite 5 + static-copy
├── package.json                            # Cross-platform prettify script fix
├── vite.config.js                          # Configured publicDir -> ./public & app title
├── public/
│   └── data.json                           # External JSON dataset for all dashboard modules
└── src/
    ├── index.html                          # Customized Operations Overview page
    ├── operations-audit.html               # New Audit & Event Ledger page
    ├── account-profile.html                # Operator profile bound to data.json
    ├── sidebar-items.json                  # Updated navigation structure
    ├── layouts/
    │   ├── master.html                     # Sticky top operations navbar, search, cluster switcher, toast
    │   └── sidebar.html                    # Custom PulseOps brand lockup
    ├── partials/
    │   └── footer.html                     # Updated footer attribution
    └── assets/
        ├── scss/
        │   ├── _variables.scss             # Custom SaaS light-mode color tokens
        │   ├── _mazer.scss                 # Imports _pulseops.scss
        │   ├── components/_pulseops.scss   # Custom PulseOps styles & components
        │   └── themes/dark/
        │       ├── _variables-dark.scss    # Slate dark-mode palette overrides
        │       └── _mazer-dark.scss        # Dark-mode component & chart tooltip overrides
        └── static/
            ├── images/logo/                # Custom SVG logo & favicon
            └── js/
                ├── services/dashboardApi.js # ES6 mock REST API + localStorage persistence + CSV
                ├── components/topbar.js    # Shared topbar alerts, search, cluster & operator state
                └── pages/
                    ├── dashboard.js        # Operations Overview charts, KPIs, and modals
                    └── operations-audit.js # Audit ledger filtering, sorting, and pagination
```

---

## Local Setup & Build

### Prerequisites
- **Node.js** 18+ or 22 LTS (recommended)
- **npm** 9+ (or Yarn)

### Installation
Mazer's upstream `summernote@0.8.20` dependency contains a `prepare` script invoking `husky install`, which fails when installing via `npm` without dev Husky binaries. Run:

```sh
npm install --legacy-peer-deps --ignore-scripts
npm rebuild esbuild
```

*(Alternatively, `yarn install` resolves from the upstream `yarn.lock`.)*

### Development Server
```sh
npm run dev
```
Open `http://localhost:5173`.

### Production Build & Preview
```sh
npm run build
npm run preview
```
Outputs the static production site into `./dist` (including `dist/data.json` and relative `./assets/...` paths for subpath hosting).

---

## Fork & GitHub Pages Deployment

1. Fork [`zuramai/mazer`](https://github.com/zuramai/mazer) on GitHub.
2. Point your local repository to your fork and push `main`:
   ```sh
   git remote rename origin upstream
   git remote add origin https://github.com/<your-username>/mazer.git
   git push -u origin main
   ```
3. In your GitHub fork, open **Settings → Pages**, set **Source** to **GitHub Actions**, and re-run/trigger the **Deploy PulseOps (Mazer) to GitHub Pages** workflow if needed.
4. Your live site will be published at `https://<your-username>.github.io/mazer/`.
