# EcoTrack AI test report

## Earlier demo-readiness validation (previous run)

Validation used an isolated MongoDB database
(`ecotrack_ai_demo_verification_20261205_1938`) with a temporary API on port
5001, frontend on port 3050, and FastAPI on port 8000. The existing backend on
port 5000 and its configured database were not used for test writes.

## Earlier results

| Area | Result |
| --- | --- |
| Frontend tests | Passed: 23 tests across 3 suites |
| Frontend production build | Passed |
| Backend tests | Passed: 8 tests |
| Navigation and routes | All 11 sidebar routes rendered; Predictions showed its own page |
| Dashboard and analytics | Reflected test records read from the isolated database |
| Forests and incidents | Created records persisted; incident notification appeared and could be marked read |
| GIS | Displayed stored forest/incident markers and incident details; OpenStreetMap tiles loaded |
| Reports | CSV report metadata was stored with generated status and the matching record count |
| User management | Created a user, changed role, deactivated/reactivated the account, and reset its password |
| Settings | Profile update, local compact-table preference, and mismatched-password validation exercised |
| Authentication | Live disposable-database flow covered the backend bootstrap endpoint, invalid and valid login, Dashboard redirect, session token storage, logout, and protected-route redirect |
| Mobile layout | At a 390px viewport, navigation opened/closed correctly and document width matched the 375px viewport width |
| AI upload | Multipart upload reached FastAPI; the UI displayed the explicit `YOLO model is not loaded` response |

## Limitations

- No YOLO checkpoint is present at the configured model path. Real inference,
  detections, confidence scores, and saved AI results could not be verified.
  The application correctly returned an unavailable error and did not display
  fabricated detections.
- A CSV export record was persisted, but the browser harness did not confirm
  the downloaded file event. PDF export uses the browser print dialog and was
  not exported to a physical file.
- GIS basemap tiles require external network access; tile requests may be
  interrupted when navigating or moving the map.
- Notifications are persisted and refreshed by the application; no real-time
  push transport is configured.

The temporary test services and isolated database are not production
infrastructure. Configure real secrets, MongoDB, and a compatible YOLO
checkpoint before presenting live inference.

## Full-stack integration verification

The latest changes were validated against a fresh disposable MongoDB database
(`ecotrack_ai_integration_verify_20260619`) using a temporary Express API on
port 5001, FastAPI on port 8000, and React on port 3051. The test database was
dropped and verified absent after the checks. The configured `ecotrack_ai`
database, its users, and local `.env` files were not modified.

| Area | Result |
| --- | --- |
| Backend automated tests | Passed: 11/11 |
| Frontend automated tests | Passed: 27/27 |
| Frontend production build | Passed |
| MongoDB health and startup | Passed on the disposable database; index initialization completed before the API listened |
| Registration and authentication | Registration stored a Forest Officer, ignored a submitted admin role, rejected duplicate email, and returned no password hash; trusted admin bootstrap still worked after an Officer registered; invalid and valid login responses verified |
| Authorization | Forest Officer access to `/api/users` returned 403; direct frontend navigation rendered the access-denied state |
| Forest and incident persistence | Created and read back forest and incident records; status update and related notification persisted |
| Audit activity | Registration, login, forest, incident, and status events were retrievable from `audit_logs` |
| Password reset | Administrator reset incremented the token version; the prior token returned 401 |
| Notifications | `PUT /api/notifications/:id/read` persisted the read state |
| Restart persistence | Forest, incident, audit, and account data remained readable after restarting the temporary backend |
| Prediction migration | One legacy `predictions` record copied to `ai_predictions`; an existing destination record was not overwritten; the legacy source remained intact |
| Browser flow | Registration, login, database-backed dashboard figures, GIS markers, AI development-mode status, logout, and protected-route redirect exercised against temporary services |
| CORS | OPTIONS preflight succeeded for the configured frontend origin |

The API and browser checks used clearly named fixture records only in the
disposable database; these records were removed when that database was dropped.
They are not model outputs and were not inserted into the configured database.

## Current limitation and service state

FastAPI starts and is reachable, but no trained checkpoint exists at the
configured `YOLO_MODEL_PATH` (`backend/ai-service/weights/best.pt` by default).
Its health response is 503 with `mode: "development"` and a missing-weights
message; Express and the AI page surface that state. Real inference, actual
detection confidence, and AI-result persistence therefore remain unverified.
The temporary test services were stopped after verification. The existing
frontend/backend processes on ports 3000/3050 and 5000 were left untouched; the
updated backend source must be restarted against its configured environment to
serve the new endpoints there.

## Login network-error investigation

The open stale frontend bundle was making `POST /api/auth/login` requests to
`http://127.0.0.1:5001/api`, where the temporary verification backend had
already been stopped. Browser evidence showed `ERR_CONNECTION_REFUSED`. The
backend was healthy on port 5000, connected to the configured `ecotrack_ai`
database, and allowed the `http://localhost:3050` CORS origin. The frontend
fallback and `.env.example` both point to `http://localhost:5000/api`; no
frontend `.env` override was present.

Restarted the frontend on port 3050 with the correct API URL. A browser login
request then reached port 5000 and returned the expected 401 message for
invalid credentials instead of a network error. Valid login, Dashboard
redirect, token storage in `sessionStorage` (not `localStorage`), logout, and
protected-route redirection were verified separately against a disposable
MongoDB database. That database was dropped after the test; no credentials or
users were added to the configured database.
