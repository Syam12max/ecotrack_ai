
import React, { useEffect, useState } from "react";
import { Layers, ChevronDown, ChevronUp } from "lucide-react";
import { Link } from "react-router-dom";
import ForestMap from "../../components/maps/ForestMap";
import MapFilters from "../../components/maps/MapFilters";
import { getForests, getIncidents } from "../../services/gisService";
import { getPredictions } from "../../services/aiService";
import { getRecordCoordinates } from "../../components/maps/mapUtils";

function getRecords(response) {
  const records = response?.data ?? response;
  return Array.isArray(records) ? records : [];
}

function GISDashboard() {
  const [forests, setForests] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [category, setCategory] = useState("all");
  const [basemap, setBasemap] = useState("streets");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  // GIS layer visibility
  const [showLayerControls, setShowLayerControls] = useState(false);
  const [showForests, setShowForests] = useState(true);
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);
  const [showPredictions, setShowPredictions] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError("");

    Promise.all([
      getForests(controller.signal),
      getIncidents(category, controller.signal),
      getPredictions({}, controller.signal)
    ])
      .then(([forestResponse, incidentResponse, predictionResponse]) => {
        setForests(getRecords(forestResponse));
        setIncidents(getRecords(incidentResponse));
        setPredictions(getRecords(predictionResponse));
      })
      .catch(requestError => {
        if (controller.signal.aborted) return;

        setError(
          requestError.response?.data?.message ||
          "GIS records could not be loaded. Confirm the API and database connection."
        );

        setForests([]);
        setIncidents([]);
        setPredictions([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [category, retry]);

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Geospatial operations</div>
          <h1>Forest monitoring map</h1>
          <p>
            Locations and boundaries are displayed only when present
            in database records.
          </p>
        </div>

        <div className="gis-heading-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setShowLayerControls(value => !value)}
            aria-expanded={showLayerControls}
            aria-controls="gis-layer-controls"
          >
            <Layers size={15} />
            GIS Layers
            {showLayerControls ? (
              <ChevronUp size={15} />
            ) : (
              <ChevronDown size={15} />
            )}
          </button>

          <Link className="secondary-btn" to="/forests">
            Forest registry
          </Link>
        </div>
      </div>

      {showLayerControls && (
        <div
          id="gis-layer-controls"
          className="content-card"
          style={{
            padding: "16px",
            marginBottom: "16px"
          }}
        >
          <h3 style={{ marginTop: 0 }}>Map layer visibility</h3>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "18px"
            }}
          >
            <label>
              <input
                type="checkbox"
                checked={showForests}
                onChange={event => setShowForests(event.target.checked)}
              />
              {" "}Forest markers
            </label>

            <label>
              <input
                type="checkbox"
                checked={showBoundaries}
                onChange={event => setShowBoundaries(event.target.checked)}
              />
              {" "}Forest boundaries
            </label>

            <label>
              <input
                type="checkbox"
                checked={showIncidents}
                onChange={event => setShowIncidents(event.target.checked)}
              />
              {" "}Incident markers
            </label>

            <label>
              <input
                type="checkbox"
                checked={showPredictions}
                onChange={event => setShowPredictions(event.target.checked)}
              />
              {" "}AI prediction markers
            </label>
          </div>
        </div>
      )}

      <div className="map-filters">
        <MapFilters
          category={category}
          setCategory={setCategory}
        />

        <label htmlFor="basemap">Basemap</label>

        <select
          id="basemap"
          value={basemap}
          onChange={event => setBasemap(event.target.value)}
        >
          <option value="streets">Street map</option>
          <option value="satellite">Satellite imagery</option>
        </select>
      </div>

      {error && (
        <div className="connection-warning" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="loading-state" role="status">
          Loading forest and incident locations...
        </div>
      ) : error ? (
        <div className="connection-warning">
          <strong>Map data unavailable</strong>

          <button
            type="button"
            className="secondary-btn"
            onClick={() => setRetry(value => value + 1)}
          >
            Retry connection
          </button>
        </div>
      ) : (
        <>
          <div className="content-card map-frame">
            <ForestMap
              forests={forests}
              incidents={incidents}
              predictions={predictions}
              basemap={basemap}
              showForests={showForests}
              showBoundaries={showBoundaries}
              showIncidents={showIncidents}
              showPredictions={showPredictions}
            />
          </div>

          <div className="map-summary">
            <span>
              Forest records <strong>{forests.length}</strong>
            </span>

            <span>
              Incidents in selected filter <strong>{incidents.length}</strong>
            </span>

            <span>
              Georeferenced AI predictions{" "}
              <strong>
                {predictions.filter(item =>
                  getRecordCoordinates(item)
                ).length}
              </strong>
            </span>
          </div>
        </>
      )}
    </section>
  );
}

export default GISDashboard;

