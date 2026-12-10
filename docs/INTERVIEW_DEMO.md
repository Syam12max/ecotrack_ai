# EcoTrack AI interview demo runbook

## Before the demo

1. Start MongoDB and confirm `MONGODB_URI` in `backend/.env` targets the intended database.
2. Set distinct, randomly generated values for `JWT_SECRET` and `ADMIN_BOOTSTRAP_KEY`. Never use the examples as production secrets.
3. Set `AI_SERVICE_URL` and `YOLO_MODEL_PATH` to the reachable FastAPI service and compatible YOLO checkpoint. Verify `GET /api/health` and `GET /api/health/ai`.
4. Start the backend, AI service, and frontend using the commands in the repository [README](../README.md).
5. On a fresh database, provision the first administrator through trusted backend-side tooling using `POST /api/auth/bootstrap` and `ADMIN_BOOTSTRAP_KEY`. Do not expose the key in frontend code or the browser. Remove the key from the backend environment after setup, then sign in through the login page.
6. Use only records authorized for the demo. Forests, incidents, and map geography should represent genuine records; do not present test fixtures as live data.

## Suggested walkthrough

1. Sign in and review database-backed dashboard totals, incident trends, alerts, and AI readiness.
2. Open Forest Monitoring to search records and review forest attributes and coordinates.
3. Open GIS Map; inspect available forest markers, incident markers, boundaries, filters, and street/satellite basemaps.
4. Open Incident Management to create or update an incident and confirm it appears in the notification center.
5. If the YOLO service is ready, upload an allowed image and review returned labels, confidence values, bounding boxes, and saved history. Otherwise show the explicit unavailable message rather than claiming inference.
6. Review predictions/history, analytics, and the CSV/print-to-PDF reporting flow.
7. Demonstrate administrator-only user management, account settings, and sign out.

## Honest limitations

- A checkpoint trained for the target forest classes must be supplied; the application does not fabricate detections when it is absent.
- Public OSM and Esri basemap tiles require internet access and are subject to provider terms and availability.
- PDF export uses the browser print dialog; choose “Save as PDF.” CSV exports are directly downloaded.
- Notifications are persisted and refreshed on demand. They are not real-time push notifications.
