# FarmGain — AI-Assisted Agricultural Procurement Discovery, Capacity Management & Smart Slot Booking Platform

FarmGain is a full-stack TypeScript agricultural procurement management platform built from scratch with React, Tailwind CSS, Leaflet + OpenStreetMap, Express.js, Prisma ORM, SQLite, and Kisan Mitra AI.

> **Demo Mode Notice:** Sample MSP rates, impact metrics, SMS simulations (`SIMULATED` status), and DBT settlement references (`SETTLED_DEMO`) are demonstration workflows only and do not represent official government data or real banking transfers.

---

## Key Features

- **Three Role-Based Portals**:
  - **Farmer Portal**: Registration without Aadhaar/bank details, unit converter (Kg, Quintal, Tonne, Bag, Maund), sample MSP payout estimator, Leaflet + OpenStreetMap centre discovery, 2-hour smart slot booking, QR Digital Gate Pass (Print / PDF / WhatsApp share), Smart Slot Alerts & Rescheduling (preponement & postponement with opt-in auto-reschedule default OFF), Notification & SMS history.
  - **Depot Operator Portal**: Assigned-centre operational status, Smart Slot & Capacity Management (AVAILABLE / FULL / MAINTENANCE, capacity adjustments, event-driven preponement scan, congestion postponement proposals), QR Token Verification (`/verify`), Five-Stage Auditable Weighbridge Processing (Arrival → Gross → Quality & Moisture → Tare & Net Weight → Receipt & Demo DBT).
  - **District Administrator Portal**: Live database-driven analytics (Recharts bar, pie, and line charts), centre verification approvals & registration, commodity & sample MSP configuration, farmer/operator monitoring, audit logs, and exportable JSON reports.
- **Complete 3-Language Support (`en-IN`, `te-IN`, `hi-IN`)**: Instant switching with persisted preference, localized numbers/dates/currency, localized SMS templates, and **Kisan Mitra AI** with browser speech recognition & speech output.
- **Transactional Safety**: Prisma database transactions protect capacity reservation, booking cancellation, temporary proposal holds, expiry cleanup, and rescheduling acceptance against overbooking or double-acceptance.

---

## Architecture

- `client/` — React + TypeScript + Vite + Tailwind CSS + Recharts + Leaflet + QRCode + jsPDF
- `server/` — Express.js + TypeScript + Zod + JWT HTTP-only cookie auth + centralized services (`bookingService`, `slotService`, `weighbridgeService`, `notificationService`, `aiService`, `smsProvider`)
- `prisma/` — SQLite schema (`schema.prisma`, designed for PostgreSQL compatibility) and idempotent `seed.ts`
- `scripts/` — End-to-end automated workflow verification suite

---

## Installation & Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   Copy `.env.example` to `.env` (already pre-configured for local Demo Mode):
   ```bash
   cp .env.example .env
   ```

3. **Run Prisma migration & seed database**
   ```bash
   npm run db:setup
   ```
   Or individually:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```

---

## Demo Accounts

| Role | Mobile Number | Password | Assigned Scope |
| :--- | :--- | :--- | :--- |
| **Farmer (Demo)** | `9876543210` | `farmer123` | Ramesh Naidu (Kadiyam, East Godavari) |
| **Farmer 2 (Demo)** | `9876543211` | `farmer123` | Lakshmi Devi (Guntur, Telugu pref.) |
| **Farmer 3 (Demo)** | `9876543212` | `farmer123` | Suresh Reddy (Tirupati, Hindi pref.) |
| **Depot Operator (Demo)** | `9876500001` | `operator123` | Rajahmundry APMC Yard |
| **Depot Operator 2 (Demo)** | `9876500002` | `operator123` | Vijayawada APMC Mandi |
| **District Admin (Demo)** | `9876599999` | `admin123` | East Godavari & Coastal AP Cluster |

---

## Development & Production Commands

- **Start both Frontend & Backend (Recommended for dev)**:
  ```bash
  npm run dev
  ```
  - Frontend Vite dev server: `http://localhost:5173`
  - Backend Express API server: `http://localhost:5000`
- **Frontend only**: `npm run dev:client`
- **Backend only (`tsx watch`)**: `npm run dev:server`
- **TypeScript typecheck**: `npm run typecheck`
- **Automated workflow verification**: `npm run test:e2e`
- **Production build**: `npm run build`
- **Start production server**: `npm start` (serves built frontend from `dist/client` + API on `PORT`)

---

## Optional External Integrations

### SMS Configuration (MSG91 / Twilio)
By default `SMS_PROVIDER="DEMO"` logs localized previews with `SIMULATED` status.
- **MSG91**: Set `SMS_PROVIDER="MSG91"`, `MSG91_AUTH_KEY`, `MSG91_SENDER_ID`, `MSG91_TEMPLATE_ID`, and `MSG91_WEBHOOK_SECRET`. Ensure DLT registration and approved templates are active before production use.
- **Twilio**: Set `SMS_PROVIDER="TWILIO"`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_PHONE_NUMBER`.

### Gemini AI Configuration (Kisan Mitra)
Set `GEMINI_API_KEY` in `.env` on the backend to enable live Gemini responses. Without `GEMINI_API_KEY`, Kisan Mitra automatically runs its authorized multilingual fallback engine using live database services.
