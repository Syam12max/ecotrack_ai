import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { AlertTriangle, ShieldCheck, Clock3 } from "lucide-react";
import api from "../../services/api";
import { getStoredUser } from "../../services/authService";
import StatCard from "../../components/common/StatCard";

function getRecords(response) {
  const records = response?.data?.data ?? response?.data;
  return Array.isArray(records) ? records : [];
}

function getPayload(response) {
  return response?.data?.data ?? response?.data ?? null;
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function countBy(records, getKey) {
  const counts = new Map();
  records.forEach(record => {
    const key = getKey(record);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  });
  return Array.from(counts, ([name, value]) => ({ name, value }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

function Analytics() {
  const [snapshot, setSnapshot] = useState(null);
  const [granularity, setGranularity] = useState("monthly");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [analyticsErrors, setAnalyticsErrors] = useState({});
  const user = getStoredUser() || {};
  const canViewTaskStats = ["admin", "analyst", "forest_officer"].includes(user.role);
  const canViewOfficerStats = ["admin", "analyst"].includes(user.role);

  const loadData = useCallback(async signal => {
    setLoading(true);
    setError("");
    const params = {
      from: startDate || undefined,
      to: endDate || undefined
    };
    const optionalRequest = async (path, enabled = true) => {
      if (!enabled) return { data: null, error: "" };
      try {
        return { data: await api.get(path, { params, signal }), error: "" };
      } catch (requestError) {
        return {
          data: null,
          error: requestError.response?.data?.message || `${path} could not be loaded.`
        };
      }
    };
    try {
      const [
        forestResponse,
        incidentResponse,
        predictionResponse,
        incidentsSummary,
        monthlyReports,
        categoryStatistics,
        taskStatistics,
        officerActivity
      ] = await Promise.all([
        api.get("/gis/forests", { signal }),
        api.get("/gis/incidents", { signal }),
        api.get("/ai/predictions", { signal }),
        optionalRequest("/analytics/incidents"),
        optionalRequest("/analytics/monthly-reports"),
        optionalRequest("/analytics/incidents/categories"),
        optionalRequest("/analytics/tasks", canViewTaskStats),
        optionalRequest("/analytics/officers", canViewOfficerStats)
      ]);
      setSnapshot({
        forests: getRecords(forestResponse),
        incidents: getRecords(incidentResponse),
        predictions: getRecords(predictionResponse),
        incidentSummary: incidentsSummary.data ? getPayload(incidentsSummary.data) : null,
        monthlyReports: monthlyReports.data ? getRecords(monthlyReports.data) : null,
        categoryStatistics: categoryStatistics.data ? getRecords(categoryStatistics.data) : null,
        taskStatistics: taskStatistics.data ? getPayload(taskStatistics.data) : null,
        officerActivity: officerActivity.data ? getRecords(officerActivity.data) : null
      });
      setAnalyticsErrors({
        incidents: incidentsSummary.error,
        monthly: monthlyReports.error,
        categories: categoryStatistics.error,
        tasks: taskStatistics.error,
        officers: officerActivity.error
      });
    } catch (requestError) {
      if (signal.aborted) return;
      setSnapshot(null);
      setError(
        requestError.response?.data?.message ||
        "Analytics data could not be loaded from the backend."
      );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [canViewOfficerStats, canViewTaskStats, endDate, startDate]);

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData, retry]);

  const filteredIncidents = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.incidents.filter(item => {
      const date = parseDate(item.reportedAt || item.createdAt);
      if (!date) return false;
      const day = date.toISOString().slice(0, 10);
      return (!startDate || day >= startDate) && (!endDate || day <= endDate);
    });
  }, [snapshot, startDate, endDate]);

  const filteredPredictions = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.predictions.filter(item => {
      const date = parseDate(item.createdAt);
      if (!date) return false;
      const day = date.toISOString().slice(0, 10);
      return (!startDate || day >= startDate) && (!endDate || day <= endDate);
    });
  }, [snapshot, startDate, endDate]);

  const incidentTrend = useMemo(() => {
    const groups = new Map();
    filteredIncidents.forEach(item => {
      const date = parseDate(item.reportedAt || item.createdAt);
      if (!date) return;
      const key = granularity === "yearly"
        ? String(date.getFullYear())
        : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      groups.set(key, (groups.get(key) || 0) + 1);
    });
    return Array.from(groups, ([name, incidents]) => ({ name, incidents }))
      .sort((left, right) => left.name.localeCompare(right.name));
  }, [filteredIncidents, granularity]);

  const coverage = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.forests
      .filter(forest => Number.isFinite(Number(forest.areaHectares)) && Number(forest.areaHectares) > 0)
      .slice(0, 12)
      .map(forest => ({
        name: forest.name || forest.forestName || forest._id,
        hectares: Number(forest.areaHectares)
      }));
  }, [snapshot]);

  const health = useMemo(() => countBy(
    snapshot?.forests || [],
    forest => typeof forest.healthStatus === "string" && forest.healthStatus.trim()
      ? forest.healthStatus.trim().toLowerCase()
      : null
  ), [snapshot]);

  const detections = useMemo(() => countBy(
    filteredPredictions,
    item => item.detectionType || null
  ), [filteredPredictions]);

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Evidence-led insights</div>
          <h1>Forest analytics</h1>
          <p>Charts include only records and measurements returned by the connected API.</p>
        </div>
        <button type="button" className="secondary-btn" onClick={() => setRetry(value => value + 1)} disabled={loading}>
          Retry / refresh
        </button>
      </div>

      <div className="report-filters">
        <label>Trend grouping
          <select value={granularity} onChange={event => setGranularity(event.target.value)}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        <label>From
          <input type="date" value={startDate} max={endDate || undefined} onChange={event => setStartDate(event.target.value)} />
        </label>
        <label>To
          <input type="date" value={endDate} min={startDate || undefined} onChange={event => setEndDate(event.target.value)} />
        </label>
        <span>{filteredIncidents.length} incidents · {filteredPredictions.length} AI analyses in range</span>
      </div>

      {snapshot?.incidentSummary && (
        <div className="stats-grid">
          <StatCard title="Reported incidents" value={snapshot.incidentSummary.total} subtitle="Server-side database count" icon={AlertTriangle} color="orange" />
          <StatCard title="Verified" value={snapshot.incidentSummary.byVerification?.find(item => item.status === "verified")?.count || 0} subtitle="Verified incident reports" icon={ShieldCheck} color="green" />
          <StatCard title="Awaiting review" value={snapshot.incidentSummary.byVerification?.find(item => item.status === "pending")?.count || 0} subtitle="Pending or legacy reports" icon={Clock3} color="blue" />
        </div>
      )}

      {error && <div className="connection-warning" role="alert">{error}</div>}
      {Object.values(analyticsErrors).some(Boolean) && (
        <div className="connection-warning" role="alert">
          Some database analytics are unavailable: {Object.values(analyticsErrors).filter(Boolean).join(" ")}
        </div>
      )}
      {loading ? (
        <div className="loading-state" role="status">Loading forest analytics…</div>
      ) : error ? null : (
        <div className="analytics-grid">
          <section className="content-card">
            <div className="card-heading"><div><h2>Forest coverage</h2><p>Recorded hectares for up to 12 forest areas</p></div></div>
            {coverage.length ? (
              <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={coverage}><CartesianGrid stroke="#26363e" strokeDasharray="3 4" vertical={false} /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 9 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 10 }} /><Tooltip /><Bar dataKey="hectares" name="Hectares" fill="#67c58b" radius={[4, 4, 0, 0]} /></BarChart>
              </ResponsiveContainer></div>
            ) : <div className="empty-state">No forest area measurements are available.</div>}
          </section>

          <section className="content-card">
            <div className="card-heading"><div><h2>Incident trend</h2><p>Reported incidents grouped by {granularity} period</p></div></div>
            {incidentTrend.length ? (
              <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={incidentTrend}><CartesianGrid stroke="#26363e" strokeDasharray="3 4" vertical={false} /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 9 }} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 10 }} /><Tooltip /><Bar dataKey="incidents" name="Incidents" fill="#f1b85b" radius={[4, 4, 0, 0]} /></BarChart>
              </ResponsiveContainer></div>
            ) : <div className="empty-state">No dated incident records match this range.</div>}
          </section>

          <section className="content-card">
            <div className="card-heading"><div><h2>Forest health status</h2><p>Explicit health labels recorded on forest documents</p></div></div>
            {health.length ? (
              <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={health} dataKey="value" nameKey="name" outerRadius={90} label /><Tooltip /><Legend /></PieChart>
              </ResponsiveContainer></div>
            ) : <div className="empty-state">Health status has not been reported for forest records.</div>}
          </section>

          <section className="content-card">
            <div className="card-heading"><div><h2>AI detections</h2><p>Stored model results in the selected date range</p></div></div>
            {detections.length ? (
              <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={detections} dataKey="value" nameKey="name" outerRadius={90} label /><Tooltip /><Legend /></PieChart>
              </ResponsiveContainer></div>
            ) : <div className="empty-state">No stored AI prediction records match this range.</div>}
          </section>

          <section className="content-card">
            <div className="card-heading"><div><h2>Monthly incident reports</h2><p>Server-side aggregation of saved incident records</p></div></div>
            {snapshot.monthlyReports?.length ? (
              <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={snapshot.monthlyReports.map(item => ({ name: item.month, incidents: item.incidents, highRisk: item.highRisk }))}>
                  <CartesianGrid stroke="#26363e" strokeDasharray="3 4" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 9 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 10 }} />
                  <Tooltip /><Legend />
                  <Bar dataKey="incidents" name="Incidents" fill="#f1b85b" />
                  <Bar dataKey="highRisk" name="High-risk incidents" fill="#d8795b" />
                </BarChart>
              </ResponsiveContainer></div>
            ) : <div className="empty-state">No monthly incident records match this range.</div>}
          </section>

          <section className="content-card">
            <div className="card-heading"><div><h2>Incident categories</h2><p>Counts are aggregated by the backend from MongoDB records</p></div></div>
            {snapshot.categoryStatistics?.length ? (
              <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={snapshot.categoryStatistics.map(item => ({ name: item.category || "Unclassified", incidents: item.count, highRisk: item.highRisk }))}>
                  <CartesianGrid stroke="#26363e" strokeDasharray="3 4" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 9 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 10 }} />
                  <Tooltip /><Legend />
                  <Bar dataKey="incidents" name="Incidents" fill="#67c58b" />
                  <Bar dataKey="highRisk" name="High-risk incidents" fill="#d8795b" />
                </BarChart>
              </ResponsiveContainer></div>
            ) : <div className="empty-state">No incident category statistics are available.</div>}
          </section>

          {canViewTaskStats && (
            <section className="content-card">
              <div className="card-heading">
                <div><h2>Field task completion</h2><p>Completion rate: {snapshot.taskStatistics ? `${(snapshot.taskStatistics.completionRate * 100).toFixed(1)}%` : "Not available"}</p></div>
              </div>
              {snapshot.taskStatistics?.byStatus?.length ? (
                <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%">
                  <BarChart data={snapshot.taskStatistics.byStatus.map(item => ({ name: item.status.replace(/_/g, " "), tasks: item.count }))}>
                    <CartesianGrid stroke="#26363e" strokeDasharray="3 4" vertical={false} />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 9 }} />
                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#91a4aa", fontSize: 10 }} />
                    <Tooltip /><Bar dataKey="tasks" name="Tasks" fill="#45d6cb" />
                  </BarChart>
                </ResponsiveContainer></div>
              ) : <div className="empty-state">No field task statistics are available.</div>}
            </section>
          )}

          {canViewOfficerStats && (
            <section className="content-card">
              <div className="card-heading"><div><h2>Officer activity</h2><p>Based on recorded field-task audit events and completed assignments</p></div></div>
              {snapshot.officerActivity?.length ? (
                <div className="table-scroll"><table>
                  <thead><tr><th>Officer</th><th>Activity events</th><th>Tasks completed</th><th>Last activity</th></tr></thead>
                  <tbody>{snapshot.officerActivity.map(item => (
                    <tr key={item.userId}>
                      <td>{item.name || item.email || item.userId}</td>
                      <td>{item.activityCount}</td>
                      <td>{item.completedTasks}</td>
                      <td>{item.lastActivity ? new Date(item.lastActivity).toLocaleString() : "—"}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              ) : <div className="empty-state">No officer activity records are available.</div>}
            </section>
          )}
        </div>
      )}
    </section>
  );
}

export default Analytics;
