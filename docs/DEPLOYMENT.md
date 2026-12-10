# Production Deployment Guide

This guide does not deploy automatically.

## Prerequisites

- Node.js 20 or newer
- npm
- MongoDB Atlas or a production MongoDB instance
- TLS/HTTPS for the frontend and API
- A process manager or container platform

## 1. Configure Secrets

Never commit `.env` files or real credentials.

Backend variables:

```text
PORT=5000
MONGODB_URI=mongodb+srv://...
JWT_SECRET=<at-least-32-random-characters>
JWT_EXPIRES_IN=8h
NODE_ENV=production
FRONTEND_URL=https://your-frontend.example.com
COOKIE_SAMESITE=none
```

Generate a JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Use `COOKIE_SAMESITE=lax` only if frontend and API share a suitable same-site HTTPS context. Use `none` for cross-site HTTPS frontend/API separation. The API must use HTTPS for `Secure` cookies.

Frontend variables:

```text
REACT_APP_API_URL=https://api.example.com/api
```

Build environment variables must be configured before running the frontend build.

## 2. Backend

```powershell
cd backend
npm ci
npm test
$env:NODE_ENV="production"
npm start
```

For one-time initial Admin creation:

```powershell
npm run seed:admin
```

The seed script refuses to run if users already exist. Change seed credentials through environment variables and remove those variables after initial setup.

## 3. Frontend

```powershell
cd frontend
npm ci
npm run build
npm test -- --watchAll=false
```

Deploy the contents of `frontend/build` to a static host with an SPA fallback to `index.html`.

## 4. Reverse Proxy

- Terminate TLS at the reverse proxy/load balancer.
- Proxy `/api` to the Node.js backend.
- Set `FRONTEND_URL` to the exact deployed frontend origin.
- Support multiple origins with comma-separated values in `FRONTEND_URL` only where required.
- Send `Cross-Origin-Resource-Policy` or proxy headers according to hosting requirements.

## 5. MongoDB

- Require authentication and TLS.
- Restrict network access to application hosts.
- Configure automated backups and restore tests.
- Use separate databases and credentials for each environment.

See [Database documentation](DATABASE.md).

## 6. GIS

Leaflet loads OpenStreetMap tiles at:

```text
https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png
```

The map must retain the `© OpenStreetMap contributors` attribution and comply with OpenStreetMap tile usage policies. Point coordinates use `[longitude, latitude]`; polygons use GeoJSON coordinate rings.

OpenStreetMap remains the default and fallback. Satellite, terrain, and hybrid use these built-in public tile sources:

```text
Satellite imagery:
https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}

Terrain:
https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png

Hybrid imagery:
https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}

Hybrid transparent roads, boundaries, and place reference:
https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Reference_Overlay/MapServer/tile/{z}/{y}/{x}
```

Esri's World Imagery and World Reference Overlay services are public tile services; the service metadata and sample tiles are accessible without an API key. Esri's item terms specify the Esri Master License Agreement and prohibit exporting/caching these tiles for offline use. Preserve the service attributions shown in the GIS map and review the [Esri terms](https://goto.arcgis.com/termsofuse/viewtermsofuse) before production use.

OpenTopoMap documents the raster endpoint and requires the visible attribution `Map data: © OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap (CC-BY-SA)`. Its map is licensed CC-BY-SA 3.0; its operator asks applications not to overload the tile servers and does not guarantee availability. See [OpenTopoMap usage and licensing](https://opentopomap.org/about).

The proposed Esri `World_Boundaries_and_Places` service was not selected for Hybrid: its metadata does not list roads and marks it for retirement in December 2029. The selected transparent `World_Reference_Overlay` includes administrative boundaries, cities, highways, and roads, but its service metadata says it is in mature support, is no longer updated, and has global coverage only to about 1:1,000,000 scale. Hybrid reference detail can therefore be limited when zoomed in; evaluate a supported replacement before relying on high-zoom labels long term.

The GIS page's Admin-only provider editor saves public URL/attribution overrides in that browser's local storage; it does not change settings for other users. For deployment-wide values, set the `REACT_APP_GIS_SATELLITE_*`, `REACT_APP_GIS_TERRAIN_*`, and `REACT_APP_GIS_HYBRID_*` variables in `frontend/.env` using the examples in `frontend/.env.example`. `REACT_APP_GIS_HYBRID_OVERLAY_TILE_URL` and `REACT_APP_GIS_HYBRID_OVERLAY_ATTRIBUTION` configure the transparent Hybrid reference layer. Frontend environment changes require restarting the development server and rebuilding the production bundle. CRA embeds these values in public frontend code: use HTTPS public tile URLs only, never private API keys or secrets. Runtime configuration rejects missing/invalid templates, query parameters, and HTML attribution. A tile error is reported as potentially temporary; the current layer remains selected and OpenStreetMap is one click away.

GIS features support validated Point, Polygon, and MultiPolygon geometry. Derived forest boundaries retain their original Polygon data and are not rewritten.

## 7. Production Verification

Before accepting traffic:

```powershell
curl.exe https://api.example.com/api/health
cd backend
npm test
cd ../frontend
npm run build
npx playwright test
```

Verify:

- HTTPS cookie and CORS behavior
- Login/logout
- All four roles
- CRUD authorization
- MongoDB persistence
- GIS tiles and attribution
- SPA routes and mobile layout
