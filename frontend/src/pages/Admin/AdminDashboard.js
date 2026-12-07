import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ShieldCheck, Users } from "lucide-react";
import StatCard from "../../components/common/StatCard";
import api from "../../services/api";
import { getStoredUser } from "../../services/authService";
import { ROLES } from "../../roleAccess";

function getData(response) {
  return response?.data?.data ?? response?.data ?? null;
}

function AdminDashboard() {
  const [summary, setSummary] = useState(null);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const isSuperAdmin = getStoredUser()?.role === ROLES.SUPER_ADMIN;

  useEffect(() => {
    if (!isSuperAdmin) return undefined;

    const controller = new AbortController();
    Promise.all([
      api.get("/admin/summary", { signal: controller.signal }),
      api.get("/admin/roles", { signal: controller.signal })
    ]).then(([summaryResponse, rolesResponse]) => {
      setSummary(getData(summaryResponse));
      setRoles(Array.isArray(getData(rolesResponse)) ? getData(rolesResponse) : []);
    }).catch(requestError => {
      if (!controller.signal.aborted) {
        setError(requestError.response?.data?.message || "Administration data could not be loaded.");
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [isSuperAdmin]);

  if (!isSuperAdmin) {
    return (
      <section>
        <div className="page-heading">
          <div>
            <div className="eyebrow">Access and governance</div>
            <h1>Administration</h1>
            <p>Administrative summaries are available to Super Admin accounts.</p>
          </div>
          <div className="form-actions">
            <Link className="secondary-btn" to="/users">Manage users</Link>
            <Link className="primary-btn" to="/audit-logs">Open audit logs</Link>
          </div>
        </div>
      </section>
    );
  }

  if (loading) return <div className="loading-state" role="status">Loading administration dashboard…</div>;
  if (error) return <div className="connection-warning" role="alert">{error}</div>;
  if (!summary) return <div className="empty-state">No administration summary was returned.</div>;

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Access and governance</div>
          <h1>Administration</h1>
          <p>Manage existing EcoTrack accounts, fixed roles, and audit history.</p>
        </div>
        <div className="form-actions">
          <Link className="secondary-btn" to="/users">Manage users</Link>
          <Link className="primary-btn" to="/audit-logs">Open audit logs</Link>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard title="Total users" value={summary.users?.total ?? 0} subtitle="Existing User records" icon={Users} color="blue" />
        <StatCard title="Active users" value={summary.users?.active ?? 0} subtitle="Accounts able to sign in" icon={ShieldCheck} color="green" />
        <StatCard title="Inactive users" value={summary.users?.inactive ?? 0} subtitle="Deactivated accounts" icon={Users} color="orange" />
        <StatCard title="Recent activity" value={summary.recentActivity?.length ?? 0} subtitle="Latest audit events returned" icon={Activity} color="purple" />
      </div>

      <div className="dashboard-grid">
        <section className="content-card">
          <div className="card-heading"><div><h2>Existing roles</h2><p>Role assignments are managed through the existing User model and authorization middleware.</p></div></div>
          {roles.map(item => (
            <div className="result-row" key={item.role}>
              <span><strong>{item.role}</strong><br />{item.description}</span>
              <span>{summary.roles?.find(role => role.role === item.role)?.count ?? 0} users</span>
            </div>
          ))}
        </section>
        <section className="content-card">
          <div className="card-heading"><div><h2>Recent audit activity</h2><p>Persisted events from the existing audit_logs collection.</p></div></div>
          {summary.recentActivity?.length ? summary.recentActivity.map(item => (
            <div className="result-row" key={item._id}>
              <span>{item.description}</span>
              <strong>{item.createdAt ? new Date(item.createdAt).toLocaleString() : item.action}</strong>
            </div>
          )) : <div className="empty-state">No audit events have been recorded.</div>}
        </section>
      </div>
    </section>
  );
}

export default AdminDashboard;
