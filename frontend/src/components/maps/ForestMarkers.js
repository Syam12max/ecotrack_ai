import React from "react";
import { Marker, Popup } from "react-leaflet";
import { Link } from "react-router-dom";
import { getRecordCoordinates } from "./mapUtils";

function ForestMarkers({ forests }) {
  return forests.map(forest => {
    const position = getRecordCoordinates(forest);
    if (!position) return null;

    return (
      <Marker key={forest._id || `${position[0]}-${position[1]}`} position={position}>
        <Popup>
          <h3>{forest.name || forest.forestName || "Forest area"}</h3>
          {forest.district && <p>District: {forest.district}</p>}
          {forest.areaHectares != null && <p>Area: {forest.areaHectares} ha</p>}
          {(forest.healthStatus || forest.healthScore != null) && (
            <p>Health: {forest.healthStatus || `${forest.healthScore}%`}</p>
          )}
          {(forest.riskLevel || forest.riskStatus) && (
            <p>Risk: {forest.riskLevel || forest.riskStatus}</p>
          )}
          <p>Coordinates: {position[0]}, {position[1]}</p>
          <Link to="/forests">Open forest registry</Link>
        </Popup>
      </Marker>
    );
  });
}

export default ForestMarkers;
