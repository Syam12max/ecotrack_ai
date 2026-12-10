# Database Documentation

## MongoDB

EcoTrack uses MongoDB with Mongoose. Set `MONGODB_URI` in `backend/.env`.

Example local URI:

```text
mongodb://127.0.0.1:27017/ecotrack
```

Use a separate database for development, test, staging, and production.

## Models

- `User`: name, email, bcrypt password, role, active status
- `ForestRecord`: name, location, area, forest type/classification, status, description, coordinates, polygon boundary, plantations, activity history, creator
- `WildlifeRecord`: species, conservation status, population, habitat, sightings, coordinates, `forestId`, sighting/population/conflict/incident reports, creator
- `Inspection`: title, `forestId`, assigned `inspector`, schedule, status, observations, findings, recommendations, incident details, evidence metadata
- `GISFeature`: name, feature type, GeoJSON-like geometry, properties

Inspection evidence image content is stored in the `inspectionEvidence` GridFS bucket in the same MongoDB database. Inspection documents contain file metadata and references; deleting an inspection through the API also removes its associated GridFS files.

## Relationships

- `WildlifeRecord.forestId` references `ForestRecord`
- `Inspection.forestId` references `ForestRecord`
- `Inspection.inspector` references `User`
- `ForestRecord.createdBy` references `User`
- `WildlifeRecord.createdBy` references `User`
- Forest activities, wildlife reports, and inspection evidence retain their reporting/uploading user references where available.

The relationship fields are required or indexed where specified. The application must validate referenced IDs before producing production GIS or report records.

## Indexes

Forest: name and status. Wildlife: forestId and speciesName. Inspection: forestId and inspector/status. GIS: type and name. User: unique email.

Review indexes in production using:

```powershell
mongosh "$env:MONGODB_URI" --eval "db.getCollectionNames().forEach(c => print(c, JSON.stringify(db[c].getIndexes())))"
```

## Backup

MongoDB database tools must be installed. Use the database name and credentials from `MONGODB_URI`.

Create a backup:

```powershell
mongodump --uri="$env:MONGODB_URI" --gzip --archive="ecotrack-$(Get-Date -Format yyyyMMdd-HHmmss).archive.gz"
```

Restore:

```powershell
mongorestore --uri="$env:MONGODB_URI" --gzip --archive="ecotrack-backup.archive.gz" --drop
```

Do not use `--drop` for an existing production database unless the restore is intentional and a verified backup already exists. Test restore procedures in staging before production use.
