import React, { useCallback, useEffect, useState } from "react";
import {
  Trees,
  AlertTriangle,
  ScanSearch,
  HeartPulse,
  Flame,
  Map,
  AreaChart
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid
} from "recharts";
import { Link } from "react-router-dom";
import StatCard from "../../components/common/StatCard";
import { getStoredUser } from "../../services/authService";
import api from "../../services/api";
import { canAccessRoute } from "../../roleAccess";

function getRecords(response) {
  const records = response?.data?.data ?? response?.data;
  return Array.isArray(records) ? records : [];
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getIncidentTrend(incidents) {
  const now = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    const count = incidents.filter(item => {
      const createdAt = new Date(item.createdAt);
      return !Number.isNaN(createdAt.getTime()) &&
        createdAt.getFullYear() === monthDate.getFullYear() &&
        createdAt.getMonth() === monthDate.getMonth();
    }).length;

    return {
      month: monthDate.toLocaleDateString(undefined, { month: "short" }),
      incidents: count
    };
  });
}

function getArea(forest) {
  return toNumber(forest.areaHectares);
}

function predictionMatches(prediction, terms) {
  const labels = [
    prediction.detectionType,
    ...(Array.isArray(prediction.detectedObjects)
      ? prediction.detectedObjects.map(item => item?.label)
      : [])
  ].filter(Boolean).map(value => String(value).toLowerCase().replace(/[_-]+/g, " "));
  return labels.some(label => terms.some(term => label.includes(term)));
}

