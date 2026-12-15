# Sportynix Vavuniya District Softball & Cricket Board — Verification & KPI Sync Architecture Plan (v2.0)

> **Purpose & Scope:** Provide the **Vavuniya District Softball & Cricket Board** (and local softball/cricket organizers) with a dedicated Web Dashboard (`React + Python FastAPI + MongoDB`) to create, manage, and measure district clubs, players, and tournaments. Newly created players and teams start as **`Unverified`** until each player signs in to the **Sportynix Mobile App** (`Gmail` or `Apple ID`) and completes **Phone OTP verification** via the **Sportynix Django Mobile Backend**. Once verified, the mobile backend continuously feeds live **Sport Rate**, **Player Stats**, **Team Ratings**, and **Tournament KPIs** into the Board Dashboard.

---

## 1. Core Business Logic & Scope

### 1.1 Bidirectional Onboarding (`Board-First` & `App-First`)
1. **Board-First Onboarding (`Unverified` by default):**
   - A Board Admin (or a player/captain via a public invite link like `/register/team/:token` or `/register/member/:token`) creates a club or player in the Vavuniya Board Dashboard.
   - The record is stored in MongoDB (`sportynix_board`) with `appVerified: false` and `verificationStatus: "Unverified"`.
   - The Board API immediately calls Django's `POST /api/board-sync/pending-users/` endpoint in the background to check if the player already has a verified Sportynix Mobile App account.
   - If not yet registered on mobile, the confirmation screen prompts the player:
     > *"Your profile is saved on the Vavuniya Board as **Unverified**. Download the **Sportynix Mobile App**, sign in with the **same Gmail/Apple ID**, and complete **Phone OTP verification** to activate your profile and sync your Sport Rate."*

2. **App-First Onboarding (Already on Sportynix Mobile App):**
   - If the player has already downloaded the Sportynix Mobile App, signed in, and verified their phone via OTP, Django's `pending-users` check immediately returns `alreadyVerified: true` along with `mobileUserId`, `sportRate`, and career stats.
   - The Board flips the player straight to **`App Verified`** on creation without waiting for a new mobile login.

### 1.2 Dual-Channel Verification Rules (`Gmail / Apple ID` + `Phone OTP`)
A player transitions to **`App Verified`** only when their mobile account is authenticated and matched against their Board record:

| `verificationStatus` | Condition | Dashboard Badge |
|---|---|---|
| **`Unverified`** | Not yet found in the Sportynix Mobile App | Amber: `Pending App Login` |
| **`Partial`** | Email matched but Phone OTP is pending, **OR** Phone OTP verified but Email differs (e.g., typo or Apple Private Relay) | Blue: `Pending OTP / Email Check` |
| **`App Verified`** | Both **Email (Gmail/Apple ID)** AND **Phone OTP** are verified in Django and match the Board record | Emerald: `App Verified` + Live `Sport Rate` |

> **Apple ID ("Hide My Email") Fallback:** If a player signs in with Apple ID using `@privaterelay.appleid.com`, their email will not match the Board's Gmail. In this case, **`phoneOtpVerified: true` + `nicNormalized` match** (or a one-click Board Admin approval) serves as the verified fallback path.

### 1.3 Team Verification Rollup
- Every team stores an explicit `captainPlayerId` reference (instead of relying on a captain name string).
- **Idempotent Rollup Rule:** Whenever any player in a team verifies, the backend recomputes `verifiedPlayersCount` using `count_documents({"teamId": team_id, "appVerified": True})` (never `$inc`, preventing duplicate webhook drift).
  - **`Unverified`:** `verifiedPlayersCount == 0`
  - **`Partially Verified`:** `verifiedPlayersCount >= 1` but rollup threshold not yet met
  - **`App Verified`:** Team Captain (`captainPlayerId`) is `App Verified` **AND** `verifiedPlayersCount >= 7` (configurable Board threshold).

### 1.4 Permanent Linking & Live KPI Feeding
- Once a player is `App Verified`, their Django `mobileUserId` (and `mobileTeamId` for clubs) is permanently linked in MongoDB.
- All subsequent **Sport Rate**, **Match Stats**, **Team Ratings**, and **Tournament KPIs** are matched by `mobileUserId` / `mobileTeamId` first—so even if a player later updates their phone number or email in the mobile app, live KPI syncing never breaks.
- Stats are separated into **`careerStats`** (all Sportynix mobile matches) and **`boardStats`** (Vavuniya Board-approved tournaments) so organizers can measure district performance accurately.

---

