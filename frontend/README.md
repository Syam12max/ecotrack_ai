# EcoTrack AI

EcoTrack AI is a React forest-intelligence workspace backed by Express, MongoDB, and a FastAPI YOLO service. The UI does not seed forests, incidents, analysis results, or map coordinates. Read-only users see real stored records; create/edit actions require an authenticated role.

## Requirements

- Node.js 22 or newer
- MongoDB
- Python and the packages in `backend/ai-service/requirements.txt`
- A compatible YOLO weights file; model weights are not included

## Configure and run

### Backend

Configure `backend/.env`. If that file already exists, merge the settings below into it instead of overwriting it:

```text
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/ecotrack_ai
CLIENT_URL=http://localhost:3000,http://localhost:3050
AI_SERVICE_URL=http://127.0.0.1:8000
JWT_SECRET=<at-least-32-random-characters>
ADMIN_BOOTSTRAP_KEY=<a-different-at-least-32-character-random-key>
```

Generate two different secrets in PowerShell with:

```powershell
node -p "require('crypto').randomBytes(32).toString('base64url')"
```

Start the API:

```powershell
Set-Location backend
npm start
```

The backend listens on port `5000` by default. `GET /api/health` reports MongoDB status, and `GET /api/health/ai` reports whether the FastAPI model is ready.

The login page is sign-in only; first-administrator setup credentials are not exposed in the browser. On a fresh database, provision the first administrator through trusted backend-side tooling using `POST /api/auth/bootstrap` and the `ADMIN_BOOTSTRAP_KEY` environment value. The endpoint only accepts the first account. Remove `ADMIN_BOOTSTRAP_KEY` from the backend environment after setup. Admins can then create viewer, analyst, and admin accounts in User Management.

New passwords are stored as salted bcrypt hashes. Existing scrypt hashes remain valid during migration and are upgraded after the account next signs in successfully. Bearer tokens are signed using `JWT_SECRET`, expire after eight hours, and are invalidated on logout, password changes, password resets, and account deactivation. The backend does not have a default JWT secret or default login.

### AI service

The repository root includes the generic `yolo26n.pt` checkpoint. `backend/ai-service/.env.example` selects it with `MODEL_PROFILE=generic`; this model reports its real object classes but is not a custom forest-fire or deforestation detector. For a forest-trained checkpoint, set its path in `YOLO_MODEL_PATH` and set `MODEL_PROFILE=forest`. Install the listed requirements if they are missing, then run:

```powershell
Set-Location backend\ai-service
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The model must load for `http://127.0.0.1:8000/health` to report ready. Without valid weights, image analysis returns an explicit service-unavailable error; no detection is fabricated.

### Frontend

The frontend defaults to `http://localhost:5000/api`. Override this with `REACT_APP_API_URL` in `frontend/.env` if needed:

```text
REACT_APP_API_URL=http://localhost:5000/api
```

Start the React application:

```powershell
Set-Location frontend
npm start
```

All workspace routes except `/login` require a session. The role-guarded User Management page requires an administrator. The notification popover fetches current high-severity incidents on demand; it is not real-time.

## API surface

- Authentication: `POST /api/auth/bootstrap`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET/PATCH /api/auth/me`, `POST /api/auth/change-password`
- Users (administrator): `GET/POST /api/users`, `GET/PATCH /api/users/:id`, `PATCH /api/users/:id/password`
- Forests (authenticated; create/edit admin or analyst; delete admin): `GET /api/gis/forests`, `GET /api/gis/forests/:id`, `POST /api/gis/forests`, `PUT/DELETE /api/gis/forests/:id`
- Incidents (authenticated; create/edit/status admin or analyst; delete admin): `GET /api/gis/incidents`, `GET /api/gis/incidents/:id`, `POST /api/gis/incidents`, `PUT/DELETE /api/gis/incidents/:id`, `PATCH /api/gis/incidents/:id/status`
- AI history: `GET /api/ai/predictions`, `GET /api/ai/predictions/:id`, `DELETE /api/ai/predictions/:id`
- AI analysis records: `GET /api/ai/analyses`, `GET /api/ai/analyses/:id`, `PATCH /api/ai/analyses/:id/review`, `DELETE /api/ai/analyses/:id`
- Image analysis: `POST /api/ai/analyze` with multipart field `image`; optional `forest_id`, `incident_id`, `latitude`, `longitude`
- Reports: `GET/POST /api/reports`, `GET/PATCH/DELETE /api/reports/:id`
- Notifications: `GET/POST /api/notifications`, `GET/PATCH/DELETE /api/notifications/:id`
- Health: `GET /api/health`, `GET /api/health/ai`

Forest, incident, and prediction records use the existing MongoDB collections. No test accounts or forest coordinates are seeded.

## Reporting

Reports are filtered from stored forest, incident, or AI records. **Export for Excel** downloads UTF-8 CSV files that Excel can open. **Export PDF / Print** opens the browser print dialog, where the user can choose Save as PDF. Neither export invents missing values.

## Validation

Run frontend tests and build from `frontend`, and all backend tests from `backend`:

```powershell
Set-Location frontend
npm test -- --watchAll=false
npm run build
.\node_modules\.bin\eslint.cmd src --no-cache

Set-Location ..\backend
npm test
```
