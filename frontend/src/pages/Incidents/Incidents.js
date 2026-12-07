import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import api from "../../services/api";
import { getStoredUser } from "../../services/authService";
import {
  createIncident,
  deleteIncident,
  assignIncident,
  getIncidentAssignees,
  rejectIncident,
  updateIncident,
  updateIncidentStatus,
  verifyIncident
} from "../../services/gisService";

const incidentCategories = [
  ["fire", "Forest fire"],
  ["deforestation", "Deforestation"],
  ["illegal_logging", "Illegal logging"],
  ["forest_damage", "Forest damage"],
  ["wildlife", "Wildlife"],
  ["other", "Other threat"]
];
const incidentStatuses = [
  ["reported", "Reported"],
  ["investigating", "Investigating"],
  ["in_progress", "In progress"],
  ["resolved", "Resolved"],
  ["closed", "Closed"]
];
const emptyIncident = {
  category: "fire",
  severity: "medium",
  status: "reported",
  description: "",
  locationName: "",
  district: "",
  forestId: "",
  latitude: "",
  longitude: "",
  reportedAt: ""
};

function recordsFrom(response) {
  const records = response?.data?.data ?? response?.data;
  return Array.isArray(records) ? records : [];
}

function dateTimeLocal(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

function incidentToForm(item) {
  return {
    category: item.category || item.type || "other",
    severity: String(item.severity || "medium").toLowerCase(),
    status: String(item.status || "reported").toLowerCase().replace(/\s+/g, "_"),
    description: item.description || "",
    locationName: item.locationName || "",
    district: item.district || "",
    forestId: item.forestId || "",
    latitude: item.latitude ?? "",
    longitude: item.longitude ?? "",
    reportedAt: dateTimeLocal(item.reportedAt || item.createdAt)
  };
}

function Incidents() {
  const [incidents, setIncidents] = useState([]);
  const [forests, setForests] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [assigneeError, setAssigneeError] = useState("");
  const [category, setCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(emptyIncident);
  const user = getStoredUser() || {};
  const canEdit = ["admin", "analyst", "forest_officer"].includes(user.role);
  const canDelete = user.role === "admin";
  const canReview = ["admin", "analyst"].includes(user.role);
  const canAssign = canReview;

  const loadIncidents = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/gis/incidents", {
        params: {
          category,
          status: statusFilter,
          severity: severityFilter,
          search: search.trim() || undefined
        },
        signal
      });
      setIncidents(recordsFrom(response));
    } catch (requestError) {
      if (signal?.aborted) return;
      setError(
        requestError.response?.data?.message ||
        "Incident records could not be loaded. Check the API and database connection."
      );
      setIncidents([]);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [category, search, severityFilter, statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    loadIncidents(controller.signal);
    return () => controller.abort();
  }, [loadIncidents]);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/gis/forests", { signal: controller.signal })
      .then(response => setForests(recordsFrom(response)))
      .catch(requestError => {
        if (!controller.signal.aborted) {
          setError(requestError.response?.data?.message || "Forest references could not be loaded.");
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!canAssign) return undefined;
    const controller = new AbortController();
    getIncidentAssignees(controller.signal)
      .then(response => setAssignees(recordsFrom(response)))
      .catch(requestError => {
        if (!controller.signal.aborted) {
          setAssigneeError(
            requestError.response?.data?.message ||
            "Active Forest Officers could not be loaded."
          );
        }
      });
    return () => controller.abort();
  }, [canAssign]);

  const visibleIncidents = useMemo(() => incidents, [incidents]);

  const openNewForm = () => {
    setEditing(null);
    setForm({ ...emptyIncident, reportedAt: dateTimeLocal() });
    setError("");
    setFormOpen(true);
  };

  const openEditForm = item => {
    setEditing(item);
    setForm(incidentToForm(item));
    setError("");
    setFormOpen(true);
  };

  const submitIncident = async event => {
    event.preventDefault();
    setError("");
    setNotice("");
    const hasLatitude = form.latitude !== "";
    const hasLongitude = form.longitude !== "";
    const latitude = hasLatitude ? Number(form.latitude) : null;
    const longitude = hasLongitude ? Number(form.longitude) : null;
    const reportedAt = new Date(form.reportedAt);
    if (!form.description.trim() || !form.locationName.trim() || !form.district.trim() ||
      hasLatitude !== hasLongitude ||
      (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) ||
      (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180)) ||
      Number.isNaN(reportedAt.getTime())) {
      setError("Enter the incident description, location, district, valid reported date, and both valid coordinates or neither.");
      return;
    }

    const payload = {
      ...form,
      latitude,
      longitude,
      reportedAt: reportedAt.toISOString()
    };
    setSaving(true);
    try {
      if (editing) {
        await updateIncident(editing._id, payload);
        setNotice("Incident record updated.");
      } else {
        const response = await createIncident(payload);
        setNotice(response.warning || "Incident record created.");
      }
      setFormOpen(false);
      setSelected(null);
      await loadIncidents();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Incident record could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const setIncidentStatus = async (item, nextStatus) => {
    const status = nextStatus.replace(/\s+/g, "_");
    setError("");
    setNotice("");
    try {
      await updateIncidentStatus(item._id, status);
      setNotice("Incident status updated.");
      await loadIncidents();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Incident status could not be updated.");
    }
  };

  const setIncidentVerification = async (item, action) => {
    setError("");
    setNotice("");
    try {
      if (action === "verify") {
        const response = await verifyIncident(item._id);
        setNotice(response.warning || "Incident report verified.");
        if (selected?._id === item._id) setSelected(response.data || item);
      } else {
        const reason = window.prompt("Enter the reason for rejecting this incident report:");
        if (reason === null) return;
        if (!reason.trim()) {
          setError("A rejection reason is required.");
          return;
        }
        const response = await rejectIncident(item._id, reason.trim());
        setNotice(response.warning || "Incident report rejected.");
        if (selected?._id === item._id) setSelected(response.data || item);
      }
      await loadIncidents();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Incident verification could not be updated.");
    }
  };

  const setIncidentAssignee = async (item, assignedTo) => {
    if (!assignedTo) return;
    setError("");
    setNotice("");
    try {
      const response = await assignIncident(item._id, assignedTo);
      setNotice(response.warning || "Incident assigned to the Forest Officer.");
      if (selected?._id === item._id) setSelected(response.data || item);
      await loadIncidents();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Incident could not be assigned.");
    }
  };

  const removeIncident = async item => {
    if (!window.confirm(`Delete incident "${item.category || item.type || item._id}"? This cannot be undone.`)) {
      return;
    }
    setError("");
    setNotice("");
    try {
      await deleteIncident(item._id);
      setNotice("Incident record deleted.");
      if (selected?._id === item._id) setSelected(null);
      await loadIncidents();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Incident record could not be deleted.");
    }
  };

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Field response</div>
          <h1>Incident management</h1>
          <p>Review and update incidents stored in the forest monitoring database.</p>
        </div>
        {canEdit && <button type="button" className="primary-btn" onClick={openNewForm}><Plus size={16} /> Report incident</button>}
      </div>

      <div className="incident-toolbar incident-filter-grid">
        <label className="sr-only" htmlFor="incident-search">Search incidents</label>
        <input id="incident-search" type="search" placeholder="Search category, description, or location" value={search} onChange={event => setSearch(event.target.value)} />
        <label className="sr-only" htmlFor="incident-category">Filter by category</label>
        <select id="incident-category" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="all">All categories</option>
          {incidentCategories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
        <label className="sr-only" htmlFor="incident-status">Filter by status</label>
        <select id="incident-status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
          <option value="all">All statuses</option>
          {incidentStatuses.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
        <label className="sr-only" htmlFor="incident-severity">Filter by severity</label>
        <select id="incident-severity" value={severityFilter} onChange={event => setSeverityFilter(event.target.value)}>
          <option value="all">All severities</option>
          <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option>
        </select>
        <button type="button" className="secondary-btn" onClick={() => loadIncidents()} disabled={loading}>Refresh records</button>
      </div>

      {error && <div className="connection-warning" role="alert">{error}</div>}
      {assigneeError && canAssign && <div className="connection-warning" role="alert">{assigneeError}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      {formOpen && (
        <form className="content-card record-form" onSubmit={submitIncident}>
          <div className="card-heading">
            <div><h2>{editing ? "Edit incident" : "Report an incident"}</h2><p>Incident records are stored in the configured MongoDB collection.</p></div>
            <button type="button" className="icon-button" aria-label="Close incident form" onClick={() => setFormOpen(false)}><X size={17} /></button>
          </div>
          <div className="form-grid">
            <label>Category<select value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}>{incidentCategories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            <label>Severity<select value={form.severity} onChange={event => setForm({ ...form, severity: event.target.value })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label>
            <label>Status<select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })}>{incidentStatuses.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            <label>Reported date and time<input required type="datetime-local" value={form.reportedAt} onChange={event => setForm({ ...form, reportedAt: event.target.value })} /></label>
            <label>Location name<input required maxLength={200} value={form.locationName} onChange={event => setForm({ ...form, locationName: event.target.value })} /></label>
            <label>District<input required maxLength={120} value={form.district} onChange={event => setForm({ ...form, district: event.target.value })} /></label>
            <label>Related forest
              <select value={form.forestId} onChange={event => setForm({ ...form, forestId: event.target.value })}>
                <option value="">Not linked</option>
                {forests.map(forest => <option key={forest._id} value={forest._id}>{forest.name || forest.forestName || forest._id}</option>)}
              </select>
            </label>
            <label>Latitude<input type="number" min="-90" max="90" step="any" value={form.latitude} onChange={event => setForm({ ...form, latitude: event.target.value })} /></label>
            <label>Longitude<input type="number" min="-180" max="180" step="any" value={form.longitude} onChange={event => setForm({ ...form, longitude: event.target.value })} /></label>
          </div>
          <label>Description<textarea required rows="4" maxLength={4000} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
          {error && <p className="error-text" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" className="primary-btn" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create incident"}</button>
            <button type="button" className="secondary-btn" disabled={saving} onClick={() => setFormOpen(false)}>Cancel</button>
          </div>
        </form>
      )}

      {selected && (
        <div className="content-card detail-card">
          <div className="card-heading">
            <div><h2>{selected.category || selected.type || "Incident details"}</h2><p>{selected.locationName || "Location not reported"} · {selected.district || "District not reported"}</p></div>
            <button type="button" className="icon-button" aria-label="Close incident details" onClick={() => setSelected(null)}><X size={17} /></button>
          </div>
          <dl className="detail-grid">
            <div><dt>Severity</dt><dd>{selected.severity || "Not reported"}</dd></div>
            <div><dt>Status</dt><dd>{selected.status || "Not reported"}</dd></div>
            <div><dt>Verification</dt><dd>{selected.verificationStatus || "pending"}</dd></div>
            <div><dt>Assigned officer</dt><dd>{selected.assignedTo?.name || "Unassigned"}</dd></div>
            <div><dt>Reported</dt><dd>{selected.reportedAt || selected.createdAt ? new Date(selected.reportedAt || selected.createdAt).toLocaleString() : "Not reported"}</dd></div>
            <div><dt>Coordinates</dt><dd>{selected.latitude ?? selected.location?.coordinates?.[1] ?? "Not reported"}, {selected.longitude ?? selected.location?.coordinates?.[0] ?? "Not reported"}</dd></div>
            <div className="detail-wide"><dt>Description</dt><dd>{selected.description || "No description provided."}</dd></div>
            {selected.rejectionReason && <div className="detail-wide"><dt>Rejection reason</dt><dd>{selected.rejectionReason}</dd></div>}
          </dl>
          {canReview && (
            <div className="form-actions">
              <button type="button" className="primary-btn" onClick={() => setIncidentVerification(selected, "verify")}>Verify report</button>
              <button type="button" className="secondary-btn" onClick={() => setIncidentVerification(selected, "reject")}>Reject report</button>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="loading-state" role="status">Loading incident records…</div>
      ) : (
        <div className="content-card table-scroll">
          <table>
            <thead><tr><th>Category</th><th>Severity</th><th>Status</th><th>Verification</th><th>Location</th><th>Reported</th><th>Update status</th><th>Assigned officer</th><th>Actions</th></tr></thead>
            <tbody>
              {visibleIncidents.map(item => (
                <tr key={item._id}>
                  <td><button type="button" className="text-button" onClick={() => setSelected(item)}>{item.category || item.type || "Unclassified"}</button></td>
                  <td><span className={`severity-pill severity-${String(item.severity || "").toLowerCase()}`}>{item.severity || "Not reported"}</span></td>
                  <td>{String(item.status || "Not reported").replace(/_/g, " ")}</td>
                  <td>{item.verificationStatus || "pending"}</td>
                  <td>{item.locationName || item.district || (item.latitude != null && item.longitude != null ? `${item.latitude}, ${item.longitude}` : "Not reported")}</td>
                  <td>{item.reportedAt || item.createdAt ? new Date(item.reportedAt || item.createdAt).toLocaleString() : "—"}</td>
                  <td>
                    {canEdit ? (
                      <select aria-label={`Update status for ${item.category || item._id}`} value={String(item.status || "reported").toLowerCase().replace(/\s+/g, "_")} onChange={event => setIncidentStatus(item, event.target.value)}>
                        {incidentStatuses.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                      </select>
                    ) : "—"}
                  </td>
                  <td>
                    {canAssign ? (
                      <select
                        aria-label={`Assign ${item.category || "incident"}`}
                        value={item.assignedTo?._id || item.assignedTo || ""}
                        onChange={event => setIncidentAssignee(item, event.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {item.assignedTo?._id && !assignees.some(userItem => userItem._id === item.assignedTo._id) && (
                          <option value={item.assignedTo._id}>{item.assignedTo.name || "Existing assignee"}</option>
                        )}
                        {assignees.map(officer => (
                          <option value={officer._id} key={officer._id}>{officer.name}</option>
                        ))}
                      </select>
                    ) : item.assignedTo?.name || "—"}
                  </td>
                  <td className="row-actions">
                    {canEdit && <button type="button" className="icon-button" aria-label={`Edit ${item.category || "incident"}`} onClick={() => openEditForm(item)}><Pencil size={15} /></button>}
                    {canDelete && <button type="button" className="icon-button danger-icon" aria-label={`Delete ${item.category || "incident"}`} onClick={() => removeIncident(item)}><Trash2 size={15} /></button>}
                  </td>
                </tr>
              ))}
              {!error && visibleIncidents.length === 0 && <tr><td colSpan="9">No incidents match the selected filters.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default Incidents;