## 2. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Board["Vavuniya District Board Web System"]
        UI["React + Vite + Tailwind Dashboard\n(District KPIs, Teams, Players, Tournaments)"]
        API["Python FastAPI Backend\n(REST API + Sync Engine + HMAC Guard)"]
        DB[("MongoDB\nDatabase: sportynix_board")]
        UI <-->|"REST JSON (/api/*)"| API
        API <-->|"PyMongo / Motor"| DB
    end

    subgraph Mobile["Sportynix Main Mobile Ecosystem"]
        APP["Sportynix Mobile App\n(Gmail/Apple Login, Phone OTP, Scoring, Teams)"]
        DJ["Sportynix Django Backend\n(Auth, OTP, Match & Sport Rate Engine)"]
        WORKER["Async Task Worker\n(Celery / Django-Q)"]
        MDB[("Mobile App DB\nUsers, Teams, Matches, Tournaments")]
        APP <-->|"Auth + Match APIs"| DJ
        DJ <--> MDB
        DJ --> WORKER
    end

    API -->|"1. Instant Lookup / Pending Push\n(Bearer API Key over HTTPS)"| DJ
    WORKER -->|"2. Webhook: Email + Phone OTP Verified\n(HMAC-SHA256 Signed)"| API
    WORKER -->|"3. Webhook: Match Finished & KPI Feed\n(Sport Rate, Player/Team/Tournament Stats)"| API
    API -->|"4. On-Demand / Scheduled KPI Pull\n(Sync Now / Nightly Reconciliation)"| DJ
```

---

## 3. End-to-End Verification & KPI Sync Flow

```mermaid
sequenceDiagram
    autonumber
    actor P as Player / Club Captain
    participant Web as Board Dashboard (React)
    participant Board as Board API (FastAPI + MongoDB)
    participant Django as Sportynix Backend (Django + Celery)
    participant App as Sportynix Mobile App

    %% Phase A: Board Registration + App-First Check
    P->>Web: Register Club or Player (Name, NIC, Gmail, Phone)
    Web->>Board: POST /api/players (or /api/public/links/:token/submit)
    Board->>Board: Normalize Email, Phone (947...), NIC (12-digit)<br/>Save appVerified=false, status="Unverified"
    Board->>Django: POST /api/board-sync/pending-users/ (Instant Check)

    alt Player Already Verified in Mobile App (App-First)
        Django-->>Board: 200 OK (alreadyVerified=true, mobileUserId, sportRate, stats)
        Board->>Board: Mark App Verified + Save KPIs + Recalc Team Status
        Board-->>Web: Return Player ("App Verified" immediately)
    else Not Yet Verified in App (Board-First)
        Django-->>Board: 200 OK (queued=true)
        Board-->>Web: Return Player ("Pending App Verification")
        Web-->>P: Show "Download Sportynix App & verify same Gmail + Phone OTP"
    end

    %% Phase B: Mobile App Login & Phone OTP
    Note over P,App: Player installs Sportynix Mobile App
    P->>App: Sign in with Gmail / Apple ID + Verify Phone via SMS OTP
    App->>Django: Confirm Email Auth + Phone OTP Verified
    Django->>Django: Normalize Email & Phone<br/>Match Pending Vavuniya Board Player

    Django->>Board: Async Webhook: POST /api/mobile-sync/webhook<br/>(eventType="verify_player", emailVerified, phoneOtpVerified, mobileUserId)
    Board->>Board: Verify HMAC-SHA256 Signature & Timestamp<br/>Update player: appVerified=true, mobileUserId, verifiedAt
    Board->>Board: Recalculate Team verifiedPlayersCount & Team status
    Board-->>Django: 200 OK

    %% Phase C: Ongoing Match & Tournament KPI Sync
    Note over App,Board: Matches & Tournaments Played in Mobile App
    App->>Django: Match Completed -> Compute Sport Rate & Standings
    Django->>Board: Async Webhook: POST /api/mobile-sync/webhook<br/>(eventType="kpi_sync": players, teams, tournaments)
    Board->>Board: Match by mobileUserId / mobileTeamId<br/>Update Sport Rate, Team Ratings & District KPIs
    Web->>Board: GET /api/dashboard/kpis
    Web-->>P: Display Live Vavuniya District Rankings & Ratings
