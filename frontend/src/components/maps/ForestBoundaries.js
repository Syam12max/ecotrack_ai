
import React from "react";
import { GeoJSON } from "react-leaflet";

function ForestBoundaries({ forests }) {
  return (
    <>
      {forests.map(forest => {
        const boundary = forest.boundary || forest.geometry;

        if (!boundary) return null;

        const feature = boundary.type === "Feature" || boundary.type === "FeatureCollection"
          ? boundary
          : {
            type: "Feature",
            properties: { name: forest.name || forest.forestName },
            geometry: boundary
          };

        return (
          <GeoJSON
            key={forest._id}
            data={feature}
            style={{
              color: "#167344",
              weight: 2,
              fillOpacity: 0.2
            }}
          />
        );
      })}
    </>
  );
}

export default ForestBoundaries;
