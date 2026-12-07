# MongoDB collections

The backend connects to the database selected by `MONGODB_URI` and does not
replace existing user, forest, or incident records. Mongoose models declare
required fields, validation, timestamps, ObjectId references, and indexes.
Indexes are initialized before Express starts accepting requests.

| Collection | Model | Persistent content |
| --- | --- | --- |
| `users` | `User` | Unique normalized email, bcrypt password hash, role, active state, token version |
| `forests` | `Forest` | Forest type, district, area, optional health/risk, coordinates, GeoJSON boundary |
| `incidents` | `Incident` | Category, severity, status, description, forest/user references, location, report time |
| `ai_predictions` | `Prediction` | Actual successful model output, object labels/boxes, confidence, model/status, incident/forest/user references, optional image URL and coordinates |
| `aianalyses` | `AIAnalysis` | Reviewable AI analysis and review history |
| `notifications` | `Notification` | Recipient, creator, type, message, severity, read state, related record |
| `audit_logs` | `AuditLog` | User, action, description, optional related incident/record, read state, timestamps |
| `reports` | `Report` | Report type/format, filters, count, status, creator, generated timestamp |

## Prediction collection compatibility

Earlier project versions stored prediction documents in `predictions`. On
startup, the backend copies any legacy documents to `ai_predictions` in bounded
batches using `_id` upserts. Existing destination records are not overwritten,
and the legacy collection is retained rather than dropped. The API reads and
writes `ai_predictions` after this migration.

## Indexes and persistence behavior

- Users: unique email, partial unique bootstrap-admin marker, role/active.
- Forests: name, district/risk, forest type.
- Incidents: report date, status/severity, forest, category/date.
- Predictions: detection/date, submitter/date, analysis, forest, incident.
- Analyses: submitter/date, detection/date, forest/date, incident, review/date.
- Notifications: recipient/read/date and related model/ID.
- Audit logs: user/date, incident/date, read/date.
- Reports: creator/date and type/status/date.

Collections are created by MongoDB as documents are inserted (index
initialization may also create the corresponding collection). A successful
backend health check confirms the configured database connection, not the
presence of any particular operational records.

## Image storage

The current upload pipeline temporarily streams the submitted image to FastAPI
for inference, removes its temporary file, and stores prediction metadata only.
There is no configured object store or durable image URL; therefore no
fabricated URL or image record is saved.
