import React from "react";
import { CircleMarker, Popup } from "react-leaflet";
import { Link } from "react-router-dom";
import { getRecordCoordinates } from "./mapUtils";

function PredictionMarkers({ predictions }) {
  return predictions.map(prediction => {
    const position = getRecordCoordinates(prediction);
    if (!position) return null;

    return (
      <CircleMarker
        key={prediction._id || `${position[0]}-${position[1]}`}
        center={position}
        radius={7}
        pathOptions={{ color: "#b69cff", fillColor: "#8066d8", fillOpacity: 0.9 }}
      >
        <Popup>
          <h3>{prediction.detectionType || "AI prediction"}</h3>
          {prediction.confidence != null && (
            <p>Confidence: {(Number(prediction.confidence) * 100).toFixed(1)}%</p>
          )}
          <p>Model: {prediction.modelName || "Not reported"}</p>
          <p>Status: {prediction.analysisStatus || "Not reported"}</p>
          <p>Coordinates: {position[0]}, {position[1]}</p>
          <Link to="/predictions">Open AI predictions</Link>
        </Popup>
      </CircleMarker>
    );
  });
}

export default PredictionMarkers;
