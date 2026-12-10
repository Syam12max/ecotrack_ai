# API Documentation

Local API base URL: `http://localhost:5000/api`.

Protected endpoints use the `accessToken` HttpOnly cookie set by login. Browser requests must include credentials. The backend allows the origin(s) listed in `FRONTEND_URL` and enables credentialed CORS.

Paginated list endpoints accept `page` (default 1), `pageSize` (default 20, maximum 100), `q` (maximum 100 characters), and resource-specific filters. Sorting uses `sortBy` and `order=asc|desc`; each endpoint only accepts documented sort fields. Responses have this shape:

```json
{
  "items": [],
  "page": 1,
  "pageSize": 20,
  "total": 0,
  "totalPages": 0
}
```

## Authentication and users

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/auth/login` | Public | Sign in with email and password; sets an HttpOnly cookie |
| POST | `/auth/logout` | Authenticated | Clear the session cookie |
| GET | `/auth/me` | Authenticated | Return the current user |
| GET | `/auth/users` | Admin | Search/filter/sort/paginate users |
| POST | `/auth/users` | Admin | Create a user (password must have at least 12 characters) |
| PATCH | `/auth/users/:id` | Admin | Change name, role, active state, or password |
| DELETE | `/auth/users/:id` | Admin | Delete another user; the final active Admin is protected |

User list filters: `role`, `isActive=true|false`. User sorting: `name`, `email`, `role`, `createdAt`.

## Forest management

| Method | Path | Access |
|---|---|---|
| GET | `/forests` | Admin, Forest Officer, Wildlife Officer, Forest Inspector |
| POST | `/forests` | Admin, Forest Officer |
| PATCH | `/forests/:id` | Admin, Forest Officer |
| DELETE | `/forests/:id` | Admin; rejected while wildlife or inspection records reference it |
| POST | `/forests/:id/plantations` | Admin, Forest Officer |
| PATCH | `/forests/:id/plantations/:plantationId` | Admin, Forest Officer |
| DELETE | `/forests/:id/plantations/:plantationId` | Admin |
| POST | `/forests/:id/activities` | Admin, Forest Officer |

Forest list filters: `status` (`Healthy`, `At Risk`, `Critical`). Search covers name, location, forest type, and classification. Sort fields: `name`, `location`, `areaHectares`, `status`, `createdAt`. Coordinates are `{ "latitude": number, "longitude": number }`. Boundaries are closed GeoJSON Polygon rings in `[longitude, latitude]` order.

## Wildlife management

| Method | Path | Access |
|---|---|---|
| GET | `/wildlife` | Admin, Wildlife Officer, Forest Officer |
| GET | `/wildlife/conservation-statuses` | Admin, Wildlife Officer, Forest Officer |
| POST | `/wildlife` | Admin, Wildlife Officer |
| PATCH | `/wildlife/:id` | Admin, Wildlife Officer |
| DELETE | `/wildlife/:id` | Admin |
| POST | `/wildlife/:id/reports` | Admin, Wildlife Officer |
| PATCH | `/wildlife/:id/reports/:reportId` | Admin, Wildlife Officer |
| DELETE | `/wildlife/:id/reports/:reportId` | Admin, Wildlife Officer |

Wildlife records require an existing `forestId`. `conservationStatus` is a free-form string; `/wildlife/conservation-statuses` returns the distinct non-empty values currently stored. Reports support `Sighting`, `Population`, `Conflict`, and `Incident`, with optional coordinates, population count, and resolution status. Severity may be omitted for sightings and population reports; conflict and incident reports require one of `Low`, `Moderate`, `High`, or `Critical`. Wildlife list filters: `forestId`, `conservationStatus`. Sort fields: `speciesName`, `populationEstimate`, `sightings`, `createdAt`.

## Inspections and evidence

| Method | Path | Access |
|---|---|---|
| GET | `/inspections` | Admin, Forest Officer, assigned Forest Inspector |
| POST | `/inspections` | Admin, Forest Inspector |
| PATCH | `/inspections/:id` | Admin, assigned Forest Inspector |
| DELETE | `/inspections/:id` | Admin |
| POST | `/inspections/:id/evidence` | Admin, Forest Officer, assigned Forest Inspector |
| GET | `/inspections/:id/evidence/:fileId` | Admin, Forest Officer, assigned Forest Inspector |
| DELETE | `/inspections/:id/evidence/:fileId` | Admin, assigned Forest Inspector |

Inspection filters: `status`, `incidentType`, `forestId`; search covers title, observations, findings, recommendations, and incident type. Sort fields: `title`, `scheduledAt`, `status`, `createdAt`. Evidence upload is multipart form data with a `file` field; JPEG, PNG, and WebP images are supported, up to 10 MB per image and 10 images per inspection. Files are stored in MongoDB GridFS.

## GIS

| Method | Path | Access |
|---|---|---|
| GET | `/gis/layers` | Authenticated |
| GET | `/gis/features` | Authenticated |
| POST | `/gis/features` | Authenticated application roles |
| PATCH | `/gis/features/:id` | Authenticated application roles |
| DELETE | `/gis/features/:id` | Admin |

`/gis/layers` combines stored GIS features with locations and boundaries from forest, wildlife, and inspection records. It accepts `type`, `q`, and optional `latitude`, `longitude`, and `radiusKm` (maximum 5000 km). A location search requires both coordinates. `/gis/features` is paginated and supports `type` filtering. Supported GeoJSON-like geometry:

- Point: `{ "type": "Point", "coordinates": [longitude, latitude] }`
- Polygon: `{ "type": "Polygon", "coordinates": [[[longitude, latitude], ...]] }`
- MultiPolygon: `{ "type": "MultiPolygon", "coordinates": [[[[longitude, latitude], ...]]] }`

## Dashboard

| Method | Path | Access |
|---|---|---|
| GET | `/dashboard/summary` | Authenticated |

The summary returns role-scoped counts, forest and inspection status groups, incident totals, and recent records. Forest Inspectors see only assigned inspections; Wildlife Officers do not receive inspection data.

## Errors

Responses include a `message`. Common statuses: `400` invalid input, `401` unauthenticated, `403` not permitted, `404` not found, `409` conflict, `413` upload too large, and `500` unexpected server error.
# EcoTrack AI API reference

The Express API defaults to `http://localhost:5000`. Unless marked public, routes
require `Authorization: Bearer <JWT>`. Successful responses use
`{ "success": true, "data": ... }`; errors include `success: false` and a
human-readable `message`. Mutations may include a `warning` when the primary
write succeeded but a related notification or audit write failed.

