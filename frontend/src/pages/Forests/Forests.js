import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import api from "../../services/api";
import { getStoredUser } from "../../services/authService";
import { createForest, deleteForest, updateForest } from "../../services/gisService";

const emptyForest = {
  name: "",
  forestType: "",
  district: "",
  areaHectares: "",
  latitude: "",
  longitude: "",
  healthScore: "",
  healthStatus: "",
  riskLevel: "",
  boundary: ""
};

function toForestForm(forest) {
  return {
    name: forest.name || forest.forestName || "",
    forestType: forest.forestType || "",
    district: forest.district || "",
    areaHectares: forest.areaHectares ?? "",
    latitude: forest.latitude ?? "",
    longitude: forest.longitude ?? "",
    healthScore: forest.healthScore ?? "",
    healthStatus: forest.healthStatus || "",
    riskLevel: forest.riskLevel || forest.riskStatus || "",
    boundary: forest.boundary ? JSON.stringify(forest.boundary, null, 2) : ""
  };
}

function normalizeRecords(response) {
  const records = response?.data?.data ?? response?.data;
  return Array.isArray(records) ? records : [];
}

function Forests() {
  const [forests, setForests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(emptyForest);
  const user = getStoredUser() || {};
  const canEdit = ["admin", "analyst", "forest_officer"].includes(user.role);
  const canDelete = user.role === "admin";

  const loadForests = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/gis/forests");
      setForests(normalizeRecords(response));
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        "Forest records could not be loaded. Check the API and database connection."
      );
      setForests([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadForests();
  }, [loadForests]);

  const visibleForests = useMemo(() => {
    const term = search.trim().toLowerCase();
    return forests.filter(forest => {
      const risk = String(forest.riskLevel || forest.riskStatus || "").toLowerCase();
      const matchesRisk = riskFilter === "all" || risk === riskFilter;
      const matchesSearch = !term || [
        forest.name,
        forest.forestName,
        forest.forestType,
        forest.district
      ].some(value => String(value || "").toLowerCase().includes(term));
      return matchesRisk && matchesSearch;
    });
  }, [forests, riskFilter, search]);

  const openNewForm = () => {
    setEditing(null);
    setForm(emptyForest);
    setError("");
    setFormOpen(true);
  };

  const openEditForm = forest => {
    setEditing(forest);
    setForm(toForestForm(forest));
    setError("");
    setFormOpen(true);
  };

  const submitForest = async event => {
    event.preventDefault();
    setError("");
    setNotice("");
    const hasLatitude = form.latitude !== "";
    const hasLongitude = form.longitude !== "";
    const latitude = hasLatitude ? Number(form.latitude) : null;
    const longitude = hasLongitude ? Number(form.longitude) : null;
    const areaHectares = Number(form.areaHectares);
    const healthScore = form.healthScore === "" ? null : Number(form.healthScore);

    if (!form.name.trim() || !form.forestType.trim() || !form.district.trim() ||
      !Number.isFinite(areaHectares) || areaHectares <= 0 ||
      hasLatitude !== hasLongitude ||
      (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) ||
      (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180)) ||
      (healthScore !== null && (!Number.isFinite(healthScore) || healthScore < 0 || healthScore > 100))) {
      setError("Enter a name, type, district, positive area, valid optional health score, and both valid coordinates or neither.");
      return;
    }

    let boundary;
    if (form.boundary.trim()) {
      try {
        boundary = JSON.parse(form.boundary);
      } catch {
        setError("Forest boundary must be valid GeoJSON.");
        return;
      }
    }

    const payload = {
      ...form,
      areaHectares,
      latitude,
      longitude,
      healthScore,
      ...(boundary ? { boundary } : {})
    };
    delete payload.boundary;
    if (boundary) payload.boundary = boundary;

    setSaving(true);
    try {
      if (editing) {
        await updateForest(editing._id, payload);
        setNotice("Forest record updated.");
      } else {
        await createForest(payload);
        setNotice("Forest record created.");
      }
      setFormOpen(false);
      setSelected(null);
      await loadForests();
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        "Forest record could not be saved."
      );
    } finally {
      setSaving(false);
    }
  };

  const removeForest = async forest => {
    if (!window.confirm(`Delete "${forest.name || forest.forestName || "this forest"}"? This does not delete related incident records.`)) {
      return;
    }
    setError("");
    setNotice("");
    try {
      await deleteForest(forest._id);
      setNotice("Forest record deleted.");
      if (selected?._id === forest._id) setSelected(null);
      await loadForests();
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        "Forest record could not be deleted."
      );
    }
  };

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Forest registry</div>
          <h1>Forest monitoring</h1>
          <p>Search, review, and maintain forest records stored in the database.</p>
        </div>
        {canEdit && (
          <button type="button" className="primary-btn" onClick={openNewForm}>
            <Plus size={16} /> Add forest
          </button>
        )}
      </div>

      <div className="incident-toolbar">
        <label className="sr-only" htmlFor="forest-search">Search forests</label>
        <div className="search-field">
          <Search size={16} />
          <input
            id="forest-search"
            type="search"
            placeholder="Search name, type, or district"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </div>
        <label className="sr-only" htmlFor="forest-risk-filter">Filter by risk</label>
        <select id="forest-risk-filter" value={riskFilter} onChange={event => setRiskFilter(event.target.value)}>
          <option value="all">All risk levels</option>
          <option value="low">Low risk</option>
          <option value="moderate">Moderate risk</option>
          <option value="high">High risk</option>
          <option value="critical">Critical risk</option>
        </select>
        <button type="button" className="secondary-btn" onClick={loadForests} disabled={loading}>
          Retry / refresh
        </button>
      </div>

      {error && <div className="connection-warning" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      {formOpen && (
        <form className="content-card record-form" onSubmit={submitForest}>
          <div className="card-heading">
            <div>
              <h2>{editing ? "Edit forest record" : "Add forest record"}</h2>
              <p>Coordinates and boundary data are optional; map layers use only saved geography.</p>
            </div>
            <button type="button" className="icon-button" aria-label="Close forest form" onClick={() => setFormOpen(false)}>
              <X size={17} />
            </button>
          </div>
          <div className="form-grid">
            <label>Forest name<input required maxLength={160} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
            <label>Forest type<input required maxLength={80} value={form.forestType} onChange={event => setForm({ ...form, forestType: event.target.value })} placeholder="Rainforest, mangrove…" /></label>
            <label>District<input required maxLength={120} value={form.district} onChange={event => setForm({ ...form, district: event.target.value })} /></label>
            <label>Area (hectares)<input required type="number" min="0.01" step="any" value={form.areaHectares} onChange={event => setForm({ ...form, areaHectares: event.target.value })} /></label>
            <label>Latitude<input type="number" min="-90" max="90" step="any" value={form.latitude} onChange={event => setForm({ ...form, latitude: event.target.value })} /></label>
            <label>Longitude<input type="number" min="-180" max="180" step="any" value={form.longitude} onChange={event => setForm({ ...form, longitude: event.target.value })} /></label>
            <label>Health score (0–100)<input type="number" min="0" max="100" step="any" value={form.healthScore} onChange={event => setForm({ ...form, healthScore: event.target.value })} /></label>
            <label>Health status
              <select value={form.healthStatus} onChange={event => setForm({ ...form, healthStatus: event.target.value })}>
                <option value="">Not reported</option><option value="healthy">Healthy</option><option value="watch">Watch</option><option value="degraded">Degraded</option><option value="critical">Critical</option>
              </select>
            </label>
            <label>Risk status
              <select value={form.riskLevel} onChange={event => setForm({ ...form, riskLevel: event.target.value })}>
                <option value="">Not reported</option><option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option><option value="critical">Critical</option>
              </select>
            </label>
          </div>
          <label>Boundary GeoJSON (Polygon or MultiPolygon)
            <textarea rows="5" spellCheck="false" value={form.boundary} onChange={event => setForm({ ...form, boundary: event.target.value })} placeholder='{"type":"Polygon","coordinates":[...]}' />
          </label>
          {error && <p className="error-text" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" className="primary-btn" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create forest"}</button>
            <button type="button" className="secondary-btn" disabled={saving} onClick={() => setFormOpen(false)}>Cancel</button>
          </div>
        </form>
      )}

      {selected && (
        <div className="content-card detail-card">
          <div className="card-heading">
            <div><h2>{selected.name || selected.forestName || "Forest details"}</h2><p>{selected.district || "District not reported"}</p></div>
            <button type="button" className="icon-button" aria-label="Close forest details" onClick={() => setSelected(null)}><X size={17} /></button>
          </div>
          <dl className="detail-grid">
            <div><dt>Type</dt><dd>{selected.forestType || "Not reported"}</dd></div>
            <div><dt>Area</dt><dd>{selected.areaHectares ?? "Not reported"} ha</dd></div>
            <div><dt>Health</dt><dd>{selected.healthStatus || selected.healthScore || "Not reported"}</dd></div>
            <div><dt>Risk</dt><dd>{selected.riskLevel || selected.riskStatus || "Not reported"}</dd></div>
            <div><dt>Coordinates</dt><dd>{selected.latitude ?? selected.location?.coordinates?.[1] ?? "Not reported"}, {selected.longitude ?? selected.location?.coordinates?.[0] ?? "Not reported"}</dd></div>
            <div><dt>Record ID</dt><dd>{selected._id}</dd></div>
          </dl>
        </div>
      )}

      {loading ? (
        <div className="loading-state" role="status">Loading forest records…</div>
      ) : (
        <div className="content-card table-scroll">
          <table>
            <thead>
              <tr><th>Forest name</th><th>Type</th><th>District</th><th>Area (ha)</th><th>Health</th><th>Risk</th><th>Coordinates</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {visibleForests.map(forest => (
                <tr key={forest._id}>
                  <td><button type="button" className="text-button" onClick={() => setSelected(forest)}>{forest.name || forest.forestName || "Unnamed forest"}</button></td>
                  <td>{forest.forestType || "Not reported"}</td>
                  <td>{forest.district || "—"}</td>
                  <td>{forest.areaHectares ?? "—"}</td>
                  <td>{forest.healthStatus || forest.healthScore || "—"}</td>
                  <td><span className="status-pill">{forest.riskLevel || forest.riskStatus || "unknown"}</span></td>
                  <td>{forest.latitude ?? forest.location?.coordinates?.[1] ?? "—"}, {forest.longitude ?? forest.location?.coordinates?.[0] ?? "—"}</td>
                  <td className="row-actions">
                    {canEdit && <button type="button" className="icon-button" aria-label={`Edit ${forest.name || "forest"}`} onClick={() => openEditForm(forest)}><Pencil size={15} /></button>}
                    {canDelete && <button type="button" className="icon-button danger-icon" aria-label={`Delete ${forest.name || "forest"}`} onClick={() => removeForest(forest)}><Trash2 size={15} /></button>}
                  </td>
                </tr>
              ))}
              {!error && visibleForests.length === 0 && (
                <tr><td colSpan="8">{forests.length ? "No forest records match these filters." : "No forest records are available. Add one to start the registry."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default Forests;
