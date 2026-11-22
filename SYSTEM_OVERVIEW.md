# BiliRoute — System Overview

*BiliRoute: A Smart Tourism Mobility and Route Recommendation System for Biliran Island.*
This document describes the system as it exists in the repository (branch `app-hardening`, November 2026). It was
written by reading the code; nothing was changed. Paths are relative to the repository root `C:\flutter-projects`.

The system has four parts that share one database through one REST API:

| Part | Folder | Who uses it |
|---|---|---|
| Mobile app (Flutter) | `mobile_tourism_ai_app/` | Tourists |
| Backend REST API (Node.js) | `biliroute-api/` | All clients |
| Admin web (React) | `biliroute-admin-web/` | Biliran Provincial Tourism Office |
| Stakeholder web (React) | `biliroute-stakeholder-web/` | Destination owners (resorts, restaurants, etc.) |

---

## 1. Tech stack and folder structure

### 1.1 Mobile app — `mobile_tourism_ai_app/`

**Stack:** Flutter (Dart SDK ^3.10.8), Material, `go_router` (navigation), `provider` (state), `dio` (HTTP),
`maplibre_gl` (map), `geolocator` (GPS), `shared_preferences` (on-device saved copies), `flutter_secure_storage`
(login token), `image_picker` (profile photo), `speech_to_text` (voice search), `intl` + `flutter_localizations`
(6 languages), `flutter_animate`, `lottie`, `video_player` (intro video), `google_fonts`, `flutter_screenutil`,
`url_launcher`, `share_plus`, `package_info_plus`. Tests: `flutter_test` (`test/`).

```
lib/
  main.dart                 app start, providers, theme
  core/
    network/                api_client (Dio), api_config (base URL), auth_interceptor (Bearer token),
                            api_exception, api_health_service, map_style (tile URLs), map_camera_utils
    router/app_router.dart  every route (go_router)
    services/               directions_service (OSRM), offline_network (bundled road network),
                            personal_route_planner, walking_route_planner, route_path_builder,
                            json_list_cache, weather_service (Open-Meteo), voice_search_service, location
    storage/                secure_storage_service (token, user id, email, role)
    saved/                  saved_destinations_notifier
    recent_searches/, preferences/, onboarding/, theme/, transitions/, widgets/, constants/
  data/
    models/                 destination_model
    transport/              route_option, transport_route, transport_provider_model
    providers/              biliran_providers.dart (static provider list — see §8), service_provider
  features/                 one folder per feature, each with screens/, services/ (API calls),
                            repositories/ (API → saved copy → empty), models/, widgets/
    auth, onboarding, home, destinations, itinerary (input, first_mile, route_selection, generating,
    result, edit), map, routes, recommendations, advisories, events, reviews, notifications, profile,
    support, fare
  l10n/                     ARB files + generated localizations (6 languages)
  navigation/main_navigation.dart   bottom tabs: Home, Routes, Map, Saved, Profile
  widgets/                  shared widgets
assets/
  network/points.geojson, legs.geojson   bundled copy of the road network (offline use)
  images/, animations/, icon/, map_style.json
```

### 1.2 Backend API — `biliroute-api/`

**Stack:** Node.js, Express 4, MongoDB with Mongoose 8, `jsonwebtoken` (JWT), `bcryptjs`, `express-validator`,
`express-rate-limit`, `cors`, `morgan`, `multer` + Cloudinary (images), `nodemailer` (email OTPs), `node-cron`
(hourly advisory expiry). Tests: Jest 30, supertest, mongodb-memory-server. Lint: ESLint 10 flat config.

```
server.js                 Express app, CORS, routes mounted under /api/v1, cron job, health endpoint
src/
  config/                 database connection, Cloudinary
  constants/
  models/                 26 Mongoose models (see §4)
  routes/                 one router per resource (see §3.4)
  controllers/            request handling per resource
  services/               business logic: recommendation, startingPoint, startingPointSuggestion (Algorithm 1),
                          osrm, networkGraph, routeComposer, routeCandidates, seaLane, legSchedule,
                          networkValidation, dataHealth, notification, email, imageUpload, audit, review, ...
  middleware/             auth.js (protect), role.js (restrictTo), rateLimit.js, validate.js,
                          imagePicker.js (multer), errorHandler.js
  validators/             express-validator rules
  scripts/                one-off data scripts (imports, migrations, sea-lane fixes, snapshots, Phase 4)
  seeds/index.js          seeds the admin account and base data
  __tests__/              Jest tests
data/network/             points.geojson, legs.geojson (source network "kit")
backups/                  before/after snapshots from data scripts
docs/
```

### 1.3 Admin web — `biliroute-admin-web/`