## Health

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | Express and MongoDB connectivity |
| GET | `/api/health/ai` | Public | FastAPI and YOLO inference readiness; reports `mode` as `inference`, `development`, or `unavailable` |
| GET | `/api/db-test` | Admin | MongoDB ping |

## Authentication

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public, rate-limited | Creates a Forest Officer account; submitted role values are ignored |
| POST | `/api/auth/login` | Public, rate-limited | Verifies credentials and returns a JWT and safe user profile |
| POST | `/api/auth/bootstrap` | Public, key-protected | Provisions the first administrator if no admin exists; requires `X-Bootstrap-Key` |
| GET | `/api/auth/me` | Authenticated | Returns the current safe user profile |
| PATCH | `/api/auth/me` | Authenticated | Updates name/email |
| POST | `/api/auth/change-password` | Authenticated | Verifies current password, changes password, and revokes existing sessions |
| POST | `/api/auth/logout` | Authenticated | Revokes the current token version |

Passwords must be at least 12 characters. Password hashes are generated by the
backend with bcrypt. Public registration always assigns the least-privileged
`forest_officer` role; administrator access remains restricted to bootstrap or
an existing administrator.

## Users (administrator only)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/users?search=&role=&active=` | Search/filter users |
| GET | `/api/users/:id` | Read a user profile |
| POST | `/api/users` | Create a user |
| PATCH | `/api/users/:id` | Update profile, role, or active status |
| PATCH | `/api/users/:id/password` | Set a password and revoke prior sessions |

