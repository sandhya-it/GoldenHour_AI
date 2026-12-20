# GoldenHour AI

**Every Second Matters. Every Decision Counts.**

GoldenHour AI is an emergency response and trauma care optimisation platform built around a single operational objective:

> **Minimise Time to Definitive Care (TTDC), not straight-line distance.**
>
> `TTDC = Tdispatch + Tscene + Ttransport + Treadiness`

## Zero-Setup Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide React, Recharts, Leaflet + Esri / OpenStreetMap (no API keys required)
- **Authentication & Data**: Self-contained browser storage (`localStorage`) with salted `PBKDF2` password hashing via Web Crypto — zero external database, Firebase, or environment variables required. *(Accounts and incident records are stored per browser/device.)*
- **Decision Engines**: Pure TypeScript trauma severity scorer (`src/engine/severity.ts`) and TTDC optimisation solver (`src/engine/ttdc.ts`) running live on every interaction.

## Modules

- **Command Centre Dashboard**: Live calculated KPIs, severity distribution, ambulance availability, hospital readiness matrix, activity feed, and dynamic re-optimisation alerts.
- **01. Detect**: Manual reporting, browser GPS capture, click-to-pin Leaflet map coordinates, optional image upload preview, and clearly labelled **simulated** CCTV / IoT vehicle impact triggers with duplicate suppression.
- **02. Assess**: Transparent rule-based trauma scoring engine behind an ML-ready interface (`src/engine/severity.ts`).
- **03. Decide (TTDC Engine)**: Evaluates every feasible ambulance × hospital combination (`src/engine/ttdc.ts`), rejects clinically infeasible pairs with explicit reasons, and compares against naive nearest-facility routing.
- **04. Prepare**: Hospital pre-alert queue and live readiness controls that automatically trigger dynamic re-optimisation alerts when better feasible pairs emerge.
- **City GIS Map**: Interactive Chennai map (Street / Dark / Satellite toggle, zero API keys) showing accidents, ambulances, hospitals, selected routes, and zones.
- **Ambulance Fleet**: Unit inventory, live dispatch milestone updates, and status management.
- **City-Level Predictive Analytics**: TTDC trend vs. 60-minute Golden Hour benchmark, zone coverage gap scores, and recommended station/trauma actions.
- **Demo Mode**: Guided 8-step live walkthrough using the pre-loaded Chennai demonstration dataset (6 hospitals, 9 ambulances, 12 simulated incidents) plus one-click reset.

## Deploying to Vercel

Push to GitHub and import into Vercel. No environment variables, database setup, or authentication configuration are required — `vercel.json` builds and serves the app directly from `dist/`.

## Scripts

- `npm run dev` — Start local dev server on port 3000
- `npm run build` — Build production bundle into `dist/`
- `npm start` — Serve built app via `server.ts`
- `npm run lint` — Run TypeScript type check (`tsc --noEmit`)
