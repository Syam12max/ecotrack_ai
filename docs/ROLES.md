# Role and Permission Matrix

| Capability | Admin | Forest Officer | Wildlife Officer | Forest Inspector |
|---|---:|---:|---:|---:|
| Dashboard | View | View | View | View |
| User management | Create/view/update/delete | Denied | Denied | Denied |
| Forest read | Create/view/update/delete | Create/view/update | View | View |
| Wildlife read/write | Full CRUD | View only | Create/view/update | Denied |
| Inspection read | View all | View all | Denied | View assigned |
| Inspection create/update | Yes | Denied | Denied | Assigned records |
| Inspection delete | Yes | Denied | Denied | Denied |
| GIS map and feature read | Yes | Yes | Yes | Yes |
| GIS feature create/update | Yes | Yes | Yes | Yes |
| GIS feature delete | Yes | Denied | Denied | Denied |

Wildlife Officers can create and manage wildlife sighting, population, conflict, and incident reports. Forest Officers can view all inspections and upload evidence, but cannot edit or delete inspection records. Inspectors can create inspections and manage records and evidence assigned to them. Only Admins can assign inspectors or remove inspection records.

Delete operations for forests, wildlife, and inspections are reserved for Admin.

Frontend route checks improve navigation but are not security boundaries. Every protected backend endpoint applies authentication and server-side role authorization.
