import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PredictionTable from "../../components/ai/PredictionTable";
import {
  deletePrediction,
  getPredictions
} from "../../services/aiService";
import { getStoredUser } from "../../services/authService";

function downloadJson(record) {
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ecotrack-analysis-${record._id || "result"}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function PredictionHistory({ mode = "history" }) {
  const [predictions, setPredictions] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const user = getStoredUser() || {};
  const canDelete = ["admin", "analyst"].includes(user.role);
  const isHistory = mode === "history";

  const loadPredictions = useCallback(async signal => {
    setLoading(true);
    setError("");
    try {
      const records = await getPredictions({
        search: search.trim() || undefined,
        category,
        from: startDate || undefined,
        to: endDate || undefined
      }, signal);
      setPredictions(Array.isArray(records) ? records : []);
    } catch (requestError) {
      if (signal.aborted) return;
      setPredictions([]);
      setError(
        requestError.response?.data?.message ||
        "AI prediction records could not be loaded."
      );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [category, endDate, search, startDate]);

  useEffect(() => {
    const controller = new AbortController();
    loadPredictions(controller.signal);
    return () => controller.abort();
  }, [loadPredictions, retry]);

  const selectedDetections = useMemo(
    () => Array.isArray(selected?.detectedObjects) ? selected.detectedObjects : [],
    [selected]
  );

  const removePrediction = async item => {
    if (!window.confirm("Delete this AI analysis history record? This cannot be undone.")) return;
    setError("");
    setNotice("");
    try {
      await deletePrediction(item._id);
      if (selected?._id === item._id) setSelected(null);
      setNotice("AI history record deleted.");
      setRetry(value => value + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "AI history record could not be deleted.");
    }
  };

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{isHistory ? "Model activity" : "Stored model output"}</div>
          <h1>{isHistory ? "AI analysis history" : "AI predictions"}</h1>
          <p>Search and inspect actual analysis records saved by the backend.</p>
        </div>
        <Link to="/ai-analysis" className="primary-btn">Analyze an image</Link>
      </div>

      <div className="incident-toolbar history-filters">
        <label className="sr-only" htmlFor="prediction-search">Search AI analyses</label>
        <input id="prediction-search" type="search" placeholder="Search detection or model" value={search} onChange={event => setSearch(event.target.value)} />
        <label className="sr-only" htmlFor="prediction-category">Filter detection</label>
        <select id="prediction-category" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="all">All detections</option>
          <option value="fire">Fire</option><option value="wildlife">Wildlife</option><option value="deforestation">Deforestation</option><option value="no_detection">No detected objects</option><option value="unknown">Unknown</option>
        </select>
        <label>From<input type="date" value={startDate} max={endDate || undefined} onChange={event => setStartDate(event.target.value)} /></label>
        <label>To<input type="date" value={endDate} min={startDate || undefined} onChange={event => setEndDate(event.target.value)} /></label>
        <button type="button" className="secondary-btn" onClick={() => setRetry(value => value + 1)} disabled={loading}>Refresh history</button>
      </div>

      {error && <div className="connection-warning" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      {selected && (
        <div className="content-card detail-card">
          <div className="card-heading">
            <div><h2>{selected.detectionType || "Analysis details"}</h2><p>{selected.modelName || "Model not reported"} · {selected.createdAt ? new Date(selected.createdAt).toLocaleString() : "Date not reported"}</p></div>
            <div className="form-actions">
              <button type="button" className="secondary-btn" onClick={() => downloadJson(selected)}>Download JSON</button>
              <button type="button" className="icon-button" aria-label="Close prediction details" onClick={() => setSelected(null)}><span aria-hidden="true">×</span></button>
            </div>
          </div>
          <dl className="detail-grid">
            <div><dt>Confidence</dt><dd>{selected.confidence == null ? "Not reported" : `${(Number(selected.confidence) * 100).toFixed(2)}%`}</dd></div>
            <div><dt>Risk level</dt><dd>{selected.riskLevel || "Not reported"}</dd></div>
            <div><dt>Status</dt><dd>{selected.analysisStatus || "Not reported"}</dd></div>
            <div><dt>Model profile</dt><dd>{selected.modelProfile || "Not reported"}</dd></div>
            <div><dt>Image</dt><dd>{selected.imageName || "Not saved"}</dd></div>
            <div><dt>Image type</dt><dd>{selected.imageType || "Not reported"}</dd></div>
            <div><dt>Image size</dt><dd>{Number.isFinite(selected.imageSize) ? `${(selected.imageSize / 1024).toFixed(1)} KB` : "Not reported"}</dd></div>
            <div><dt>Related forest</dt><dd>{selected.forestId || "Not linked"}</dd></div>
            <div><dt>Related incident</dt><dd>{selected.incidentId || "Not linked"}</dd></div>
          </dl>
          <h3>Detected objects</h3>
          {selectedDetections.length ? selectedDetections.map((item, index) => (
            <div className="result-row" key={`${item.label}-${index}`}>
              <span>{item.label || "Unlabeled object"} {Array.isArray(item.coordinates) ? `· box ${item.coordinates.join(", ")}` : ""}</span>
              <strong>{item.confidence == null ? "Not reported" : `${(Number(item.confidence) * 100).toFixed(2)}%`}</strong>
            </div>
          )) : <div className="empty-state">No individual object detections were saved.</div>}
        </div>
      )}

      {loading ? (
        <div className="loading-state" role="status">Loading AI records…</div>
      ) : error ? null : (
        <PredictionTable
          predictions={predictions}
          onView={setSelected}
          onDelete={removePrediction}
          canDelete={canDelete}
        />
      )}
    </section>
  );
}

export default PredictionHistory;
