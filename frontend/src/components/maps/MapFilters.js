
import React from "react";

function MapFilters({ category, setCategory }) {
  return (
    <div className="map-filters">
      <label>Filter incidents:</label>

      <select
        value={category}
        onChange={event => setCategory(event.target.value)}
      >
        <option value="all">All Incidents</option>
        <option value="fire">Forest Fire</option>
        <option value="deforestation">Deforestation</option>
        <option value="illegal_logging">Illegal Logging</option>
        <option value="forest_damage">Forest Damage</option>
        <option value="wildlife">Wildlife</option>
        <option value="other">Other Threats</option>
      </select>
    </div>
  );
}

export default MapFilters;
