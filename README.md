# FlowPilot – WebIntentOS

**Express Your Goal. Generate a Workflow. Execute It Securely.**

Built for **SpectoVX Assistive Technology Pvt. Ltd. – SNH'26 National Hackathon**  
Track 03: Web Development · Problem Statement ID: `SNH-WD-05` (`WebIntentOS – Intent-Based Web Navigation`)

---

## Overview

FlowPilot is an intent-native transaction management and workflow automation platform. Instead of manually navigating menus, setting filters, grouping records, and calculating statistics, users express operational goals in natural language.

Every request passes through a deterministic **nine-stage execution pipeline**:

```
USER REQUEST
  ↓
INTENT UNDERSTANDING (Local Ollama qwen2.5:3b + Zod Schema Validation)
  ↓
WORKFLOW GENERATION (Minimal dependency-resolved action sequence)
  ↓
ACTION VALIDATION (Strict allowlist enforcement — zero arbitrary code execution)
  ↓
PERMISSION CHECK (Server-side JWT + DB Role-Based Access Control)
  ↓
EXECUTION (Live queries against MongoDB / persistent transaction store)
  ↓
STATE VERIFICATION (Independent post-execution DB parity & aggregate checks)
  ↓
RESULT DISPLAY (Matched records, failure reason frequencies, CSV export)
  ↓
AUDIT RECORD (Immutable, append-only audit trail persisted to DB)
```

---

## Technology Stack (100% Free & Local)

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Lucide React, Recharts, React Router
- **Backend:** Node.js, Express.js, Mongoose, Zod, JWT (`jsonwebtoken`), `bcryptjs`, Helmet, CORS, Morgan
- **Database:** MongoDB Community Edition (`mongodb://127.0.0.1:27017/flowpilot`) with automatic file-backed local JSON persistence fallback (`.data/flowpilot-db.json`) if MongoDB is offline
- **Local AI Engine:** Ollama (`http://127.0.0.1:11434/api/chat`) running `qwen2.5:3b` (plus an explicit user-selectable Deterministic Local Parser for offline testing without faking Ollama)

---

## Project Architecture

```text
flowpilot-webintentos/
├── server.ts                          # Express + Vite full-stack entry point
├── server/
│   ├── config/
│   │   ├── env.ts                     # Environment variables & safe JWT fallback
│   │   └── db.ts                      # MongoDB Mongoose adapter + persistent JSON fallback
│   ├── data/
│   │   └── seedData.ts                # 64 realistic seeded transactions + 3 demo role users
│   ├── middleware/
│   │   ├── auth.ts                    # JWT verification + fresh DB role lookup
│   │   └── errorHandler.ts            # Centralized Zod & Express error middleware
│   ├── models/
│   │   └── schemas.ts                 # Mongoose schemas & TypeScript domain models
│   ├── routes/
│   │   ├── authRoutes.ts              # /api/auth/*
│   │   ├── workflowRoutes.ts          # /api/intent/* & /api/workflows/*
│   │   ├── transactionRoutes.ts       # /api/transactions/*
│   │   └── adminRoutes.ts             # /api/health, /api/audit, /api/users, /api/permissions, /api/reports
│   ├── scripts/
│   │   └── seed.ts                    # CLI database seeder (npm run seed)
│   ├── services/
│   │   ├── intentEngine.ts            # Local Ollama qwen2.5:3b + Zod + allowlist validator
│   │   ├── workflowBuilder.ts         # Dependency-resolved minimal workflow builder
│   │   ├── permissionEngine.ts        # Server-side RBAC policy engine (Admin, Manager, Analyst)
│   │   ├── executionEngine.ts         # Real transaction filtering, grouping, summary & CSV export
│   │   ├── verificationEngine.ts      # Post-execution DB parity verification engine
│   │   ├── auditEngine.ts             # Immutable append-only audit logger
│   │   └── workflowOrchestrator.ts    # 9-stage pipeline orchestrator
│   └── tests/
│       └── functional.test.ts         # 12-part automated functional test suite
├── src/
│   ├── context/AuthContext.tsx        # In-memory JWT Bearer session context
│   ├── layouts/AppLayout.tsx          # Responsive SaaS sidebar & contextual top bar
│   ├── pages/
│   │   ├── LandingAuthPage.tsx        # Page 1: Landing, Login, Register, Demo Login
│   │   ├── DashboardPage.tsx          # Page 2: Main Dashboard & Command Centre
│   │   ├── WorkflowCentrePage.tsx     # Page 3: 9-Stage Visual Workflow Execution Centre
│   │   ├── TransactionsPage.tsx       # Page 4: Transaction Management Table
│   │   ├── AnalyticsPage.tsx          # Page 5: Live Transaction Analytics (Recharts)
│   │   ├── AuditTrailPage.tsx         # Page 6: Immutable Workflow History & Audit Trail
│   │   └── SecurityPermissionsPage.tsx# Page 7: RBAC Matrix & Admin User Governance
│   ├── services/api.ts                # Typed Fetch API client
│   └── types/index.ts                 # Shared frontend TypeScript definitions
├── .env.example
├── package.json
└── README.md
```

---

## Local Development Setup on Windows 11

### 1. Prerequisites

Ensure the following free local services are installed on Windows 11:

1. **Node.js LTS (v20 or v22):** https://nodejs.org/
2. **MongoDB Community Server:** https://www.mongodb.com/try/download/community  
   Verify the MongoDB Windows Service is running:
   ```powershell
   net start MongoDB
   ```