Supported roles: `admin`, `analyst`, `forest_officer`, and `viewer`.

## Forests and incidents (GIS)

All paths below are under `/api/gis` and require authentication.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/forests` | Authenticated | List/search forests |
| GET | `/forests/:id` | Authenticated | Read forest details |
| POST | `/forests` | Admin, Analyst, Forest Officer | Create forest |
| PUT | `/forests/:id` | Admin, Analyst, Forest Officer | Update forest |
| DELETE | `/forests/:id` | Admin | Delete only when no incident or AI history references it |
| GET | `/incidents` | Authenticated | List/filter incidents |
| GET | `/incidents/:id` | Authenticated | Read incident details |
| POST | `/incidents` | Admin, Analyst, Forest Officer | Create incident |
| PUT | `/incidents/:id` | Admin, Analyst, Forest Officer | Update incident |
| PATCH | `/incidents/:id/status` | Admin, Analyst, Forest Officer | Update incident status |
| DELETE | `/incidents/:id` | Admin | Delete only when no AI history references it |

Forest boundaries are validated GeoJSON Polygon or MultiPolygon values. GIS
markers use stored coordinates or stored boundary geometry only.

## AI

All paths below are under `/api/ai` and require authentication.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/analyze` | Authenticated | Multipart image inference and persistence |
| GET | `/predictions?category=&search=&from=&to=` | Authenticated | Search prediction history |
| GET | `/predictions/:id` | Authenticated | Read a prediction |
| DELETE | `/predictions/:id` | Admin, Analyst | Delete prediction and linked analysis |
| GET | `/analyses?category=&reviewStatus=&search=&from=&to=` | Authenticated | Search reviewable analysis history |
| GET | `/analyses/:id` | Authenticated | Read analysis details |
| PATCH | `/analyses/:id/review` | Admin, Analyst | Set review state and notes |
| DELETE | `/analyses/:id` | Admin, Analyst | Delete analysis and linked prediction |

`POST /analyze` accepts `image` (JPG/PNG, at most 10 MB), and optional
`incident_id`, `forest_id`, `latitude`, and `longitude`. It returns 503 when
FastAPI or trained model weights are unavailable; no synthetic inference is
returned. Uploaded image bytes are streamed to the AI service and temporary
files are deleted. No image object-storage provider is configured, so
`imageUrl` remains `null` unless a future storage adapter is added.

## Notifications, audit activity, and reports

All paths below require authentication.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/notifications?unread=true|false` | Authenticated | List recipient notifications; admins can list all |
| POST | `/api/notifications` | Admin, Analyst | Create a notification |
| GET | `/api/notifications/:id` | Authenticated | Read a notification |
| PUT | `/api/notifications/:id/read` | Authenticated | Mark a notification read within recipient scope |
| PATCH | `/api/notifications/:id` | Authenticated | Update read state or, for admins/analysts, notification content |
| DELETE | `/api/notifications/:id` | Authenticated | Delete within recipient scope |
| GET | `/api/audit-logs?unread=true|false&limit=` | Authenticated | List own activity; admins can list all |
| PATCH | `/api/audit-logs/:id/read` | Authenticated | Mark an event read within user scope |
| GET | `/api/reports?reportType=&status=` | Authenticated | List report metadata |
| POST | `/api/reports` | Authenticated | Save report metadata |
| GET | `/api/reports/:id` | Authenticated | Read report metadata |
| PATCH | `/api/reports/:id` | Authenticated | Update report metadata |
| DELETE | `/api/reports/:id` | Authenticated | Delete report metadata |

Report metadata is persisted; CSV/PDF file generation is performed by the
frontend. Notification refresh is polling/manual refresh, not a real-time push
transport.