**Stack:** React 19, TypeScript, Vite, `react-router-dom` 7, `axios`, `lucide-react` icons, `maplibre-gl` +
`react-map-gl` (map editing). Lint: oxlint.

```
src/
  api/          one module per resource (client.ts = axios instance with base URL + token)
  pages/        one page per sidebar item (see §3.2)
  components/   per-feature forms, tables, modals, map editors
  contexts/     AuthContext (token + user in localStorage, admin-only)
  layouts/      AdminLayout (sidebar)
  routes/       AppRoutes
  types/, hooks/, lib/, constants/
```

### 1.4 Stakeholder web — `biliroute-stakeholder-web/`

**Stack:** React 19, TypeScript, Vite, `react-router-dom` 7, `axios`, `lucide-react`.

```
src/
  api/          client.ts, http.ts, services.ts (all calls), api.ts
  pages/        Login, SetPassword, Dashboard, MyDestination, Submit (create/edit/resubmit), Submissions,
                Notifications, Account
  contexts/     AuthContext (stakeholder-only session)
  lib/          session.ts (token in localStorage), config.ts (API base URL)
  layouts/, routes/, components/, types/
```

### 1.5 External services

| Service | Used for | Where |
|---|---|---|
| OSRM (public servers `router.project-osrm.org`, `routing.openstreetmap.de`) | Road distances (Table) and road paths (Route) | API `osrm.service.js`; app `directions_service.dart` |
| OpenFreeMap (OpenStreetMap data) | Map tiles, style `liberty` | app `map_style.dart`, admin map |
| Esri World Imagery | Satellite ("Real View") tiles | app `map_style.dart` |
| Open-Meteo | Current weather on Home | app `weather_service.dart` |
| Cloudinary | Image storage | API `imageUpload.service.js` |
| SMTP (Gmail app password) | Email OTPs | API `email.service.js` |

---

## 2. User roles

Roles are stored in `User.role` (`tourist | admin | stakeholder`). The API checks them with
`protect` (valid JWT, account not suspended) and `restrictTo(...)`. Public endpoints need no login.

| Role | Created by | Client | Can do |
|---|---|---|---|
| **Guest** (not logged in) | — | Mobile app | Browse destinations, events, advisories, providers, FAQs, emergency contacts, Getting to Biliran guides; plan trips and get route suggestions; use the map. |
| **Tourist** | Self-registration in the app (email + OTP) | Mobile app | Everything a guest can, plus: profile and photo, saved destinations, write/edit one review per destination, report a review, report a problem, notifications, change password, delete own account. |
| **Admin** | Seed script (`ADMIN_EMAIL`) | Admin web | Manage destinations (create, edit, publish, archive, delete), routes and steps, sea lanes, road network legs and junctions, starting points, schedules, providers (verify), advisories, events, reviews (hide/unhide), support content (FAQs, emergency contacts, gateways, legal pages), issue reports, field surveys, stakeholder accounts (create, assign/revoke destination, suspend/reactivate), destination submissions (approve/reject), algorithm parameters and recommendation weights; view dashboard, analytics, audit log and Data health; upload images. |
| **Stakeholder** (destination owner) | Admin creates the account; owner sets a password through the OTP reset flow | Stakeholder web | See the assigned destination; submit a new destination or an edit for admin approval; resubmit rejected submissions; read notifications. The API also lets a stakeholder reply to reviews (`PATCH /reviews/:id/reply`), but the stakeholder web has no screen for it (§8). |

Login is the same endpoint for everyone; each web app rejects sessions of the wrong role on the client side
(admin web accepts only `admin`, stakeholder web only `stakeholder`).

---

## 3. Screens, pages and the calls they make

All API paths below are under `/api/v1`.

### 3.1 Mobile app screens