```

---

## 4. Data Model, Normalization & MongoDB Indexes

```mermaid
erDiagram
    TEAMS ||--o{ PLAYERS : "has squad"
    TEAMS ||--o{ TOURNAMENTS : "participates in"
    TEAMS ||--o{ REGISTRATION_LINKS : "targeted invite"
    PLAYERS ||--o{ MOBILE_SYNC_LOGS : "verified & synced by"

    TEAMS {
        string id PK "e.g. VAV-TM-101"
        string name
        string code
        string area "e.g. Vavuniya Town, Cheddikulam"
        string captainPlayerId FK "Deterministic captain check"
        string mobileTeamId "Linked Django Team ID"
        boolean appVerified
        string verificationStatus "Unverified | Partially Verified | App Verified"
        int verifiedPlayersCount
        float teamSportRating
        int matchesPlayed
        int matchesWon
        float winRate
    }

    PLAYERS {
        string id PK "e.g. VAV-PL-1001"
        string teamId FK
        string name
        string nicNormalized "12-digit Sri Lankan NIC"
        string email
        string emailNormalized "lowercase trimmed"
        string phone
        string phoneNormalized "11-digit E.164 e.g. 94774521189"
        boolean emailVerifiedInApp
        boolean phoneVerifiedInApp
        boolean appVerified "false on creation"
        string verificationStatus "Unverified | Partial | App Verified"
        string mobileUserId "Partial Unique Index (string only)"
        datetime verifiedAt
        float sportRate "Synced from Mobile App"
        int matches
        int runs
        int wickets
        float strikeRate
        float economy
    }

    TOURNAMENTS {
        string id PK
        string mobileTournamentId
        string name
        string district "Vavuniya"
        string format "Softball | Leather"
        string status "Upcoming | Ongoing | Completed"
        int totalTeams
        int totalMatches
        string championTeamId
    }

    MOBILE_SYNC_LOGS {
        string id PK
        string direction "webhook | push | pull"
        string eventType "verify_player | kpi_sync"
        int recordsProcessed
        string status "success | failed"
        string errorMessage
        datetime createdAt
    }
```

### Canonical Normalization Rules
Both FastAPI and Django must normalize identifiers identically before matching:
1. **Sri Lankan Phone (`normalize_phone_sl`):** Strip all non-digits, convert leading `0094` or `0` to `94`, prefix `94` to 9-digit inputs, and validate 11 digits (`947XXXXXXXX`).
   - `+94 77 452 1189`, `077-452-1189`, `0774521189`, `774521189` $\rightarrow$ **`94774521189`**
2. **Sri Lankan NIC (`normalize_nic_sl`):** Convert legacy 9-digit NICs (`YY DDD SSS C V/X`, e.g., `961451101V`) to the 12-digit format (`19YY DDD 0SSS C`, e.g., `199614501101`).
3. **Email (`normalize_email`):** `email.strip().lower()`.

### Required MongoDB Indexes (`sportynix_board`)
Use a **Partial Unique Index** on `mobileUserId` so multiple unverified players with `mobileUserId: None` do not trigger duplicate-key errors:

```python
db.players.create_index(
    [("mobileUserId", 1)],
    unique=True,
    partialFilterExpression={"mobileUserId": {"$type": "string"}},
)
db.players.create_index([("emailNormalized", 1), ("phoneNormalized", 1)])
db.players.create_index([("nicNormalized", 1)], unique=True, sparse=True)
db.teams.create_index(
    [("mobileTeamId", 1)],
    unique=True,
    partialFilterExpression={"mobileTeamId": {"$type": "string"}},
)
```

---

## 5. Vavuniya Board Dashboard — KPI Feed Structure

Once players and teams are verified, the Board Dashboard surfaces 4 KPI layers powered by the Django mobile backend:

| KPI Layer | Metrics Fed from Sportynix Mobile Backend | Organizer Value |
|---|---|---|
| **District Overview** | Total Registered vs. App-Verified Players (%), Verified Clubs Count, Active Vavuniya Tournaments | Track district adoption and verification compliance |
| **Player Performance** | Live **Sport Rate**, Matches, Runs, Wickets, Strike Rate, Economy (split by `careerStats` & `boardStats`) | District squad selection & top player leaderboards |
| **Team & Club** | **Team Sport Rating**, Verified Squad Size, Matches Played, Win %, Tournament Titles | Club rankings & tournament eligibility checks |
| **Tournament** | Status (`Upcoming`/`Ongoing`/`Completed`), Participating Verified Teams, Total Matches, Top Scorer/Bowler | Live oversight of Vavuniya softball & cricket events |

---

## 6. Standardized API Contract (`FastAPI` $\leftrightarrow$ `Django`)

All cross-service traffic must run over **HTTPS**.

### A. Django Mobile Backend $\rightarrow$ Board FastAPI (Webhooks)
- **Endpoint:** `POST https://<board-domain>/api/mobile-sync/webhook`
- **Security Headers:**
  - `Content-Type: application/json`
  - `X-Sportynix-Timestamp: <unix_epoch>` (reject requests older than 5 minutes)
  - `X-Sportynix-Signature: <HMAC-SHA256(WEBHOOK_SECRET, f"{timestamp}.{raw_body}")>` (verified via `hmac.compare_digest`)
- **Delivery:** Always dispatched asynchronously via Celery / Django-Q with exponential backoff retries so mobile login/OTP never blocks on Board API latency.

#### 1) Player Verification (`eventType: "verify_player"`)
```json
{
  "eventType": "verify_player",
  "records": [
    {
      "mobileUserId": "mob_usr_90821",
      "email": "rifkhan@gmail.com",
      "phone": "+94 77 452 1189",
      "nic": "199614501101",
      "authProvider": "google",
      "emailVerified": true,
      "phoneOtpVerified": true,
      "sportRate": 88.4,
      "verifiedAt": "2026-12-15T08:30:00Z"
    }
  ]
}
```

#### 2) Live KPI & Match Stats (`eventType: "kpi_sync"`)
```json
{
  "eventType": "kpi_sync",
  "players": [
    {
      "mobileUserId": "mob_usr_90821",
      "sportRate": 91.2,
      "careerStats": { "matches": 52, "runs": 1590, "wickets": 56, "strikeRate": 144.6, "economy": 6.4 },
      "boardStats": { "matches": 14, "runs": 420, "wickets": 18, "strikeRate": 138.2, "economy": 5.9 }
    }
  ],
  "teams": [
    {
      "mobileTeamId": "mob_team_12",
      "teamSportRating": 92.5,
      "matchesPlayed": 34,
      "matchesWon": 29,
      "winRate": 85.3
    }
  ],
  "tournaments": [
    {
      "mobileTournamentId": "mob_trn_05",
      "name": "Vavuniya Premier Softball Cup 2026",
      "status": "Ongoing",
      "totalTeams": 16,
      "totalMatches": 31
    }
  ]
}
```

### B. Board FastAPI $\rightarrow$ Django Mobile Backend (Outbound Sync)
- **Django Base URL:** `https://<django-domain>/api/board-sync`
- **Auth Header:** `Authorization: Bearer <BOARD_API_KEY>`

| Board FastAPI Trigger | Django Target Endpoint | Purpose |
|---|---|---|
| On Player/Team Creation | `POST /pending-users/` | Registers pending Board player on Django; returns `alreadyVerified: true` immediately if the player is already active in the mobile app |
| `POST /api/mobile-sync/verify-player/{playerId}` | `POST /verify-lookup/` | On-demand single-player verification check from the Board Admin UI |
| `POST /api/mobile-sync/pull-kpis` | `POST /kpis-pull/` | Manual **"Sync Now"** or scheduled nightly reconciliation for all unverified players and latest KPIs |

---

## 7. Phased Implementation Plan

```mermaid
flowchart TD
    P1["Phase 1: Schema, Normalizers & Indexes\n(FastAPI + MongoDB)"] --> P2["Phase 2: Secure Webhooks & Sync Engine\n(FastAPI <-> Django)"]
    P2 --> P3["Phase 3: Django Hooks & Async Workers\n(Django + Celery)"]
    P3 --> P4["Phase 4: Board Dashboard UI & E2E Tests\n(React + Tailwind)"]
```

1. **Phase 1 — Backend Schema, Normalizers & Indexes (`backend-python/`):**
   - Implement `normalize_phone_sl`, `normalize_nic_sl`, and `normalize_email` in `app/helpers.py`.
   - Add verification & KPI fields to `PLAYERS`, `TEAMS` (including `captainPlayerId`), and `TOURNAMENTS`.
   - Create MongoDB partial unique indexes in `app/db.py`.
2. **Phase 2 — FastAPI Webhook & Sync Engine (`backend-python/`):**
   - Build HMAC-SHA256 + timestamp verification middleware for `POST /api/mobile-sync/webhook`.
   - Implement `verify_player` (dual-channel + Apple fallback) and `kpi_sync` handlers.
   - Implement idempotent `recalculate_team_verification(db, team_id)` and outbound Django client (`pending-users`, `verify-player/{playerId}`, `pull-kpis`).
3. **Phase 3 — Django Mobile Backend Integration:**
   - Expose `/api/board-sync/pending-users/`, `/verify-lookup/`, and `/kpis-pull/`.
   - Wire Celery/Django-Q tasks to emit HMAC-signed `verify_player` webhooks after Gmail/Apple login + Phone OTP, and `kpi_sync` webhooks after match completion.
4. **Phase 4 — Board Dashboard UI & End-to-End Verification (`frontend/`):**
   - Add `Unverified` / `Partial` / `App Verified` badges, filter pills, and **"Check App Verification"** / **"Sync KPIs"** actions.
   - Add District KPI cards, Top Sport Rate Player leaderboards, and Team/Tournament overview tables.
   - Run E2E tests covering Board-First, App-First, phone format variations (`077...` vs `+94 77...`), legacy 9-digit vs 12-digit NICs, and webhook replay rejection.http://team.webxkey.com/