function Dashboard() {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requestNumber, setRequestNumber] = useState(0);
  const user = getStoredUser() || {};
  const role = user.role;
  const canLoadDashboardData = ["/forests", "/incidents", "/predictions"]
    .every(path => canAccessRoute(role, path));

  const loadDashboard = useCallback(async signal => {
    setLoading(true);
    setError("");

    try {
      const [forestResponse, incidentResponse, predictionResponse, aiHealthResponse] = await Promise.all([
        api.get("/gis/forests", { signal }),
        api.get("/gis/incidents", { signal }),
        api.get("/ai/predictions", { signal }),
        api.get("/health/ai", { signal }).catch(() => null)
      ]);

      if (signal.aborted) return;
      setSnapshot({
        forests: getRecords(forestResponse),
        incidents: getRecords(incidentResponse),
        predictions: getRecords(predictionResponse),
        aiServiceAvailable: aiHealthResponse?.data?.modelAvailable === true,
        aiServiceMode: aiHealthResponse?.data?.mode || "unavailable",
        aiServiceMessage: aiHealthResponse?.data?.message || "Cannot connect to the Python AI service."
      });
    } catch (requestError) {
      if (signal.aborted) return;
      setSnapshot(null);
      setError(
        requestError.response?.data?.message ||
        "Dashboard data could not be loaded. Confirm the API and database are available."
      );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canLoadDashboardData) return undefined;

    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [canLoadDashboardData, loadDashboard, requestNumber, role]);

  const retry = () => setRequestNumber(current => current + 1);
  const operationLinks = [
    { path: "/ai-analysis", label: "Analyse a forest image", icon: ScanSearch },
    { path: "/gis-map", label: "Explore the GIS map", icon: Map },
    { path: "/incidents", label: "Review incidents", icon: Flame },
    { path: "/predictions", label: "View AI predictions", icon: Trees },
    { path: "/field-operations", label: "Open field operations", icon: AlertTriangle }
  ].filter(item => canAccessRoute(user.role, item.path));

  if (!canLoadDashboardData) {
    return (
      <div>
        <div className="page-heading">
          <div>
            <div className="eyebrow">Operational overview</div>
            <h1>Forest intelligence</h1>
            <p>Your role-specific dashboard is being prepared.</p>
          </div>
        </div>
        <section className="content-card">
          <div className="empty-state">Dashboard summaries are not available for this role yet.</div>
        </section>
      </div>
    );
  }

  if (loading) {
    return <div className="loading-state" role="status">Loading verified forest intelligence data…</div>;
  }

  const criticalAlerts = snapshot?.incidents.filter(item =>
    ["high", "critical", "severe"].includes(
      String(item.severity || "").toLowerCase()
    )
  ) || [];

  return (
    <div>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Operational overview</div>
          <h1>Forest intelligence</h1>
          <p>Monitor coverage, ecosystem health, field incidents and AI analysis.</p>
        </div>
        {canAccessRoute(user.role, "/ai-analysis") && (
          <Link to="/ai-analysis" className="primary-btn">
            <ScanSearch size={16} /> New AI analysis
          </Link>
        )}
      </div>

      {error ? (
        <section className="connection-warning" role="alert">
          <strong>Live data unavailable</strong>
          {error}
          <div style={{ marginTop: 12 }}>
            <button type="button" className="secondary-btn" onClick={retry}>Retry connection</button>
          </div>
        </section>
      ) : (
        <>
          <div className="stats-grid">
            <StatCard title="Forest areas" value={snapshot.forests.length}
              subtitle="Registered in the database" icon={Trees} color="green" />
            <StatCard
              title="Forest coverage"
              value={(() => {
                const areas = snapshot.forests.map(getArea).filter(value => value !== null);
                return areas.length
                  ? `${areas.reduce((sum, area) => sum + area, 0).toLocaleString()} ha`
                  : "Not reported";
              })()}
              subtitle="Based on reported area records" icon={AreaChart} color="blue" />
            <StatCard
              title="Active incidents"
              value={snapshot.incidents.filter(item =>
                ["new", "reported", "open", "active", "investigating", "in progress", "in_progress"].includes(
                  String(item.status || "").toLowerCase()
                )
              ).length}
              subtitle="Unresolved incident records" icon={AlertTriangle} color="orange" />
            <StatCard title="Total incidents" value={snapshot.incidents.length}
              subtitle="All returned incident records" icon={AlertTriangle} color="orange" />
            <StatCard title="AI predictions" value={snapshot.predictions.length}
              subtitle="Stored analysis records" icon={ScanSearch} color="purple" />
            <StatCard
              title="Fire detections"
              value={snapshot.predictions.filter(item => predictionMatches(item, ["fire", "wildfire", "smoke"])).length}
              subtitle="Stored model labels" icon={Flame} color="orange" />
            <StatCard
              title="Wildlife detections"
              value={snapshot.predictions.filter(item => predictionMatches(item, ["wildlife", "animal"])).length}
              subtitle="Stored model labels" icon={Trees} color="green" />
            <StatCard
              title="Deforestation alerts"
              value={snapshot.predictions.filter(item => predictionMatches(item, ["deforestation", "logging", "tree cut", "tree loss"])).length}
              subtitle="Stored model labels" icon={AlertTriangle} color="orange" />
            <StatCard
              title="Forest health"
              value={(() => {
                const scores = snapshot.forests
                  .map(item => toNumber(item.healthScore ?? item.health))
                  .filter(value => value !== null);
                return scores.length
                  ? `${Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)}%`
                  : "Not reported";
              })()}
              subtitle="Average of available health scores" icon={HeartPulse} color="green" />
            <StatCard
              title="High-risk areas"
              value={snapshot.forests.filter(item =>
                ["high", "critical", "severe"].includes(
                  String(item.riskLevel ?? item.risk ?? "").toLowerCase()
                )
              ).length}
              subtitle="Areas flagged in forest records" icon={Flame} color="orange" />
          </div>

          <div className="dashboard-grid">
            <section className="content-card">
              <div className="card-heading">
                <div>
                  <h3>Incident trend</h3>
                  <p>Monthly incident records from the last six months</p>
                </div>
                <span className="status-pill">Database records</span>
              </div>
              {snapshot.incidents.length ? (
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={getIncidentTrend(snapshot.incidents)}>
                      <CartesianGrid stroke="#26363e" strokeDasharray="3 4" vertical={false} />
                      <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 10 }} />
                      <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{ background: "#132027", border: "1px solid #26363e", borderRadius: 8 }}
                        labelStyle={{ color: "#edf5f5" }}
                      />
                      <Bar dataKey="incidents" name="Incidents" fill="#45d6cb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="empty-state">No incident records are available to chart.</div>
              )}
            </section>

            <section className="content-card">
              <div className="card-heading">
                <div>
                  <h3>Forest coverage by area</h3>
                  <p>Only forests with a recorded area are included</p>
                </div>
              </div>
              {snapshot.forests.some(forest => getArea(forest) !== null) ? (
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={snapshot.forests
                        .filter(forest => getArea(forest) !== null)
                        .slice(0, 8)
                        .map(forest => ({
                          name: forest.name || forest.forestName || forest._id,
                          area: getArea(forest)
                        }))}
                    >
                      <CartesianGrid stroke="#26363e" strokeDasharray="3 4" vertical={false} />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 9 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{ background: "#132027", border: "1px solid #26363e", borderRadius: 8 }}
                        labelStyle={{ color: "#edf5f5" }}
                      />
                      <Bar dataKey="area" name="Area (ha)" fill="#67c58b" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="empty-state">Forest area measurements have not been reported.</div>
              )}
            </section>
          </div>

          <div className="dashboard-grid">
            <section className="content-card">
              <div className="card-heading">
                <div>
                  <h3>Recent incidents</h3>
                  <p>Latest records reported by the backend</p>
                </div>
                {canAccessRoute(user.role, "/incidents") && (
                  <Link to="/incidents" className="secondary-btn">View incidents</Link>
                )}
              </div>
              {snapshot.incidents.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr><th>Incident</th><th>Category</th><th>Severity</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {snapshot.incidents.slice(0, 5).map((item, index) => (
                        <tr key={item._id || `${item.category}-${index}`}>
                          <td>{item._id || "—"}</td>
                          <td>{item.category || item.type || "Unclassified"}</td>
                          <td>{item.severity || "Not reported"}</td>
                          <td>{item.status || "Not reported"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-state">No incident records are available.</div>
              )}
            </section>

            {operationLinks.length > 0 && (
              <section className="content-card">
                <div className="card-heading">
                  <div>
                    <h3>Operations</h3>
                    <p>Open a workspace module</p>
                  </div>
                </div>
                <div className="quick-actions">
                  {operationLinks.map(({ path, label, icon: Icon }) => (
                    <Link to={path} key={path}><Icon size={17} /> {label}</Link>
                  ))}
                </div>
              </section>
            )}
          </div>

          <section className="content-card">
            <div className="card-heading">
              <div>
                <h3>Critical alerts</h3>
                <p>Incidents explicitly marked high, critical, or severe</p>
              </div>
            </div>
            {criticalAlerts.length ? (
              criticalAlerts.slice(0, 5).map((item, index) => (
                <div className="result-row" key={item._id || `alert-${index}`}>
                  <span>{item.category || item.type || "Unclassified incident"}</span>
                  <strong>{item.severity} · {item.status || "Status not reported"}</strong>
                </div>
              ))
            ) : (
              <div className="empty-state">No incidents are marked high or critical in the available records.</div>
            )}
          </section>

          <section className="content-card">
            <div className="card-heading">
              <div>
                <h3>Recent AI analysis</h3>
                <p>Analysis history returned by the backend</p>
              </div>
              {canAccessRoute(user.role, "/ai-history") && (
                <Link to="/ai-history" className="secondary-btn">Open history</Link>
              )}
            </div>
            {snapshot.predictions.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr><th>Detection</th><th>Confidence</th><th>Model</th><th>Status</th><th>Date</th></tr>
                  </thead>
                  <tbody>
                    {snapshot.predictions.slice(0, 5).map((item, index) => (
                      <tr key={item._id || `${item.detectionType}-${index}`}>
                        <td>{item.detectionType || "Unclassified"}</td>
                        <td>{toNumber(item.confidence) === null ? "—" : `${(Number(item.confidence) * 100).toFixed(1)}%`}</td>
                        <td>{item.modelName || "—"}</td>
                        <td>{item.analysisStatus || "—"}</td>
                        <td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No AI analyses have been recorded.</div>
            )}
          </section>
          <div className="system-status-row">
            <p className="system-indicator"><span className="system-indicator-dot" /> Forest, incident, and prediction records loaded from the API</p>
            <p className={`service-status${snapshot.aiServiceAvailable ? " is-available" : " is-unavailable"}`} role="status">
              AI model service {snapshot.aiServiceAvailable ? "available" : "unavailable"}
              {!snapshot.aiServiceAvailable && (
                <span> · {snapshot.aiServiceMode === "development"
                  ? `Development mode: ${snapshot.aiServiceMessage}`
                  : snapshot.aiServiceMessage}</span>
              )}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export default Dashboard;