| Screen (file under `lib/features/`) | What it does | API / data calls |
|---|---|---|
| Startup gate, Welcome, Intro video, Onboarding (`onboarding/screens/`) | First-run flow and intro | none (local flags in SharedPreferences) |
| Login (`auth/screens/login_screen.dart`) | Email + password login | `POST /auth/login` (via `RealApiVerificationService` → `AuthRepository`) |
| Register (`register_screen.dart`) | Create tourist account | `POST /auth/register` |
| Email verification (`email_verification_screen.dart`) | Enter 6-digit OTP | `POST /auth/verify-email`, `POST /auth/resend-otp` |
| Forgot password / OTP / Reset (`forgot_password*_screen.dart`, `reset_password_screen.dart`) | Reset by email OTP | `POST /auth/forgot-password`, `POST /auth/reset-password` |
| Home (`home/home_page.dart`) | Search, Go/Eat/Stay tabs, categories, weather, advisories, events, recent reviews, route suggestions, "Coming from outside Biliran?" link | `GET /destinations` (cached), `GET /advisories`, `GET /events`, `GET /reviews/recent`, `GET /providers`, `POST /recommendations/query` (suggestion cards), Open-Meteo |
| Category list / Destinations list (`home/pages/`) | Filtered lists, nearby sort | `GET /destinations`, `GET /destinations/nearby`; GPS |
| Destination details (`destinations/details/destination_details_screen.dart`) | Photos, rating ("New" when none), fees, things to do, reviews, save, plan trip | destination already loaded; reviews `GET /reviews?destinationId=`, `GET /reviews/mine`, `POST /reviews`; provider section uses the **static** `BiliranProviders` list (§8) |
| Plan trip (`itinerary/input/plan_trip_screen.dart`) | Choose destination, Commute or Personal, date; GPS starting-point suggestion | `POST /recommendations/starting-point` (Algorithm 1); offline: on-phone suggester over the bundled network; last resort: `StartingPointResolver` using `GET /starting-points/candidates` or saved points |
| Getting to start (`itinerary/first_mile/getting_to_start_screen.dart`) | Walk / sikad-sikad / motorcycle to the starting point | `GET /recommendations/parameters` (speeds), OSRM walking/driving |
| Generating (`itinerary/generating/generating_screen.dart`) | Loading step | `GET /recommendations/direct` (ranked routes) |
| Route selection (`itinerary/route_selection/route_selection_screen.dart`) | Route options with fares, time, transfers | `GET /routes`, `GET /recommendations/direct`; provider preview uses static `BiliranProviders` (§8) |
| Itinerary result (`itinerary/result/itinerary_result_screen.dart`) | Step-by-step trip, advisories, "View map" | `GET /routes/:id`, `GET /schedules`, `GET /providers` |
| Route map (`map/route_destination_map_screen.dart`) | Draws the chosen route: road legs, sea lanes, island | OSRM driving; `GET /routes/sea-legs`; `GET /starting-points` |
| Map tab (`map/map_preview_screen.dart`, ~4,800 lines) | All destinations, filter, legend, locate, live GPS route in Commute or Personal mode | `GET /destinations`, `GET /starting-points`, `GET /destinations/:id/sea-crossing`, `GET /starting-points/reachable`, `GET /routes`, `GET /routes/sea-legs`, `GET /network`, `GET /advisories`, `GET /support/gateways`; OSRM; bundled network |
| Edit itinerary (`itinerary/edit/edit_itinerary_screen.dart`) | Reorder stops (UI only) | none — mocked and not reachable from any screen (§8) |
| All events / All reviews | Lists | `GET /events`, `GET /reviews/recent` |
| Notifications inbox | Tourist notifications | `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` |
| Profile (`profile/profile_screen.dart`) | Account, support menu, Getting to Biliran, settings, logout | `GET /auth/me`, support content |
| Edit profile (`profile/edit_profile_screen.dart`) | Name, bio, hometown, emergency contact, avatar/cover photo | `POST /uploads/profile-image`, `PATCH /auth/me` |
| Saved destinations | Saved list | `PATCH /auth/me` (`savedDestinations`); SharedPreferences when logged out |
| Getting to Biliran (`support/screens/getting_to_biliran_screen.dart`) | Guides from Leyte/Cebu/Manila | `GET /support/gateways` |
| Emergency, FAQ, About, Content page (privacy/terms/…) | Support info | `GET /support/emergency-contacts`, `GET /support/faqs`, `GET /support/content/:slug` |
| Report a problem | Send an issue report | `POST /support/reports` |
| My reviews | Own reviews | `GET /reviews/mine/all` |
| Change password | — | `PATCH /auth/change-password` |
| Recent searches | Local history | SharedPreferences |

### 3.2 Admin web pages (`biliroute-admin-web/src/pages/`)

