# GoldenHour AI

**Every Second Matters. Every Decision Counts.**

GoldenHour AI is a full-stack emergency response and trauma care optimisation platform built around a single operational objective:

> **Minimise Time to Definitive Care (TTDC), not straight-line distance.**
>
> `TTDC = Tdispatch + Tscene + Ttransport + Treadiness`

## Core Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide React, Recharts, Leaflet + OpenStreetMap
- **Backend**: Express REST API (`server.ts`) with Zod input validation, transactional database updates, and server-side role enforcement
- **Authentication**: Direct PostgreSQL-backed Email/Password authentication (`scrypt` salted password hashing + HMAC-SHA256 stateless Bearer tokens held in memory), plus optional Firebase Google Sign-In (`firebase-admin` verification)
- **Database**: PostgreSQL via Drizzle ORM (`src/db/schema.ts`), connected with structured `SQL_*` environment parameters

## Database Tables

All 10 relational tables live in PostgreSQL (`public` schema):

1. `users` — Authenticated accounts, active role (`control_room`, `ambulance`, `hospital`), assignments
2. `hospitals` — Coordinates, trauma/ICU capacity, ED load, blood bank, imaging, team readiness, prep delay (`Treadiness`)
3. `hospital_resources` — Granular bed/blood/imaging resource rows per hospital
4. `ambulances` — Unit code, BLS/ALS class, availability status, GPS coordinates, mobilisation time (`Tdispatch`), equipment
5. `accidents` — Multi-source incidents, duplicate suppression key, severity classification, 9-stage lifecycle timestamps, estimated & actual TTDC
6. `patients` — Triage tag, injury summary, preliminary vitals, critical resource flags
7. `ambulance_assignments` — Optimal TTDC breakdown, selection explanation, alternatives, rejected combinations, re-optimisation lineage
8. `hospital_prealerts` — Automated hospital pre-alert queue linked to confirmed assignments
9. `emergency_events` — Timestamped audit trail across every lifecycle stage
10. `incident_analytics` — Computed zone density, coverage gap scores, and station placement recommendations

## Modules

- **Command Centre Dashboard**: 8 database-calculated KPIs, severity distribution, ambulance availability, hospital readiness matrix, live activity feed, and dynamic re-optimisation banners.
- **01. Detect**: Manual reporting, browser GPS capture, click-to-pin Leaflet map coordinates, optional image upload preview, and clearly labelled **simulated** CCTV / IoT vehicle impact triggers with duplicate suppression.
- **02. Assess**: Transparent rule-based trauma scoring engine behind an ML-ready interface (`src/engine/severity.ts`). Marked strictly as decision support.
- **03. Decide (TTDC Engine)**: Evaluates every feasible ambulance × hospital combination (`src/engine/ttdc.ts`), rejects clinically infeasible pairs with explicit reasons, compares against naive nearest-facility routing, and commits assignment + hospital pre-alert atomically inside a PostgreSQL transaction.
- **04. Prepare**: Hospital pre-alert queue and live readiness controls (beds, prep delay, blood bank, imaging, trauma team) that immediately trigger dynamic re-optimisation alerts when better feasible pairs emerge.
- **City GIS Map**: Interactive Chennai OpenStreetMap layer showing accidents, ambulances, hospitals, selected routes, and accident-prone density zones.
- **Ambulance Fleet**: Unit inventory, live dispatch milestone updates, and status management.
- **City-Level Predictive Analytics**: TTDC trend vs. 60-minute Golden Hour benchmark, zone coverage gap scores, and recommended station/trauma actions.
- **Demo Mode**: Guided 8-step live hackathon walkthrough using the pre-loaded Chennai demonstration dataset (6 hospitals, 9 ambulances, 12 simulated incidents) plus one-click reset.

## Simulated vs. Live Data

No physical CCTV cameras, IoT vehicle impact sensors, or live hospital EHR feeds are attached. Simulated detection events and pre-loaded Chennai records are explicitly labelled as simulated (`is_simulated = true`) throughout the database and UI.

## Environment Variables

Copy `.env.example` and configure:

- **AI Studio Cloud SQL (injected automatically):** `SQL_HOST` (Unix socket), `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`
- **External PostgreSQL (Supabase / Neon on Vercel):** `SQL_HOST`, `SQL_PORT` (`5432` or `6543`), `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_SSL=true`
- **Schema push CLI only:** `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`
- **Recommended on Vercel (auth sessions):** `SESSION_SECRET` (random 32+ character string so Email/Password session tokens persist across serverless cold starts)
- **Optional:** `APP_URL`, `GEMINI_API_KEY`

## Deploying to Vercel with Supabase or Neon

1. **Create a PostgreSQL database** on [Supabase](https://supabase.com) or [Neon](https://neon.tech).
2. **Create all 10 tables:** Open the provider's SQL Editor and run the contents of `drizzle/supabase_neon_schema.sql` once. (Data seeds automatically on your first sign-in.)
3. **Email/Password Sign-In works immediately** via PostgreSQL — no Firebase Email/Password toggle is needed.
   - *(Optional)* Only if you also want **Google Sign-In** on your Vercel domain, add your Vercel domain under **Authentication → Settings → Authorized domains** in Firebase Console for project `athletic-veld-gdckx` (or replace `firebase-applet-config.json`).
4. **Deploy to Vercel:** Push to GitHub and import into Vercel. `vercel.json` routes `/api/*` to the serverless function at `api/index.ts` and serves the built React app from `dist/`.
5. **Add Environment Variables in Vercel Project Settings:**
   - `SQL_HOST` (pooler host, e.g. `aws-0-...pooler.supabase.com` or `ep-...neon.tech`)
   - `SQL_PORT` (`6543` for Supabase pooler or `5432` for direct/Neon)
   - `SQL_DB_NAME` (e.g. `postgres` or `neondb`)
   - `SQL_USER` (e.g. `postgres.<project-ref>` or Neon role)
   - `SQL_PASSWORD`
   - `SQL_SSL` = `true`
   - `SESSION_SECRET` (long random secret for signing Email/Password session tokens)

## Scripts

- `npm run dev` — Start full-stack Express + Vite server on port 3000
- `npm run build` — Build production client bundle into `dist/`
- `npm start` — Run server (`tsx server.ts`)
- `npm run lint` — Run TypeScript type check (`tsc --noEmit`)
