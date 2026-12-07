# EcoTrack AI integration audit

## Existing architecture

- React 19 frontend with React Router, Axios, Leaflet, and Recharts.
- Express 4 backend with Mongoose models and JWT-based authentication.
- MongoDB connection is established before the HTTP listener starts; startup
  initializes registered model indexes.
- FastAPI service validates uploaded images and invokes the configured
  Ultralytics YOLO model. It returns an unavailable response when weights are
  not loaded.
- Existing forest/incident, analysis, prediction, report, notification, and
  user-management modules were retained and extended.

## Findings and changes

| Finding | Resolution |
| --- | --- |
| `/users` passed `requiredRole` to a component that only checked `roles`, allowing a direct route to render for non-admin users | Route now supplies `roles={["admin"]}`; regression test covers Forest Officer access denial |
| No self-registration endpoint or Forest Officer role existed | Added rate-limited registration; server assigns `forest_officer` and never accepts a caller-selected role |
| Self-registration could have prevented the trusted bootstrap endpoint from creating the first admin | Bootstrap now checks whether an administrator exists, rather than whether any user exists |
| No audit log model, route, or persisted activity feed existed | Added `audit_logs`, read-state/list routes, and audited user, forest, incident, and AI mutations |
| The prediction model used `predictions`, not the requested `ai_predictions` collection | API model now uses `ai_predictions`; startup copies legacy documents by `_id` without overwriting destination documents or deleting the source |
| Prediction records lacked explicit image URL and coordinate fields; GIS omitted AI prediction markers | Added optional fields, persists only coordinates supplied by actual AI request data, and maps only georeferenced stored predictions |
| AI health did not distinguish a missing checkpoint from a ready service | FastAPI and Express health responses now identify development mode and explain missing model weights |
| Administrator password reset did not increment the token version although the UI claimed sessions were revoked | Reset now increments `authVersion`, invalidating existing JWTs |

## Configuration and data safety

Use the checked-in `.env.example` files as templates; do not overwrite local
`.env` files. Required settings are `MONGODB_URI`, a 32+ byte `JWT_SECRET`,
`AI_SERVICE_URL`, and frontend `REACT_APP_API_URL`. `ADMIN_BOOTSTRAP_KEY` is
backend-only and must not be sent from the browser. The AI service requires a
real checkpoint at `YOLO_MODEL_PATH` for inference.

Validation writes must use a disposable database name. The configured
`ecotrack_ai` database and existing user records must not be used for test
mutations. See [TEST_REPORT.md](./TEST_REPORT.md) for execution evidence and
remaining service prerequisites.
