import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

const cards = [
  { key: 'forests', label: 'Forest Areas', className: 'green' },
  { key: 'wildlife', label: 'Wildlife Records', className: 'amber' },
  { key: 'inspections', label: 'Inspections', className: 'blue' },
  { key: 'gisFeatures', label: 'GIS Features', className: 'purple' },
];

const quickActions = [
  { to: '/forests', label: 'Forest records', description: 'Manage forest areas', roles: ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'] },
  { to: '/wildlife', label: 'Wildlife records', description: 'Review species records', roles: ['Admin', 'Wildlife Officer', 'Forest Officer'] },
  { to: '/inspections', label: 'Inspections', description: 'Open monitoring work', roles: ['Admin', 'Forest Officer', 'Forest Inspector'] },
  { to: '/gis', label: 'GIS map', description: 'Explore mapped features', roles: ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'] },
];

function getPendingInspectionCount(rows) {
  return rows.reduce((total, row) => (
    ['Scheduled', 'In Progress'].includes(row._id) ? total + row.count : total
  ), 0);
}

function getStatusCount(rows, status) {
  return rows.find((row) => row._id === status)?.count ?? 0;
}

function StatusChart({ title, rows }) {
  const maximum = Math.max(...rows.map((row) => row.count), 1);
  return (
    <section className="panel chart-panel">
      <h2>{title}</h2>
      {!rows.length && <p className="empty-state">No data available.</p>}
      {rows.map((row) => (
        <div className="chart-row" key={row._id || 'Unspecified'}>
          <span>{row._id || 'Unspecified'}</span>
          <div className="chart-track"><div className="chart-bar" style={{ width: `${(row.count / maximum) * 100}%` }} /></div>
          <strong>{row.count}</strong>
        </div>
      ))}
    </section>
  );
}

function RecentRecordsPanel({ title, records, emptyMessage }) {
  return (
    <section className="panel activity-panel">
      <h2>{title}</h2>
      {!records.length && <p className="empty-state">{emptyMessage}</p>}
      <ol className="activity-list">
        {records.map((record) => (
          <li key={record.id}>
            <span className="activity-type">{record.type}</span>
            <div>
              <strong>{record.title}</strong>
              <small>{record.detail || 'Record created'} · {new Date(record.at).toLocaleString()}</small>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const pendingInspections = getPendingInspectionCount(summary?.inspectionsByStatus || []);
  const criticalForests = getStatusCount(summary?.forestsByStatus || [], 'Critical');
  const atRiskForests = getStatusCount(summary?.forestsByStatus || [], 'At Risk');
  const recentActivities = summary?.recentActivities || [];

  useEffect(() => {
    let active = true;
    api.get('/dashboard/summary')
      .then((data) => { if (active) setSummary(data); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <div>
      <div className="page-heading">
        <div><p className="eyebrow">Overview</p><h1>Management Dashboard</h1></div>
        <span className="role-badge">{user?.role} view</span>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {loading ? <p className="loading-state" role="status">Loading dashboard…</p> : summary && (
        <>
          <section className="panel quick-actions" aria-label="Quick actions">
            <div className="quick-actions-heading">
              <div><p className="eyebrow">Workspace</p><h2>Quick access</h2></div>
              <p>Go directly to the tools available for your role.</p>
            </div>
            <div className="quick-actions-grid">
              {quickActions.filter((action) => action.roles.includes(user?.role)).map((action) => (
                <Link className="quick-action" key={action.to} to={action.to}>
                  <span><strong>{action.label}</strong><small>{action.description}</small></span>
                  <svg className="quick-action-arrow" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </Link>
              ))}
            </div>
          </section>
          <div className="stats-grid">
            {cards.map((card) => (
              <article className={`stat-card ${card.className}`} key={card.key}>
                <span>{card.label}</span>
                <strong>{summary[card.key] ?? 0}</strong>
              </article>
            ))}
            <article className="stat-card red"><span>Reported incidents</span><strong>{summary.incidents?.total ?? 0}</strong></article>
            {user?.role !== 'Wildlife Officer' && (
              <article className="stat-card amber">
                <span>Pending inspections</span>
                <strong>{pendingInspections}</strong>
              </article>
            )}
          </div>
          <section className="panel dashboard-alerts" aria-labelledby="dashboard-alerts-heading">
            <h2 id="dashboard-alerts-heading">Important alerts</h2>
            {criticalForests || atRiskForests || summary.incidents?.total ? (
              <ul className="dashboard-alert-list">
                {criticalForests > 0 && <li className="dashboard-alert dashboard-alert-critical"><strong>Critical forests</strong><span>{criticalForests}</span></li>}
                {atRiskForests > 0 && <li className="dashboard-alert dashboard-alert-warning"><strong>Forests at risk</strong><span>{atRiskForests}</span></li>}
                {summary.incidents?.total > 0 && <li className="dashboard-alert dashboard-alert-incident"><strong>Recorded incidents</strong><span>{summary.incidents.total}</span></li>}
              </ul>
            ) : (
              <p className="empty-state">No critical forest statuses or incidents in the available dashboard summary.</p>
            )}
          </section>
          <div className="dashboard-grid">
            <StatusChart title="Forest status" rows={summary.forestsByStatus || []} />
            <StatusChart title="Inspection status" rows={summary.inspectionsByStatus || []} />
            {user?.role !== 'Forest Inspector' && (
              <StatusChart
                title="Wildlife activity"
                rows={[
                  { _id: 'Wildlife records', count: summary.wildlife ?? 0 },
                  { _id: 'Records with conflicts/incidents', count: summary.incidents?.wildlife ?? 0 },
                ]}
              />
            )}
          </div>
          <div className="dashboard-record-grid">
            <RecentRecordsPanel
              title="Recent forest records"
              records={recentActivities.filter((activity) => activity.type === 'Forest')}
              emptyMessage="No recent forest records in the available dashboard feed."
            />
            <RecentRecordsPanel
              title="Recent inspection reports"
              records={recentActivities.filter((activity) => activity.type === 'Inspection')}
              emptyMessage="No recent inspection records in the available dashboard feed."
            />
          </div>
          <section className="panel">
            <h2>Signed-in role</h2>
            <p>{user?.name} is currently operating as <strong>{user?.role}</strong>. Counts and activity are limited to data available to this role.</p>
          </section>
        </>
      )}
    </div>
  );
}

export default Dashboard;
