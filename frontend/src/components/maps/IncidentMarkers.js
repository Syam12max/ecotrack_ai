
import React from "react";
import { Marker, Popup } from "react-leaflet";
import { Link } from "react-router-dom";
import { getRecordCoordinates } from "./mapUtils";

function IncidentMarkers({ incidents }) {
  return (
    <>
      {incidents.map(item => {
        const position = getRecordCoordinates(item);
        if (!position) return null;

        return (
          <Marker
            key={item._id || `${position[0]}-${position[1]}`}
            position={position}
          >
            <Popup>
              <h3>{item.category || item.type || "Forest Incident"}</h3>
              {item._id && <p>ID: {item._id}</p>}
              <p>Status: {item.status || "Not reported"}</p>
              {item.severity && <p>Severity: {item.severity}</p>}
              {item.locationName && <p>Location: {item.locationName}</p>}
              {item.description && <p>{item.description}</p>}
              {(item.reportedAt || item.createdAt) && (
                <p>Reported: {new Date(item.reportedAt || item.createdAt).toLocaleString()}</p>
              )}
              <p>Coordinates: {position[0]}, {position[1]}</p>
              <Link to="/incidents">Open incident management</Link>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}

export default IncidentMarkers;
