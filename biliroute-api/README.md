# BiliRoute API — Smart Tourism Mobility & Route Recommendation Backend

Backend REST API for **BiliRoute: A Smart Tourism Mobility and Route Recommendation System for Biliran Island/Province**.

Built with **Node.js, Express.js, MongoDB Atlas (or local MongoDB), Mongoose ODM, JWT Authentication, and GeoJSON 2dsphere indexing**.

---

## 🚀 Quick Start

### 1. Prerequisites
- Node.js >= 18.0.0
- MongoDB instance (local or MongoDB Atlas connection string)

### 2. Environment Setup
```bash
cd c:\flutter-projects\biliroute-api
cp .env.example .env
```
Edit `.env` to configure your MongoDB connection string (`MONGO_URI`) and JWT secret (`JWT_SECRET`).

### 3. Install Dependencies
```bash
npm install
```

### 4. Seed Database
```bash
npm run seed
```
Or to reset and re-seed from scratch:
```bash
npm run seed:reset
```

### 5. Run Server
Development mode (with auto-reload):
```bash
npm run dev
```
Production mode:
```bash
npm start
```

---

## 📡 API Endpoint Overview

Base URL: `http://localhost:5000/api/v1`

### 🟢 Public Endpoints
- `GET /health` — API status check
- `POST /auth/register` — Register tourist account
- `POST /auth/login` — Login & obtain JWT
- `POST /auth/forgot-password` — Request OTP reset
- `POST /auth/reset-password` — Submit OTP + new password
- `GET /destinations` — List published destinations
- `GET /destinations/:slug` — Get published destination detail
- `GET /destinations/nearby?lng=&lat=` — GeoJSON 2dsphere proximity search
- `GET /routes?destinationId=` — Get active transport routes for destination
- `POST /recommendations/query` — Execute route scoring & ranking engine
- `GET /providers` — List verified transport providers
- `GET /schedules?routeId=` — List transport schedules
- `GET /advisories` — List active & non-expired travel advisories

### 🔒 Protected Tourist Endpoints (Bearer Token required)
- `GET /auth/me` — Fetch own profile
- `PATCH /auth/me` — Update own profile & preferences
- `POST /auth/verify-email` — Submit email OTP
- `POST /auth/resend-otp` — Resend verification OTP

### 🔐 Admin-Only Endpoints (Bearer Token + Admin Role required)
- `GET /destinations/admin/all` — View all destinations (draft, verified, published, archived)
- `POST /destinations` — Create destination
- `PATCH /destinations/:id` — Update destination
- `PATCH /destinations/:id/publish` — Set publication status to `published`
- `PATCH /destinations/:id/archive` — Archive destination
- `POST /field-surveys` — Submit primary field survey document
- `GET /field-surveys` — List field survey submissions
- `PATCH /field-surveys/:id/approve` — Approve survey & link to destination
- `PATCH /field-surveys/:id/reject` — Reject survey with review notes
- `POST /routes` — Create route (embedded steps)
- `PATCH /routes/:id/deactivate` — Deactivate route
- `POST /providers` — Create transport provider
- `PATCH /providers/:id/verify` — Verify provider
- `POST /advisories` — Publish advisory
- `GET /admin/audit-logs` — Audit log trail
- `GET /admin/recommendation-settings` — View weight profiles
- `PATCH /admin/recommendation-settings/:profileKey` — Update weights (must sum to 100)

---

## 📌 GeoJSON Coordinate Standard

All spatial coordinates use **MongoDB GeoJSON Point format**:
```json
{
  "type": "Point",
  "coordinates": [longitude, latitude]
}
```
**Important**: Longitude is **FIRST** (`coordinates[0]`), Latitude is **SECOND** (`coordinates[1]`).

### Sambawan Island Coordinates (Field Verified):
- Longitude: `124.26429026111757`
- Latitude: `11.766384941701004`
- Stored as: `[124.26429026111757, 11.766384941701004]`
