import React, { useEffect, useMemo, useState } from "react";
import api from "../../services/api";

function getRecords(response) {
  const records = response?.data?.data ?? response?.data;
  return Array.isArray(records) ? records : [];
}

function AuditLogs() {
  const [entries, setEntries] = useState([]);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api.get("/audit-logs", { params: { limit: 200 }, signal: controller.signal }),
      api.get("/users", { params: { active: "all" }, signal: controller.signal })
    ]).then(([auditResponse, userResponse]) => {
      setEntries(getRecords(auditResponse));
      setUsers(getRecords(userResponse));
    }).catch(requestError => {
      if (!controller.signal.aborted) {
        setError(requestError.response?.data?.message || "Audit records could not be loaded.");
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, []);

  const visibleEntries = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return entries;
    return entries.filter(entry => [
      entry.action,
      entry.description,
      entry.incidentId,
      entry.relatedModel,
      entry.relatedId,
      users.find(user => user.id === entry.userId)?.name
    ].some(value => String(value || "").toLowerCase().includes(term)));
  }, [entries, search, users]);

  return (
    <section>
      <div className="page-heading">
        <div><div className="eyebrow">Security and accountability</div><h1>Audit logs</h1><p>Read persisted audit activity from the existing audit log collection.</p></div>
      </div>
      <div className="incident-toolbar">
        <label className="sr-only" htmlFor="audit-search">Search audit logs</label>
        <input id="audit-search" type="search" placeholder="Search action, user, or description" value={search} onChange={event => setSearch(event.target.value)} />
        <span>{visibleEntries.length} of {entries.length} events</span>
      </div>
      {error && <div className="connection-warning" role="alert">{error}</div>}
      {loading ? (
        <div className="loading-state" role="status">Loading audit events…</div>
      ) : (
        <div className="content-card table-scroll">
          <table>
            <thead><tr><th>Date</th><th>User</th><th>Action</th><th>Description</th><th>Related record</th></tr></thead>
            <tbody>
              {visibleEntries.map(entry => (
                <tr key={entry._id}>
                  <td>{entry.createdAt ? new Date(entry.createdAt).toLocaleString() : "—"}</td>
                  <td>{users.find(user => user.id === entry.userId)?.name || entry.userId || "System"}</td>
                  <td>{entry.action}</td>
                  <td>{entry.description}</td>
                  <td>{entry.relatedModel ? `${entry.relatedModel} · ${entry.relatedId || "—"}` : entry.incidentId || "—"}</td>
                </tr>
              ))}
              {!visibleEntries.length && <tr><td colSpan="5">No audit events match the search.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default AuditLogs;
