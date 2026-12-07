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
