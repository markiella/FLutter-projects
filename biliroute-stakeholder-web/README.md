# BiliRoute Stakeholder Portal

Web portal for destination stakeholders (React 19 + Vite + TypeScript). Stakeholders **propose** changes to their
destination; the Tourism Office approves or rejects them in the Admin Web. Nothing here publishes anything.

## Run

```bash
npm install
cp .env.example .env      # set VITE_API_BASE_URL
npm run dev               # http://localhost:5173
npm run build | lint | test
```

`VITE_API_BASE_URL` (required, e.g. `http://127.0.0.1:5000/api/v1`). There is no hardcoded fallback; when it is missing the
app shows a configuration screen. The backend's CORS must allow this origin (Vite dev default `http://localhost:5173`).

## Endpoints used
`POST /auth/login`, `GET /auth/me` (user is under `data.user`), `POST /auth/forgot-password`, `POST /auth/reset-password`,
`GET /stakeholder/my-destination`, `GET /stakeholder/my-submissions`, `POST /stakeholder/submissions`
(edits must include the assigned `destinationId`), `POST /stakeholder/submissions/:id/resubmit`.
`GET /notifications` (filters: `unread`, `category`, `page`, `limit`), `GET /notifications/unread-count`,
`PATCH /notifications/:id/read`, `PATCH /notifications/read-all`. The unread count is polled every 30 s.
No admin endpoint is called.

## Onboarding
An admin creates the stakeholder (no password is issued). The stakeholder opens **Set or reset your password** on the log-in
page: the existing OTP flow emails a 6-digit code, then they choose a password (min 6).

## Token storage — limitations
The JWT and user object are kept in `localStorage` (`biliroute_stakeholder_token` / `_user`). Any script running on this
origin (XSS) can read it; there is no refresh token and no server-side revocation, so **Log out only discards the token
locally** (it stays valid until it expires). A 401 on any authenticated call signs the user out with an "expired" notice;
a 403 "suspended" signs out with a suspended notice. Route guards are UX only — the API enforces every permission.

## Behaviour notes
* Only `role: stakeholder` may hold a session; other roles are refused at login and nothing is stored.
* Edits send only fields that changed (dot-path merge on the backend); cleared optional values are sent as explicit `null`
  only where the backend allows it. Lists (packages, gallery, other fees, arrays) are replaced whole when changed.
* Create is offered only when unassigned; the portal never assigns a destination.

## Known gaps (backend)
No change-password-while-logged-in endpoint; no image upload (gallery is URL-only); submissions expose no reviewer name;
API responses include internal fields (`approvalClaim`, `submitterAssignedDestinationIdAtSubmission`) that are ignored here;
no rate limiting on the OTP endpoints; stale-content protection on approval is an open decision.

## Notifications
Persisted server-side by the backend after successful operations (never by this app). A suspended account cannot read them (the API returns 403) until reactivated; the notice is kept and appears afterwards.

## Verification status
Unit tests (`npm test`) cover payload building, validation, error mapping and notification routing. The portal's real API layer was also run against
the real backend routes on an in-memory database (25 checks). **Not verified in a real browser** (layout, focus, keyboard
navigation and responsive behaviour are untested visually).