| Page | What it does | API calls |
|---|---|---|
| LoginPage, ForgotPasswordPage | Admin login / reset | `/auth/login`, `/auth/me`, `/auth/forgot-password`, `/auth/reset-password` |
| DashboardPage | Counts and charts | `GET /admin/stats`, `GET /admin/analytics` |
| DataHealthPage | Lists gaps tourists can see (placeholder fares, drafts, missing numbers, photos) with links to fix | `GET /admin/data-health` |
| DestinationsPage | CRUD, publish, archive, photos | `/destinations/admin/all`, `POST/PATCH/DELETE /destinations/...`, `/uploads/image` |
| DestinationReviewPage | Approve/reject stakeholder submissions | `/admin/destination-submissions[...]` |
| RoutesPage | Stored routes and their steps | `/routes`, `/routes/:id`, `/routes/:id/deactivate`, `/destinations/admin/all` |
| SeaLanesPage | Trace boat lanes on a map | `GET/PUT /routes/sea-lanes` |
| RoadNetworkPage | Legs and junctions, import, validate, preview | `/network/legs`, `/network/junctions`, `/network/import`, `/network/validate`, `/network/preview` |
| StartingPointsPage | Terminals, sheds, ports | `/starting-points/admin/all`, `POST/PATCH /starting-points/...` |
| SchedulesPage | Provider schedules per route step | `/schedules`, `/routes`, `/providers/admin/all` |
| ProvidersPage | Transport providers, verify | `/providers/admin/all`, `POST/PATCH /providers/...`, `/providers/:id/verify` |
| AdvisoriesPage | Publish/deactivate advisories | `/advisories/admin/all`, `POST/PATCH /advisories/...` |
| EventsPage | Events | `/events/admin/all`, `POST/PATCH/DELETE /events/...` |
| ReviewsPage | Moderate reviews | `/reviews/admin/all`, `/reviews/:id/hide`, `/unhide` |
| SupportContentPage | FAQs, emergency contacts, gateways, legal pages | `/support/admin/*` |
| IssueReportsPage | Tourist problem reports | `/support/admin/reports` |
| FieldSurveysPage | Field survey records | `/field-surveys[...]` |
| StakeholdersPage | Owner accounts | `/admin/stakeholders[...]` |
| RecommendationSettingsPage | Algorithm parameters (T, W, k, A, τ, speeds, OSRM servers, texts) and ranking weights | `/admin/algorithm-parameters`, `/admin/recommendation-settings` |
| NotificationsPage | Admin notifications | `/notifications[...]` |
| AuditLogsPage | Who changed what | `GET /admin/audit-logs` |

### 3.3 Stakeholder web pages

| Page | What it does | API calls |
|---|---|---|
| Login | Stakeholder login | `POST /auth/login`, `GET /auth/me` |
| SetPassword | First password / reset by OTP | `/auth/forgot-password`, `/auth/reset-password` |
| Dashboard | Submissions and notifications summary | `/stakeholder/my-submissions`, `/notifications` |
| MyDestination | View assigned destination | `GET /stakeholder/my-destination` |
| Submit (create / edit / resubmit) | Propose changes for admin approval | `POST /stakeholder/submissions`, `POST /stakeholder/submissions/:id/resubmit` |
| Submissions | Status of proposals | `GET /stakeholder/my-submissions` |
| Notifications | Inbox | `/notifications`, `/notifications/:id/read`, `/notifications/read-all` |
| Account | Profile and logout (no password change; see §8) | — |

### 3.4 API endpoint groups (`server.js`)

| Mount | Public | Login required |
|---|---|---|
| `/auth` | register, login, forgot/reset password | me (GET/PATCH), verify-email, resend-otp, change-password, delete me (tourist) |
| `/destinations` | list, nearby, by category, by slug, sea-crossing | admin CRUD, publish, archive |
| `/routes` | list, by id, sea-legs | admin CRUD, sea-lanes |
| `/recommendations` | query, direct, starting-point, parameters | — |
| `/starting-points` | list, nearest, reachable, candidates | admin CRUD |
| `/providers`, `/schedules`, `/advisories`, `/events` | read | admin write |
| `/reviews` | recent, by destination | tourist: mine, create, report; stakeholder: reply; admin: hide |
| `/support` | emergency contacts, FAQs, gateways, content pages | tourist: reports; admin: all `/admin/*` |
| `/network` | `GET /network` (the app downloads the road network) | everything else admin only |
| `/admin`, `/field-surveys`, `/admin/destination-submissions` | — | admin only |
| `/stakeholder` | — | stakeholder only |
| `/notifications` | — | any logged-in role |
| `/uploads` | — | `image`: admin; `profile-image`: any logged-in user (20/hour) |
| `/health` | yes | — |

---

## 4. Data model (MongoDB, 26 collections)

All models have `createdAt`/`updatedAt` except `AuditLog` (own `timestamp`). Coordinates are GeoJSON
`[longitude, latitude]`. Arrows (→) mark references.

### 4.1 People and accounts
- **User** — `fullName`, `email`, `passwordHash`, `role` (tourist/admin/stakeholder), `emailVerified`,
  `emailVerifiedAt`, `avatarUrl`, `coverUrl`, `bio`, `hometown`, `emergencyContact`, `phoneNumber`, OTP fields
  (`otpHash`, `otpExpiresAt`, `otpAttempts`, `otpLockedUntil`, `otpLastSentAt`), `preferences`
  (`preferenceProfile`, `customWeights`), `savedDestinations` → Destination[], `assignedDestinationId` → Destination
  (stakeholders), `accountStatus` (active/suspended), `verifiedByAdminId` → User, `verifiedAt`.
