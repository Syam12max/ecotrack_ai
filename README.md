# EcoTrack AI

EcoTrack AI is an existing forest-monitoring application with a React workspace, Express/Mongoose API, MongoDB persistence, and a FastAPI/YOLO image-analysis service. The UI reads operational data from APIs; it does not fabricate forest locations, incidents, or model detections.

## Run locally

Prerequisites: Node.js, MongoDB, and Python. The repository includes `yolo26n.pt`, a generic object-detection model; custom forest-fire or deforestation weights are not included.

1. Copy the environment examples to local `.env` files and replace placeholders with local secrets and paths:
   - `backend/.env.example` → `backend/.env`
   - `backend/ai-service/.env.example` → `backend/ai-service/.env`
   - `frontend/.env.example` → `frontend/.env`
   Merge these settings into any existing files; do not overwrite existing credentials.
2. In a PowerShell terminal, start the API:
   ```powershell
   Set-Location backend
   npm start
   ```
3. In a second terminal, start FastAPI. The example configuration uses the root `yolo26n.pt` checkpoint; it can also be selected automatically if `YOLO_MODEL_PATH` is unset:
   ```powershell
   Set-Location backend\ai-service
   python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
   Install `backend/ai-service/requirements.txt` in the selected Python environment first if its packages are missing. `MODEL_PROFILE=generic` reports the actual classes learned by `yolo26n.pt`; it does not claim custom fire or deforestation detection. For forest categories, provide a forest-trained checkpoint and set `MODEL_PROFILE=forest`.
4. In a third terminal, start the UI:
   ```powershell
   Set-Location frontend
   npm start
   ```

The backend defaults to `AI_SERVICE_URL=http://127.0.0.1:8000`, matching the Python service bind address. Check `http://localhost:5000/api/health` for MongoDB connectivity and `http://localhost:5000/api/health/ai` for model readiness and profile before uploading an image.

The backend waits for MongoDB, the legacy prediction migration, and index initialization before listening. Public registration creates Forest Officer accounts only. On a fresh database, provision the first administrator through trusted backend-side tooling using `POST /api/auth/bootstrap` and `ADMIN_BOOTSTRAP_KEY`; bootstrap remains available until an administrator exists, even if Forest Officer accounts have already registered. This key is never entered in the browser. Remove the key from the backend environment after setup. Admins can add further user accounts.

## Modules

The authenticated workspace includes the dashboard, forest registry, GIS map, AI image analysis/history, incident management, predictions, analytics, reports, user management, and account settings. User Management is restricted to administrators. Forest and incident forms persist actual records. Maps show stored coordinates and GeoJSON boundaries only. AI results are saved only after the configured model service returns a successful inference response.

## Data and service status

MongoDB stores users, forests, incidents, AI analyses, predictions, report metadata, notifications, and audit events. New password hashes use bcrypt; existing scrypt hashes are upgraded on successful login. `GET /api/health` reports database connectivity. `GET /api/health/ai` reports model readiness and development mode; `modelAvailable: false` means uploads cannot be analyzed. The FastAPI health endpoint reports development mode when trained weights are missing.

GIS basemaps require network access to public tile providers. No test accounts, production secrets, custom forest model checkpoints, or sample forest records are included.

## Validation and demo guide

- [Interview demo runbook](docs/INTERVIEW_DEMO.md)
- [Project test report](docs/TEST_REPORT.md)
- [Integration audit](docs/INTEGRATION_AUDIT.md)
- [API reference](docs/API.md)
- [Database collections](docs/DATABASE_COLLECTIONS.md)
- Detailed API/configuration notes: [frontend/README.md](frontend/README.md)

Run `npm test -- --watchAll=false` and `npm run build` in `frontend`, and `npm test` in `backend`.
