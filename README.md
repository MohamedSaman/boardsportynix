# Sportynix — Vavuniya District Cricket Management System

An interactive, animated full-stack cricket board management web application for Vavuniya District, built with **React + TypeScript + Vite + Tailwind CSS + Framer Motion** on the frontend and **Node.js + Express + TypeScript + SQLite (`node:sqlite`)** on the backend.

## Architecture & Tech Stack
- **Frontend (`frontend/`)**: React 18, TypeScript, Tailwind CSS, Framer Motion, Lucide React
- **Backend (`backend/`)**: Node.js, Express, TypeScript, Zod validation, built-in `node:sqlite` (`backend/data/sportynix.db`)
- **Mobile App Sync Connector**: Configurable REST pull sync + incoming webhook endpoint (`POST /api/mobile-sync/webhook`) to integrate directly with your Sportynix Main Mobile App backend.

## Key Features
1. **Interactive Vavuniya District Map & Bento Dashboard** — Zoom/pan dark vector map with glowing cricket grounds, club pins, animated sparkline, KPI counters, Top Teams carousel, and Season Performance chart.
2. **Timed Registration Links with Expiry Dates** — Create shareable URLs for:
   - **Team Registration Form** (`/register/team/:token`)
   - **Team Member / Squad Player Registration** (`/register/member/:token`)
   - **User / Official Account Registration** (`/register/user/:token`)
   - Shows exact expiry date & time during creation, live countdown timers, max submission limits, extend/pause/revoke controls, and backend expiry enforcement.
3. **Teams, Squads, Tournaments & Player Verification** — Full CRUD, player status verification drawer, club transfers, tournament stage/progress tracking, and club registration approvals.
4. **Sportynix Mobile App API Connector** — Configure your mobile app Base URL, Bearer Token, endpoints, and webhook secret, or run a test sync.

## Running Locally
Start the backend API (port `4000`) and Vite frontend dev server (port `5173`):
```bash
# Terminal 1 — Backend API
npm run dev:backend

# Terminal 2 — Frontend UI
npm run dev:frontend
```

Or run the production build served directly from Express on `http://localhost:4000`:
```bash
npm run build
npm start
```