- **Notification** — `recipientId` → User, `type`, `category`, `title`, `message`, `entityType`, `entityId`,
  `readAt`, `dedupeKey`.
- **AuditLog** — `actorId` → User, `actorName`, `action` (≈55 action names), `entityType`, `entityId`,
  `entityLabel`, `previousValue`, `newValue`, `ipAddress`, `timestamp`.

### 4.2 Places
- **Destination** — `slug`, `name`, `listingType` (Go/Eat/Stay), `category` (Beach, Waterfalls, Islands, Resort,
  Cafe, …), `description`, `location` {municipality, barangay, province, region}, `geoJson` Point, `fees`
  {entrance, environmental, cottage, other[]}, `travelInfo` {estimatedTravelTimeFromNaval,
  availableTransportModes, mobileSignal, bestVisitingSeason, difficulty, estimatedFareFromNaval}, `content`
  {thingsToDo, whatToBring, safetyReminders}, `packages[]`, `gallery[]` {url, caption, isPrimary},
  `verificationStatus`, `publicationStatus` (draft/published/archived), `verification` {fieldSurveyId → FieldSurvey,
  …}, `isFieldVerified`, `rating`, `ratingAverage`, `ratingCount`.
- **DestinationSubmission** — `submissionType` (create/edit), `destinationId` → Destination, `submittedBy` → User,
  `proposedData`, `status` (pending/approved/rejected), `reviewedBy` → User, `reviewedAt`, `reviewNotes`.
- **FieldSurvey** — `destinationId` → Destination, `destinationName`, `surveyDate`, `surveyorTeam`, `gps`,
  `gpsAccuracyMeters`, `fees`, `transport`, `mobileSignal`, notes, `photos`, `verificationStatus`.
- **Review** — `destinationId` → Destination, `userId` → User, `rating`, `comment`, `status`
  (visible/hidden/reported), `ownerReply`.
- **Event** — `title`, `description`, `category`, `startDate`, `endDate`, `location`, `imageUrl`, `isActive`,
  `createdBy` → User.

### 4.3 Transport network
- **StartingPoint** — `name`, `municipality`, `type` (Main Terminal/Sub Terminal/Waiting Shed/Port), `geoJson`,
  `description`, `status` (active/inactive).
- **Route** — a stored, admin-authored trip from a named origin to a destination: `routeId`, `label`
  (Budget-Friendly/Fastest/Recommended/Alternative/Comfort), `badge`, `originName` (matches a StartingPoint name or a
  town), `destinationId` → Destination, `destinationName`, `totalFarePHP`, `totalDurationMinutes`,
  `numberOfTransfers`, `routeType` (Land/Sea/Land + Sea), `transportModes`, `hasSeaTravel`, `steps[]`,
  `accessibility`, `safetyStatus`, `activeAdvisoryIds` → Advisory[], `isActive`, `isAvailable`, `availabilityNote`,
  `tags`, `note`, `retiredBy`.
  - **steps[]** — `sequence`, `fromName`, `toName`, `transportMode`, `providerId` → TransportProvider,
    `providerName`, `farePHP`, `fareType`, `fareIsNegotiable`, `durationMinutes`, `fareSource`, `departureInfo`,
    `arrivalInfo`, `transferNote`, `scheduleId` → TransportSchedule, `customPolyline` (traced line), `needsReview`.
- **NetworkLeg** — the road network used by Algorithm 1 and the composer: `legId`, `kind`
  (main/spur/trail/connector/sea), `fromName`, `toName`, `mode`, `modes`, `geometry` LineString, `distanceMeters`,
  `fare` {amount, negotiable, note}, `travelTime` {minMin, maxMin}, `constraint` (C1/C2), `needsReview`,
  `bidirectional`, `isActive`, `phase4` (add/retire), `source`.
- **NetworkJunction** — `junctionId`, `name`, `kind` (junction/boat landing/trailhead), `municipality`,
  `barangay`, `serves[]`, `location` Point.
- **NetworkSettings** — `key`, `version` (lets the app know when to download a new network).
- **SeaLane** — `fromName`, `toName`, `coordinates[]` (admin-traced boat line).
- **LegSchedule** — boat timetable per leg: `fromName`, `toName`, `departureTimes`, `operatingDays`,
  `isProvisional`, `isActive`.
- **TransportProvider** — `name`, `type`, `contactNumber`, `contactConsent`, `serviceArea`, `supportedRouteIds` →
  Route[], `verificationStatus`, `isActive`, `rating`.
