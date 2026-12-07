import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardList, Plus, X } from "lucide-react";
import StatCard from "../../components/common/StatCard";
import { getIncidents } from "../../services/gisService";
import {
  assignFieldTask,
  completeFieldTask,
  createFieldTask,
  getFieldTaskAssignees,
  getFieldTaskHistory,
  getFieldTasks,
  uploadFieldTaskEvidence,
  updateFieldTaskStatus
} from "../../services/fieldTaskService";
import { getStoredUser } from "../../services/authService";

const emptyTask = {
  title: "",
  description: "",
  incidentId: "",
  assignedTo: "",
  priority: "medium",
  dueAt: ""
};
const emptyEvidenceForm = {
  file: null,
  notes: "",
  latitude: "",
  longitude: ""
};
const MAX_EVIDENCE_FILE_SIZE = 10 * 1024 * 1024;
const allowedEvidenceTypes = new Set(["image/jpeg", "image/png"]);
const taskStatuses = ["unassigned", "assigned", "accepted", "in_progress", "completed", "cancelled"];

function getRecords(response) {
  const records = response?.data ?? response;
  return Array.isArray(records) ? records : [];
}

function getReferenceId(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  const id = value._id ?? value.id;
  return id === null || id === undefined ? "" : String(id);
}

function FieldOperations() {
  const [tasks, setTasks] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [form, setForm] = useState(emptyTask);
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState([]);
  const [evidenceTaskId, setEvidenceTaskId] = useState("");
  const [evidenceForm, setEvidenceForm] = useState(emptyEvidenceForm);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const evidenceUploadLock = useRef(false);
  const user = getStoredUser() || {};
  const isFieldStaff = user.role === "field_staff";
  const userId = getReferenceId(user.id || user._id);
  const isManager = ["admin", "analyst"].includes(user.role);
  const canCreate = ["admin", "analyst", "forest_officer"].includes(user.role);
  const canUploadEvidence = task =>
    isFieldStaff && userId && getReferenceId(task.assignedTo) === userId;

  const loadTasks = useCallback(async signal => {
    setLoading(true);
    setError("");
    try {
      const response = await getFieldTasks({
        status: statusFilter,
        search: search.trim() || undefined
      }, signal);
      const records = getRecords(response);
      setTasks(isFieldStaff
        ? records.filter(task => userId && getReferenceId(task.assignedTo) === userId)
        : records);
    } catch (requestError) {
      if (signal?.aborted) return;
      setTasks([]);
      setError(requestError.response?.data?.message || "Field tasks could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [isFieldStaff, search, statusFilter, userId]);

  useEffect(() => {
    const controller = new AbortController();
    loadTasks(controller.signal);
    return () => controller.abort();
  }, [loadTasks, retry]);

  useEffect(() => {
    if (isFieldStaff) return undefined;

    const controller = new AbortController();
    Promise.all([
      getIncidents("all", controller.signal),
      getFieldTaskAssignees(controller.signal)
    ]).then(([incidentResponse, assigneeResponse]) => {
      setIncidents(getRecords(incidentResponse));
      setAssignees(getRecords(assigneeResponse));
    }).catch(requestError => {
      if (!controller.signal.aborted) {
        setError(requestError.response?.data?.message || "Incident and officer references could not be loaded.");
      }
    });
    return () => controller.abort();
  }, [isFieldStaff]);

  const counts = useMemo(() => ({
    total: tasks.length,
    assigned: tasks.filter(task => ["assigned", "accepted", "in_progress"].includes(task.status)).length,
    completed: tasks.filter(task => task.status === "completed").length,
    unassigned: tasks.filter(task => task.status === "unassigned").length
  }), [tasks]);

  const createTask = async event => {
    event.preventDefault();
    setError("");
    setNotice("");
    const payload = {
      ...form,
      assignedTo: form.assignedTo || undefined,
      dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null
    };
    setSaving(true);
    try {
      const response = await createFieldTask(payload);
      setNotice(response.warning || "Field task created.");
      setForm(emptyTask);
      setFormOpen(false);
      setRetry(value => value + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Field task could not be created.");
    } finally {
      setSaving(false);
    }
  };

  const inspectTask = async task => {
    setError("");
    setSelected(task);
    try {
      const response = await getFieldTaskHistory(task._id);
      setHistory(getRecords(response));
    } catch (requestError) {
      setHistory([]);
      setError(requestError.response?.data?.message || "Task activity history could not be loaded.");
    }
  };

  const changeStatus = async (task, status) => {
    setError("");
    setNotice("");
    try {
      const response = status === "completed"
        ? await completeFieldTask(task._id)
        : await updateFieldTaskStatus(task._id, status);
      setNotice(response.warning || `Task status changed to ${status.replace(/_/g, " ")}.`);
      setRetry(value => value + 1);
      if (selected?._id === task._id) await inspectTask(response.data || task);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Task status could not be updated.");
    }
  };

  const reassignTask = async (task, assignedTo) => {
    if (!assignedTo) return;
    setError("");
    setNotice("");
    try {
      const response = await assignFieldTask(task._id, assignedTo);
      setNotice(response.warning || "Task assigned to the selected Forest Officer.");
      setRetry(value => value + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Task could not be reassigned.");
    }
  };

  const openEvidenceForm = task => {
    if (!canUploadEvidence(task) || uploadingEvidence) return;
    setError("");
    setNotice("");
    setEvidenceForm(emptyEvidenceForm);
    setEvidenceTaskId(task._id);
  };

  const closeEvidenceForm = () => {
    if (uploadingEvidence) return;
    setEvidenceTaskId("");
    setEvidenceForm(emptyEvidenceForm);
  };

  const uploadEvidence = async (event, task) => {
    event.preventDefault();
    if (evidenceUploadLock.current) return;
    setError("");
    setNotice("");

    if (!canUploadEvidence(task)) {
      setError("Photo evidence can only be uploaded to a task assigned to your account.");
      return;
    }

    const file = evidenceForm.file;
    if (!file || !allowedEvidenceTypes.has(file.type)) {
      setError("Choose a JPEG or PNG image.");
      return;
    }
    if (file.size > MAX_EVIDENCE_FILE_SIZE) {
      setError("Evidence image size must be 10 MB or less.");
      return;
    }

    const rawLatitude = evidenceForm.latitude.trim();
    const rawLongitude = evidenceForm.longitude.trim();
    const hasLatitude = rawLatitude !== "";
    const hasLongitude = rawLongitude !== "";
    if (hasLatitude !== hasLongitude) {
      setError("Enter both latitude and longitude, or leave both empty.");
      return;
    }

    let latitude;
    let longitude;
    if (hasLatitude) {
      latitude = Number(rawLatitude);
      longitude = Number(rawLongitude);
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
        !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
        setError("Enter valid latitude and longitude values.");
        return;
      }
    }

    const payload = new FormData();
    payload.append("image", file);
    if (evidenceForm.notes.trim()) payload.append("notes", evidenceForm.notes.trim());
    if (hasLatitude) {
      payload.append("latitude", String(latitude));
      payload.append("longitude", String(longitude));
    }

    evidenceUploadLock.current = true;
    setUploadingEvidence(true);
    setUploadProgress(null);
    try {
      const response = await uploadFieldTaskEvidence(
        task._id,
        payload,
        setUploadProgress
      );
      setNotice(response.warning || `Photo evidence uploaded for "${task.title}".`);
      setEvidenceTaskId("");
      setEvidenceForm(emptyEvidenceForm);
      setRetry(value => value + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Photo evidence could not be uploaded.");
    } finally {
      evidenceUploadLock.current = false;
      setUploadingEvidence(false);
      setUploadProgress(null);
    }
  };

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Field response coordination</div>
          <h1>Field Operations</h1>
          <p>Assign and track work linked to existing incidents and Forest Officers.</p>
        </div>
        {canCreate && (
          <button type="button" className="primary-btn" onClick={() => setFormOpen(true)}>
            <Plus size={16} /> Create task
          </button>
        )}
      </div>

      <div className="stats-grid">
        <StatCard title="Tasks in view" value={counts.total} subtitle="Database task records" icon={ClipboardList} color="blue" />
        <StatCard title="Active" value={counts.assigned} subtitle="Assigned, accepted, or in progress" icon={ClipboardList} color="orange" />
        <StatCard title="Completed" value={counts.completed} subtitle="Completed task records" icon={ClipboardList} color="green" />
        {isManager && <StatCard title="Unassigned" value={counts.unassigned} subtitle="Awaiting an assignee" icon={ClipboardList} color="purple" />}
      </div>

      {formOpen && (
        <form className="content-card record-form" onSubmit={createTask}>
          <div className="card-heading">
            <div><h2>Create field task</h2><p>Tasks reference an existing incident; no incident records are duplicated.</p></div>
            <button type="button" className="icon-button" aria-label="Close task form" onClick={() => setFormOpen(false)}><X size={17} /></button>
          </div>
          <div className="form-grid">
            <label>Task title<input required maxLength={160} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></label>
            <label>Related incident<select required value={form.incidentId} onChange={event => setForm({ ...form, incidentId: event.target.value })}>
              <option value="">Select incident</option>
              {incidents.map(incident => <option value={incident._id} key={incident._id}>{incident.category} · {incident.locationName}</option>)}
            </select></label>
            <label>Priority<select value={form.priority} onChange={event => setForm({ ...form, priority: event.target.value })}>
              {["low", "medium", "high", "urgent"].map(priority => <option value={priority} key={priority}>{priority}</option>)}
            </select></label>
            <label>Assign Forest Officer (optional)<select value={form.assignedTo} onChange={event => setForm({ ...form, assignedTo: event.target.value })}>
              <option value="">Leave unassigned</option>
              {assignees.map(officer => <option value={officer._id} key={officer._id}>{officer.name}</option>)}
            </select></label>
            <label>Due date<input type="datetime-local" value={form.dueAt} onChange={event => setForm({ ...form, dueAt: event.target.value })} /></label>
          </div>
          <label>Description<textarea required rows="3" maxLength={4000} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
          <div className="form-actions">
            <button type="submit" className="primary-btn" disabled={saving}>{saving ? "Saving…" : "Create task"}</button>
            <button type="button" className="secondary-btn" disabled={saving} onClick={() => setFormOpen(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="incident-toolbar">
        <label className="sr-only" htmlFor="task-search">Search field tasks</label>
        <input id="task-search" type="search" placeholder="Search title, description, or incident" value={search} onChange={event => setSearch(event.target.value)} />
        <label className="sr-only" htmlFor="task-status-filter">Filter tasks by status</label>
        <select id="task-status-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
          <option value="all">All statuses</option>
          {taskStatuses.map(status => <option value={status} key={status}>{status.replace(/_/g, " ")}</option>)}
        </select>
        <button type="button" className="secondary-btn" onClick={() => setRetry(value => value + 1)} disabled={loading}>Refresh tasks</button>
      </div>

      {error && <div className="connection-warning" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      {selected && (
        <div className="content-card detail-card">
          <div className="card-heading">
            <div><h2>{selected.title}</h2><p>{selected.incidentId?.category || "Incident"} · {selected.incidentId?.locationName || "Location not reported"}</p></div>
            <button type="button" className="icon-button" aria-label="Close task details" onClick={() => setSelected(null)}><X size={17} /></button>
          </div>
          <p>{selected.description}</p>
          <dl className="detail-grid">
            <div><dt>Status</dt><dd>{selected.status}</dd></div>
            <div><dt>Priority</dt><dd>{selected.priority}</dd></div>
            <div><dt>Assignee</dt><dd>{selected.assignedTo?.name || "Unassigned"}</dd></div>
            <div><dt>Due</dt><dd>{selected.dueAt ? new Date(selected.dueAt).toLocaleString() : "No due date"}</dd></div>
            <div><dt>Completed</dt><dd>{selected.completedAt ? new Date(selected.completedAt).toLocaleString() : "—"}</dd></div>
          </dl>
          <h3>Field activity history</h3>
          {history.length ? history.map(entry => (
            <div className="result-row" key={entry._id}>
              <span>{entry.description}</span>
              <strong>{entry.createdAt ? new Date(entry.createdAt).toLocaleString() : entry.action}</strong>
            </div>
          )) : <div className="empty-state">No task activity has been recorded.</div>}
        </div>
      )}

      {loading ? (
        <div className="loading-state" role="status">Loading field tasks…</div>
      ) : (
        <div className="content-card table-scroll">
          <table>
            <thead><tr><th>Task</th><th>Incident</th><th>Assignee</th><th>Priority</th><th>Status</th><th>Due</th><th>Photo evidence</th><th>Actions</th></tr></thead>
            <tbody>
              {tasks.map(task => (
                <React.Fragment key={task._id}>
                  <tr>
                    <td><button type="button" className="text-button" onClick={() => inspectTask(task)}>{task.title}</button></td>
                    <td>{task.incidentId?.category || "Incident"} · {task.incidentId?.locationName || task.incidentId?._id || "—"}</td>
                    <td>
                      {isManager && task.status !== "completed" && task.status !== "cancelled" ? (
                        <select aria-label={`Assign ${task.title}`} value="" onChange={event => reassignTask(task, event.target.value)}>
                          <option value="">Assign…</option>
                          {assignees.map(officer => <option value={officer._id} key={officer._id}>{officer.name}</option>)}
                        </select>
                      ) : task.assignedTo?.name || "Unassigned"}
                    </td>
                    <td>{task.priority}</td>
                    <td>{task.status.replace(/_/g, " ")}</td>
                    <td>{task.dueAt ? new Date(task.dueAt).toLocaleDateString() : "—"}</td>
                    <td>{task.evidence?.length
                      ? `${task.evidence.length} item${task.evidence.length === 1 ? "" : "s"} submitted`
                      : "No photo evidence"}</td>
                    <td>
                      {task.status !== "completed" && task.status !== "cancelled" && (
                        isManager ? (
                          <select aria-label={`Update status for ${task.title}`} value={task.status} onChange={event => changeStatus(task, event.target.value)}>
                            {taskStatuses.filter(status => status !== "unassigned").map(status => <option value={status} key={status}>{status.replace(/_/g, " ")}</option>)}
                          </select>
                        ) : (
                          <button type="button" className="secondary-btn" onClick={() => changeStatus(task, task.status === "assigned" ? "accepted" : "in_progress")}>
                            {task.status === "assigned" ? "Accept task" : "Start task"}
                          </button>
                        )
                      )}
                      {task.status === "in_progress" && String(task.assignedTo?._id) === String(user.id) && (
                        <button type="button" className="primary-btn" onClick={() => changeStatus(task, "completed")}>Complete</button>
                      )}
                      {canUploadEvidence(task) && (
                        <button
                          type="button"
                          className="secondary-btn"
                          aria-label={`Upload photo evidence for ${task.title}`}
                          disabled={uploadingEvidence}
                          onClick={() => openEvidenceForm(task)}
                        >
                          Upload evidence
                        </button>
                      )}
                    </td>
                  </tr>
                  {evidenceTaskId === task._id && canUploadEvidence(task) && (
                    <tr>
                      <td colSpan="8">
                        <form className="content-card record-form" onSubmit={event => uploadEvidence(event, task)}>
                          <div className="card-heading">
                            <div><h2>Upload photo evidence</h2><p>{task.title}</p></div>
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Close evidence form for ${task.title}`}
                              disabled={uploadingEvidence}
                              onClick={closeEvidenceForm}
                            ><X size={17} /></button>
                          </div>
                          <div className="form-grid">
                            <label>Photo evidence (JPEG or PNG)
                              <input
                                type="file"
                                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                                required
                                disabled={uploadingEvidence}
                                onChange={event => setEvidenceForm({
                                  ...evidenceForm,
                                  file: event.target.files?.[0] || null
                                })}
                              />
                            </label>
                            <label>Notes (optional)
                              <textarea
                                rows="2"
                                maxLength="2000"
                                value={evidenceForm.notes}
                                disabled={uploadingEvidence}
                                onChange={event => setEvidenceForm({
                                  ...evidenceForm,
                                  notes: event.target.value
                                })}
                              />
                            </label>
                            <label>Latitude (optional)
                              <input
                                type="number"
                                min="-90"
                                max="90"
                                step="any"
                                value={evidenceForm.latitude}
                                disabled={uploadingEvidence}
                                onChange={event => setEvidenceForm({
                                  ...evidenceForm,
                                  latitude: event.target.value
                                })}
                              />
                            </label>
                            <label>Longitude (optional)
                              <input
                                type="number"
                                min="-180"
                                max="180"
                                step="any"
                                value={evidenceForm.longitude}
                                disabled={uploadingEvidence}
                                onChange={event => setEvidenceForm({
                                  ...evidenceForm,
                                  longitude: event.target.value
                                })}
                              />
                            </label>
                          </div>
                          {uploadingEvidence && (
                            <div className="upload-progress" role="status">
                              <div className="progress-caption">
                                <span>Uploading photo evidence…</span>
                                <span>{uploadProgress === null ? "Starting…" : `${uploadProgress}%`}</span>
                              </div>
                              <progress
                                aria-label={`Upload progress for ${task.title}`}
                                max="100"
                                value={uploadProgress === null ? undefined : uploadProgress}
                              />
                            </div>
                          )}
                          <div className="form-actions">
                            <button type="submit" className="primary-btn" disabled={uploadingEvidence}>
                              {uploadingEvidence ? "Uploading…" : "Submit evidence"}
                            </button>
                            <button type="button" className="secondary-btn" disabled={uploadingEvidence} onClick={closeEvidenceForm}>
                              Cancel
                            </button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {!tasks.length && <tr><td colSpan="8">No tasks match the selected filters.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default FieldOperations;
