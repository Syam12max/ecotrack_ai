
import React, { useEffect, useMemo } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";

import IncidentMarkers from "./IncidentMarkers";
import ForestMarkers from "./ForestMarkers";
import ForestBoundaries from "./ForestBoundaries";
import PredictionMarkers from "./PredictionMarkers";

import {
  getGeometryCoordinates,
  getRecordCoordinates
} from "./mapUtils";

import "leaflet/dist/leaflet.css";

const BASEMAPS = {
  streets: {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    url:
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
  },

  satellite: {
    attribution: "Tiles &copy; Esri",
    url:
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
  }
};

function FitAvailableLocations({ points }) {
  const map = useMap();

  useEffect(() => {
    if (points.length > 1) {
      map.fitBounds(points, {
        padding: [28, 28],
        maxZoom: 12
      });
    } else if (points.length === 1) {
      map.setView(points[0], 9);
    }
  }, [map, points]);

  return null;
}

function ForestMap({
  forests = [],
  incidents = [],
  predictions = [],
  basemap = "streets",

  showForests = true,
  showBoundaries = true,
  showIncidents = true,
  showPredictions = true
}) {
  const mapPoints = useMemo(() => {
    const recordPoints = [
      ...(showForests ? forests : []),
      ...(showIncidents ? incidents : []),
      ...(showPredictions ? predictions : [])
    ]
      .map(getRecordCoordinates)
      .filter(Boolean);

    const boundaryPoints = showBoundaries
      ? forests.flatMap(forest =>
          getGeometryCoordinates(
            forest.boundary || forest.geometry
          )
        )
      : [];

    return [...recordPoints, ...boundaryPoints];
  }, [
    forests,
    incidents,
    predictions,
    showForests,
    showBoundaries,
    showIncidents,
    showPredictions
  ]);

  if (!mapPoints.length) {
    return (
      <div className="empty-state map-empty">
        No locations are available for the selected map layers.
        Enable a layer or check the database coordinates.
      </div>
    );
  }

  const tileLayer =
    BASEMAPS[basemap] || BASEMAPS.streets;

  return (
    <MapContainer
      center={mapPoints[0]}
      zoom={9}
      scrollWheelZoom
      className="forest-map"
    >
      <TileLayer
        attribution={tileLayer.attribution}
        url={tileLayer.url}
      />

      <FitAvailableLocations points={mapPoints} />

      {showBoundaries && (
        <ForestBoundaries forests={forests} />
      )}

      {showForests && (
        <ForestMarkers forests={forests} />
      )}

      {showIncidents && (
        <IncidentMarkers incidents={incidents} />
      )}

      {showPredictions && (
        <PredictionMarkers predictions={predictions} />
      )}
    </MapContainer>
  );
}

export default ForestMap;