- **TransportSchedule** — `providerId` → TransportProvider, `routeId` → Route, `routeStepSequence`,
  `transportMode`, `departureTimes`, `estimatedDurationMinutes`, `operatingDays`, seasonal fields, `availability`.
- **TravelGateway** — "Getting to Biliran" guides: `name`, `summary`, `steps`, `arrivalStartingPoint`,
  `totalTimeText`, `fareRangeText`, `tips`.
- **Advisory** — `title`, `message`, `category`, `severity` (Info/Caution/Warning/Critical),
  `affectedDestinationIds` → Destination[], `affectedRouteIds` → Route[], `affectedLegIds`, `affectedAreas`,
  `effectiveFrom`, `expiresAt`, `isActive`, `createdBy` → User.

### 4.4 Settings, logs and support
- **AlgorithmParameters** (single document) — `farThresholdM` (T), `walkingRangeM` (W), `candidateCount` (k),
  `maxAccuracyM` (A), `maxFixAgeSeconds` (τ), `mapStopRadiusM`, `maxRoadConnectorM`, `roadsidePlaceM`,
  `roadsideDetourM`, `maxRoadOffsetM`, `outsideBiliranM`, `composeSeaTrips` (Phase 4 switch, off), `speeds`
  {bus, van, multicab, tricycle, habalHabal, walking, sikadSikad, motorcycle}, `osrm` {walkingBaseUrl,
  walkingProfile, drivingBaseUrl, drivingProfile, timeoutMs}, `roadsideMessage`, `roadsideTips`, `estimateNote`.
- **RecommendationSettings** — `profileKey` (budget/fastest/fewer_transfers/recommended), `profileLabel`,
  `weights` {cost, time, transfers, scheduleAvailability}, `isActive`.
- **RouteQuery** — log of route searches: `destinationId`, `destinationName`, `originName`, `travelDate`,
  `transportType`, `userId`.
- **IssueReport** — `userId` → User, `targetType`, `targetId`, `message`, `status`, `adminNote`, `resolvedBy`.
- **EmergencyContact**, **FaqItem**, **ContentPage** (privacy/terms/about/credits/contact).

### 4.5 How they relate

```
User ─┬─< Review >── Destination ──< Route ──< steps ──> TransportProvider
      │                  │  ▲          │                └─> TransportSchedule ──> TransportProvider
      ├─ savedDestinations ┘  │          └─< Advisory (affectedRouteIds / activeAdvisoryIds)
      ├─ assignedDestinationId (stakeholder) ┘
      ├─< DestinationSubmission (submittedBy) ──> Destination
      ├─< Notification (recipientId)
      └─< AuditLog (actorId)
StartingPoint ··· Route.originName   (matched by name, not by id)
NetworkLeg / NetworkJunction / SeaLane / LegSchedule ··· matched by station names (fromName/toName)
FieldSurvey ──> Destination
```