3. **Ollama (Local AI Runtime):** https://ollama.com/download/windows  
   Pull the `qwen2.5:3b` model and start the local server:
   ```powershell
   ollama pull qwen2.5:3b
   ollama serve
   ```

### 2. Extract, Install, and Configure Environment

```powershell
# Extract downloaded ZIP in PowerShell
Expand-Archive -Path .\flowpilot-webintentos.zip -DestinationPath .\flowpilot-webintentos
cd .\flowpilot-webintentos

# Install dependencies
npm install

# Create local environment file
Copy-Item .env.example .env
```

Edit `.env` if you want to customize ports or set a persistent `JWT_SECRET` (32+ characters):

```env
PORT=3000
MONGODB_URI=mongodb://127.0.0.1:27017/flowpilot
OLLAMA_URL=http://127.0.0.1:11434/api/chat
OLLAMA_MODEL=qwen2.5:3b
JWT_SECRET=replace-with-a-strong-32-character-random-secret
```

### 3. Seed Sample Database Records

```powershell
npm run seed
```

This populates MongoDB with **64 realistic transactions** spanning the last 13 days (including today's successful, failed, and pending payments) plus **3 local development demo accounts**:

| Role | Email | Local Dev Password |
| :--- | :--- | :--- |
| **Analyst** | `analyst@flowpilot.local` | `Analyst@FlowPilot26` |
| **Manager** | `manager@flowpilot.local` | `Manager@FlowPilot26` |
| **Admin** | `admin@flowpilot.local` | `Admin@FlowPilot26` |

*(For local development and hackathon evaluation only. You can override demo passwords via `DEMO_ADMIN_PASSWORD`, `DEMO_MANAGER_PASSWORD`, and `DEMO_ANALYST_PASSWORD` in `.env`, or use the one-click Demo Role Login buttons on the login screen.)*

### 4. Start the Full-Stack Application

```powershell
npm run dev
```

Open **http://localhost:3000** in your browser.  
*(Both the Express REST API `/api/*` and the Vite React frontend run together seamlessly on port 3000 with zero CORS friction.)*

### 5. Run Automated Functional Tests & Type Checks

```powershell
npm test
npm run lint
npm run build
```

---

## Hackathon Judge Demonstration Script

1. **Sign in as Analyst** via the Landing Page (`Analyst` demo login).
2. Navigate to **Workflow Execution Centre** and run:
   > *"Find today's failed transactions and identify the most common failure reason."*
3. Observe:
   - Structured JSON intent validated by Zod.
   - Minimal 3-step workflow (`filter_transactions → group_transactions → calculate_summary`).
   - RBAC check passes for Analyst.
   - Live execution queries today's failed transactions, identifies **Insufficient Funds** as the dominant cause, passes all post-execution DB verification checks, and logs an immutable `AUD-...` audit entry.
4. **Test Ambiguous Request & Clarification:**
   > *"Show me the transactions."*  
   FlowPilot pauses at Intent Understanding and asks a clarifying question with clickable refinement options.
5. **Test Unauthorized Operation (RBAC Enforcement):**
   While signed in as **Analyst**, run:
   > *"Generate a report of today's failed transactions."*  
   The backend Permission Engine blocks `generate_report` and `export_report` and records the denied attempt in the Audit Trail.
6. **Switch to Manager** in the sidebar and re-run the report prompt:
   - Confirm the explicit sensitive-action checkbox.
   - Execute to generate, verify, and download a real CSV report artifact.
7. **Test Unsupported / Destructive Guard:**
   > *"Delete all failed transactions from the database."*  
   Immediately blocked by the action allowlist and logged to the Audit Trail.

---

## Sample REST API Requests & Responses

### `POST /api/intent/understand`
```json
// Request
{
  "prompt": "Find today's failed transactions and identify the most common failure reason.",
  "engineMode": "ollama"
}

// Response (200 OK)
{
  "ok": true,
  "status": "ready",
  "engineUsed": "ollama",
  "modelName": "qwen2.5:3b",
  "structuredIntent": {
    "intent": "view_failed_transactions",
    "actions": ["filter_transactions", "group_transactions", "calculate_summary"],
    "filters": { "status": "failed", "date": "today" },
    "requiresClarification": false,
    "clarificationQuestion": null,
    "expectedResult": "Display failed transactions and identify the most common failure reason"
  }
}
```

### `POST /api/workflows/execute`
```json
// Request
{
  "prompt": "Find today's failed transactions and identify the most common failure reason.",
  "engineMode": "ollama"
}
```

---

## Uploading to GitHub (Windows 11 PowerShell)

```powershell
git init
git add .
git commit -m "Initial commit: FlowPilot WebIntentOS full-stack platform"
git branch -M main
git remote add origin https://github.com/<your-username>/flowpilot-webintentos.git
git push -u origin main
```

---

## Troubleshooting

- **Ollama Unreachable:** Confirm Ollama is running (`ollama serve`) and `qwen2.5:3b` is downloaded (`ollama list`). You can also switch to **Deterministic Local Parser** in the Workflow Execution Centre to test the pipeline without Ollama running.
- **MongoDB Connection Refused:** Run `net start MongoDB` in an elevated PowerShell window. If MongoDB is stopped, FlowPilot automatically falls back to `.data/flowpilot-db.json` and displays the exact active storage mode on the Dashboard.
- **Port Already in Use:** Set `PORT=5000` in `.env` and restart `npm run dev`.
