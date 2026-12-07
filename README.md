# EcoTrack Forest Management System

EcoTrack is a React and Express/MongoDB application for forest records, wildlife records, inspections, role-based administration, and Leaflet/OpenStreetMap GIS data.

## Technology

- Frontend: React 19, React Router 6, Leaflet, React Leaflet, Create React App
- Backend: Node.js, Express 5, CommonJS
- Database: MongoDB with Mongoose
- Authentication: bcrypt password hashing and JWT stored in an HttpOnly cookie

## Repository Layout

```text
frontend/
  src/
    App.js                    # Route tree and application providers
    components/
      layout/
        AppLayout.js          # Parent shell
        Sidebar.js            # Layout child
        UserToolbar.js        # Layout child
      routing/
        ProtectedRoute.js
    context/
      AuthContext.js
    features/
      forests/
        ForestManagement.js   # Parent page: data and actions
        components/
          ForestForm.js       # Child form
          ForestTable.js      # Child table
      wildlife/
        WildlifeManagement.js
        components/
          WildlifeForm.js
          WildlifeTable.js
      inspections/
        Inspections.js
        components/
          InspectionForm.js
          InspectionTable.js
    pages/
      Dashboard.js
      GISMap.js
      Login.js
      UserManagement.js
    services/
      api.js
  e2e/
backend/
  config/
  middleware/
  models/
  routes/
  scripts/
  test/
docs/
```

Feature page components own data loading and module actions; their `components/` children focus on rendering forms and tables. Shared layout components are grouped under `components/layout`.

## Local Development

Backend:

```powershell
cd backend
Copy-Item .env.example .env
npm install
# Edit .env locally: configure MongoDB and JWT_SECRET, and set your chosen
# ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD (at least 12 characters).
npm run seed:admin
npm start
```

The admin seed only creates an account when the database has no users. If any
users already exist, it exits without creating or changing an account/password.
Keep `.env` private and do not commit or share it.

Frontend:

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm start
```

Open `http://localhost:3000`. The API runs at `http://localhost:5000/api`.

## Validation

```powershell
cd backend
npm test

cd ../frontend
npm test -- --watchAll=false
npm run build
```

The current Playwright suite is not safe to run against an existing database: it uses fixed test accounts and includes broad record deletion. Run it only after configuring a separate, disposable MongoDB database and reviewing its cleanup behavior.

## Documentation

- [API documentation](docs/API.md)
- [Database documentation](docs/DATABASE.md)
- [Role and permission matrix](docs/ROLES.md)
- [Production deployment guide](docs/DEPLOYMENT.md)