Links between the network, the stored routes and starting points are **by name**, not by id (for example
`Route.originName` ↔ `StartingPoint.name`, `SeaLane.fromName` ↔ a step's `fromName`). A renamed place breaks those
links silently; the admin's Data health page and `GET /network/validate` are the checks for this.

---

## 5. How the recommender works

There are two recommendation tasks: **where to start** (Algorithm 1) and **which route to take**.

### 5.1 Starting-point suggestion (Algorithm 1)
`POST /recommendations/starting-point` → `services/startingPointSuggestion.service.js`

**Inputs:** `destinationId`, GPS `lat`, `lng`, `accuracy`, fix `timestamp`, `manualLocation`, `travelDate`/`travelTime`;
admin parameters (T, W, k, A, τ, speeds, OSRM servers, advice texts).

**Logic:**
1. **Reachability (before the position is used).** Load active routes to the destination, Critical advisories and
   boat timetables. For each active starting point, take the routes composed from the road network when they
   reach the destination by land, otherwise its stored routes. A route is closed when an advisory or the boat
   timetable closes one of its legs on that date/time. No routes at all → `NO_SUPPORTED_ROUTE`; every route
   closed → `ROUTE_BLOCKED` with reasons.
2. **Position check.** No position → `NO_POSITION` with the available points listed alphabetically. Accuracy worse
   than A (30 m) or fix older than τ (8 s), unless the location was set manually → `REFRESH_LOCATION`.
3. **Nearest neighbour.** Haversine distance to each available point; keep the k (5) nearest (ties: fewer
   transfers, then name). Ask OSRM's Table service for walking and driving road distances; rank by walking
   distance inside W (800 m) and driving distance beyond it. If OSRM fails, straight-line order is kept.
4. **Suggestion.** The first is suggested, the rest are alternatives. Beyond T (800 m): flags `FAR` and
   `ROADSIDE_WAITING`, a "motorized access is advised" message, roadside advice and safety tips. A nearer point
   skipped because its routes are closed is reported. Access times per mode = distance ÷ mode speed.

**Output:** `status` (OK or one of the codes above), `flags`, `messages`, `suggested`, `alternatives`, `closedLegs`,
`skippedPoints`, `availablePoints`, `parameters`, `estimateNote`.

The app runs the same algorithm offline (`features/routes/services/offline_starting_point_suggester.dart`) over the
bundled network and the last saved parameters. If that is not possible either, `StartingPointResolver` lists
candidates by straight-line distance and marks them approximate.

### 5.2 Route ranking
Two endpoints, both in `services/recommendation.service.js`:

- **`GET /recommendations/direct`** (`findRankedRoutes`) — used by the trip flow. Candidates = active stored routes
  from the origin to the destination (or composed routes when the composer can reach by land). Removed: routes hit
  by a Critical advisory, unavailable routes, and routes whose scheduled step does not run on the travel date
  (weekday / seasonal months, Asia/Manila time). Sorted by **shortest total time, then lower fare, then fewer
  transfers**. First = best; the rest are alternatives. Each step gets provider verification and contact number
  only with consent. The query is logged in `RouteQuery`.
- **`POST /recommendations/query`** (`recommendRoutes`) — used by the Home suggestion cards. Same filtering
  (without the date check), then a **weighted score**: cost, time and transfers are min–max normalised to 0–100
  (lower is better), schedule = 100 if available; total = Σ(score × weight) / 100 with weights from
  `RecommendationSettings` for the chosen profile (default 30/30/25/15). Sorted by score, with a score breakdown.

**Route composer (Phase 4, `routeComposer.service.js`)** builds trips from `NetworkLeg`s instead of stored routes.
For land trips it is used when it reaches the destination; trips that need a boat use stored routes. Composing sea
trips is behind the `composeSeaTrips` switch, which is **off**.

There is no machine learning: all recommendations come from these rules, distances and weights.

---

## 6. Mobility and route features

### 6.1 Maps
- **MapLibre** (`maplibre_gl` in the app, `maplibre-gl`/`react-map-gl` in the admin web) with the OpenFreeMap
  `liberty` style; satellite tiles from Esri World Imagery ("Real View").
- The app's Map tab shows destinations by category, starting points near the user (within `mapStopRadiusM`),
  a legend, a filter, and the route of the selected destination. Sea legs are drawn dashed.

### 6.2 Routing
- **OSRM** is called directly by the app (`DirectionsService`) for road lines and durations, and by the API
  (`osrm.service.js`) for road distances in Algorithm 1. The servers and profiles come from the admin parameters
  (`GET /recommendations/parameters`), so they can change without an app release.
- **Commute mode:** the line follows the chosen route's steps (`RoutePathBuilder`): admin-traced lines as traced,
  other land steps via OSRM, sea steps via the traced lane (`GET /routes/sea-legs`), else a straight line.
- **Personal mode:** `PersonalRoutePlanner` drives on OSRM to where a vehicle must stop, then walks (network spur
  or trail, else OSRM foot, else a dashed straight line). Island destinations: drive to the departure port,
  follow the sea lane, then road from the landing port to the pin (`RoutePathBuilder.buildPersonalCrossing`).
- **Offline:** `OfflineNetwork` loads `assets/network/*.geojson` (or a newer copy from `GET /network`) and draws
  along the main road and spurs. Without OSRM the app says the line is approximate.
- **Outside Biliran:** no line across the sea; the trip starts where the Getting to Biliran guide's journey ends,
  or the user is sent to the guide.

### 6.3 Location handling
- `geolocator` provides position, accuracy and timestamp. These are sent to Algorithm 1, which rejects inaccurate
  or old fixes (A, τ). The user can set a location manually.
- The Map tab re-draws the route quietly as the user moves (throttled by distance and time).
- `GET /starting-points/nearest`, `/reachable` and `/candidates` give nearest points with and without route checks.

---

## 7. Authentication and data sharing

### 7.1 Flow
1. **Register (tourist only):** `POST /auth/register` creates the user with a bcrypt password hash and a hashed
   6-digit OTP (10 minutes), emails the OTP and returns a JWT. `POST /auth/verify-email` confirms it; attempts
   are limited and locked after repeated failures.
2. **Login (all roles):** `POST /auth/login` (rate-limited) returns a JWT signed with `JWT_SECRET`, valid for
   `JWT_EXPIRES_IN` (default 7 days), and the user. Suspended accounts get 403.
3. **Requests:** clients send `Authorization: Bearer <token>`. `protect` verifies it, loads the user and blocks
   suspended accounts; `restrictTo` checks the role.
4. **Password reset:** `POST /auth/forgot-password` emails an OTP; `POST /auth/reset-password` sets the new
   password. Stakeholders use this to set their first password.
5. **Storage:** app — token, user id, email and role in `flutter_secure_storage`; a 401 clears the session.
   Web apps — token and user in `localStorage`. There are no refresh tokens; the user logs in again after expiry.

### 7.2 How mobile and web share data
There is no direct link between the clients. All of them read and write the same MongoDB through the same API:
- Admin web edits destinations, routes, lanes, network, parameters, advisories and content → the app reads them
  through the public endpoints (often cached on the phone).
- Stakeholder submissions → admin approval → the destination changes → tourists see it; notifications go to the
  stakeholder (`notification.events.js`).
- Tourist reviews and issue reports → admin moderation pages.
- Algorithm parameters edited by the admin → `GET /recommendations/parameters` → the app saves them for offline use.
- `NetworkSettings.version` tells the app when to download a newer road network.
- CORS is open to all origins (`origin: '*'`).

---

## 8. Unfinished, hardcoded, mocked or dead code

### 8.1 Mocked or hardcoded data that tourists can see
| Item | Where | Effect |
|---|---|---|
| **Static provider list** with invented names, phone numbers (e.g. `09171234567`) and ratings, 16 entries | `lib/data/providers/biliran_providers.dart`, used by `destination_details_screen.dart` and `route_selection_screen.dart` | Destination details and route cards show providers that are not in the database. The API has a real `GET /providers`. |
| **Mock login fallback.** When the server cannot be reached, register and login switch to `MockVerificationService`: any login succeeds, OTPs are `123456` / `654321`, and an email containing "admin" gets the admin role locally | `features/auth/repositories/auth_repository.dart`, `services/mock_verification_service.dart` | A user can appear logged in while offline without a real account. |
| **Edit itinerary** screen: "UI-only — all data is mocked", and no screen navigates to it | `features/itinerary/edit/edit_itinerary_screen.dart` (route registered in `app_router.dart`) | Dead screen. |
| Bundled road network | `assets/network/*.geojson` | A snapshot; correct only until the network is updated online. |
| Placeholder data in the database | Data health page lists them | ₱0 fares, draft guides, emergency contacts without numbers, stub legal pages, destinations without photos (the app shows the logo instead). |

### 8.2 Hardcoded configuration
- App API address: `customLanIp = 'localhost'` in `core/network/api_config.dart` (works only through
  `adb reverse` over USB); a build flag `--dart-define=API_BASE_URL` overrides it.
- Admin web default API `http://127.0.0.1:5000/api/v1` unless `VITE_API_BASE_URL` is set.
- Public OSRM demo servers (no service guarantee); the starting values are in `directions_service.dart` and the
  admin parameters.
- CORS `origin: '*'`.
- Tile URLs (OpenFreeMap, Esri) and Open-Meteo URL in code.

### 8.3 Unfinished features
- **Stakeholder review replies:** API exists (`PATCH /reviews/:id/reply`), no stakeholder web screen.
- **Stakeholder password change:** Account page says there is none yet.
- **Notification deep links** in the app inbox are not implemented (comment in `notification_inbox_screen.dart`).
- **Notification types `advisory_favorite` and `route_available`** are in the model but nothing creates them.
- **Phase 4 sea-trip composition** is built and tested but switched off (`composeSeaTrips: false`).
- **Field surveys** can only be entered and approved by the admin; there is no field-collection client.
- **Deployment:** no hosted API, no release build; the system runs on the developer PC.

### 8.4 Dead or misleading code
- `requireEmailVerified` middleware (`middleware/auth.js`) is never used, so unverified accounts can use every
  endpoint.
- Unused packages in `pubspec.yaml`: `fl_chart`, `animated_text_kit`, `rive` (no imports).
- Stale header comment "PROTOTYPE: All data is static mock" in `map_preview_screen.dart` (the screen uses live data).
- The Home widget `ai_recommendations_section.dart` and the project name `mobile_tourism_ai_app` say "AI", but no
  AI is used (§5).
- Two route-ranking methods (time-first sort vs weighted score) answer different screens; results can differ.
- `admin.api.ts` and `auditLog.api.ts` in the admin web both call `/admin/audit-logs`.
- Many one-off scripts in `biliroute-api/src/scripts/` (imports, migrations, Phase 4 backup/restore) that are not
  part of the running system.

### 8.5 Working-tree note
At the time of writing, `route_path_builder.dart`, `map_preview_screen.dart` and `test/personal_crossing_test.dart`
have uncommitted changes (the island route fixes), and `AUDIT_REPORT.md` and `biliroute_schema.dbml` are untracked.
