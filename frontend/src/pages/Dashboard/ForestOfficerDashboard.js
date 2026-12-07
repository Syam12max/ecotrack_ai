import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ClipboardList, Map as MapIcon, Trees } from "lucide-react";
import StatCard from "../../components/common/StatCard";
import api from "../../services/api";
import { getStoredUser } from "../../services/authService";
import { getIncidents } from "../../services/gisService";
import { getFieldTasks } from "../../services/fieldTaskService";
import { getNotificationHistory } from "../../services/notificationService";
import { canAccessRoute, ROLES } from "../../roleAccess";

function getPayload(response) {
  return response?.data?.data ?? response?.data ?? response;
}

function getRecords(response) {
  const records = getPayload(response);
  return Array.isArray(records) ? records : [];
}

function getReferenceId(value) {
  const id = typeof value === "string" ? value : value?._id;
  return id == null ? "" : String(id);
}

function isWildlifePrediction(prediction) {
  const labels = [
    prediction.detectionType,
    ...(Array.isArray(prediction.detectedObjects)
      ? prediction.detectedObjects.map(item => item?.label)
      : [])
  ].filter(Boolean).map(value => String(value).toLowerCase().replace(/[_-]+/g, " "));
  return labels.some(label => label.includes("wildlife") || label.includes("animal"));
}

function getRequestError(error, fallback) {
  return error.response?.data?.message || fallback;
}

function ForestOfficerDashboard() {
  const user = getStoredUser() || {};
  const role = user.role;
  const userId = user.id || user._id;
  const isForestOfficer = role === ROLES.FOREST_OFFICER;
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sectionErrors, setSectionErrors] = useState({});
  const [requestNumber, setRequestNumber] = useState(0);

  const loadDashboard = useCallback(async signal => {
    setLoading(true);
    setError("");
    setSectionErrors({});

    if (!userId) {
      setError("Your account details are unavailable. Sign in again to load assigned work.");
      setLoading(false);
      return;
    }

    try {
      const [taskResponse, incidentResponse, predictionResult, notificationResult] = await Promise.all([
        getFieldTasks({ status: "all", assignedTo: userId }, signal),
        getIncidents("all", signal),
        api.get("/ai/predictions", { signal })
          .then(response => ({ response, error: "" }))
          .catch(requestError => ({
            response: null,
            error: getRequestError(requestError, "Wildlife predictions could not be loaded.")
          })),
        getNotificationHistory({ limit: 5 }, signal)
          .then(response => ({ response, error: "" }))
          .catch(requestError => ({
            response: null,
            error: getRequestError(requestError, "Notifications could not be loaded.")
          }))
      ]);

      if (signal.aborted) return;

      const tasks = getRecords(taskResponse);
      const forestIds = Array.from(new Set(
        tasks.map(task => getReferenceId(task.forestId)).filter(Boolean)
      ));
      const forestResponses = await Promise.all(
        forestIds.map(id => api.get(`/gis/forests/${encodeURIComponent(id)}`, { signal }))
      );

      if (signal.aborted) return;

      setSnapshot({
        tasks,
        incidents: getRecords(incidentResponse),
        forests: forestResponses.map(getPayload).filter(Boolean),
        predictions: getRecords(predictionResult.response),
        notifications: getRecords(notificationResult.response)
      });
      setSectionErrors({
        wildlife: predictionResult.error,
        notifications: notificationResult.error
      });
    } catch (requestError) {
      if (signal.aborted) return;
      setSnapshot(null);
      setError(getRequestError(requestError, "Forest Officer dashboard data could not be loaded."));
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!isForestOfficer) return undefined;

    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [isForestOfficer, loadDashboard, requestNumber, role]);

  const taskStatusCounts = useMemo(() => {
    const counts = new Map();
    (snapshot?.tasks || []).forEach(task => {
      const status = task.status || "unreported";
      counts.set(status, (counts.get(status) || 0) + 1);
    });
    return Array.from(counts, ([status, count]) => ({ status, count }));
  }, [snapshot]);

  const quickLinks = [
    { path: "/gis-map", label: "GIS map", icon: MapIcon },
    { path: "/forests", label: "Forest management", icon: Trees },
    { path: "/incidents", label: "Incident management", icon: AlertTriangle },
    { path: "/field-operations", label: "Field operations", icon: ClipboardList },
    { path: "/legal", label: "Legal & compliance", icon: ClipboardList }
  ].filter(item => canAccessRoute(role, item.path));

  if (!isForestOfficer) {
    return <div className="connection-warning" role="alert">This dashboard is only available to Forest Officers.</div>;
  }

  if (loading) {
    return <div className="loading-state" role="status">Loading Forest Officer dashboard…</div>;
  }

  const retry = () => setRequestNumber(current => current + 1);

  if (error) {
    return (
      <section>
        <div className="page-heading">
          <div>
            <div className="eyebrow">Forest operations</div>
            <h1>Forest Officer dashboard</h1>
          </div>
          <button type="button" className="secondary-btn" onClick={retry}>Retry</button>
        </div>
        <div className="connection-warning" role="alert">{error}</div>
      </section>
    );
  }

  const activeIncidents = snapshot.incidents.filter(incident =>
    ["reported", "investigating", "in_progress"].includes(
      String(incident.status || "").toLowerCase().replace(/\s+/g, "_")
    )
  );
  const pendingTasks = snapshot.tasks.filter(task =>
    ["assigned", "accepted"].includes(String(task.status || "").toLowerCase())
  );
  const forestArea = snapshot.forests.reduce((total, forest) => {
    const area = Number(forest.areaHectares);
    return Number.isFinite(area) && area > 0 ? total + area : total;
  }, 0);
  const wildlifeDetections = snapshot.predictions.filter(isWildlifePrediction);

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Forest operations</div>
          <h1>Forest Officer dashboard</h1>
          <p>Assigned forests, incident status, field work and relevant notifications.</p>
        </div>
        <button type="button" className="secondary-btn" onClick={retry}>Refresh dashboard</button>
      </div>

      <div className="stats-grid">
        <StatCard title="Assigned forests" value={snapshot.forests.length}
          subtitle="Forests linked to your assigned tasks" icon={Trees} color="green" />
        <StatCard title="Assigned forest area" value={forestArea ? `${forestArea.toLocaleString()} ha` : "Not reported"}
          subtitle="Total recorded area of assigned forests" icon={MapIcon} color="blue" />
        <StatCard title="Active incidents" value={activeIncidents.length}
          subtitle="Reported, investigating or in progress" icon={AlertTriangle} color="orange" />
        <StatCard title="Pending tasks" value={pendingTasks.length}
          subtitle="Assigned or accepted tasks" icon={ClipboardList} color="purple" />
        <StatCard title="Wildlife detections" value={wildlifeDetections.length}
          subtitle="Stored AI detections" icon={Trees} color="green" />
      </div>

      <div className="dashboard-grid">
        <section className="content-card">
          <div className="card-heading"><div><h2>Assigned forest overview</h2><p>Forest records linked to your assigned tasks</p></div></div>
          {snapshot.forests.length ? snapshot.forests.map(forest => (
            <div className="result-row" key={forest._id}>
              <span><strong>{forest.name || forest.forestName || "Forest area"}</strong><br />
                {forest.district || "District not reported"} · {forest.areaHectares ?? "Area not reported"} ha</span>
              <span>{forest.healthStatus || forest.riskLevel || "Status not reported"}</span>
            </div>
          )) : <div className="empty-state">No assigned tasks are linked to forest records.</div>}
        </section>

        <section className="content-card">
          <div className="card-heading"><div><h2>Incident status</h2><p>Current incident records available to your role</p></div></div>
          {snapshot.incidents.length ? (
            <>
              {Array.from(new Set(snapshot.incidents.map(item => item.status || "Unreported"))).map(status => (
                <div className="result-row" key={status}>
                  <span>{status.replace(/_/g, " ")}</span>
                  <strong>{snapshot.incidents.filter(item => (item.status || "Unreported") === status).length}</strong>
                </div>
              ))}
              <div className="empty-state">{activeIncidents.length} active of {snapshot.incidents.length} total incidents.</div>
            </>
          ) : <div className="empty-state">No incident records are available.</div>}
        </section>
      </div>

      <div className="dashboard-grid">
        <section className="content-card">
          <div className="card-heading"><div><h2>Assigned field tasks</h2><p>Task status for your account</p></div></div>
          {taskStatusCounts.length ? taskStatusCounts.map(({ status, count }) => (
            <div className="result-row" key={status}>
              <span>{status.replace(/_/g, " ")}</span>
              <strong>{count}</strong>
            </div>
          )) : <div className="empty-state">No field tasks are assigned to you.</div>}
        </section>

        <section className="content-card">
          <div className="card-heading"><div><h2>Wildlife information</h2><p>Wildlife-related records from stored AI predictions</p></div></div>
          {sectionErrors.wildlife ? (
            <div className="connection-warning" role="alert">{sectionErrors.wildlife}</div>
          ) : wildlifeDetections.length ? wildlifeDetections.slice(0, 5).map((prediction, index) => (
            <div className="result-row" key={prediction._id || `${prediction.detectionType}-${index}`}>
              <span>{prediction.detectionType || "Wildlife detection"}</span>
              <strong>{prediction.forestId?.name || prediction.forestId || "Forest not linked"}</strong>
            </div>
          )) : <div className="empty-state">No wildlife detections are available.</div>}
        </section>
      </div>

      <div className="dashboard-grid">
        <section className="content-card">
          <div className="card-heading"><div><h2>Relevant notifications</h2><p>Recent notifications for your account</p></div></div>
          {sectionErrors.notifications ? (
            <div className="connection-warning" role="alert">{sectionErrors.notifications}</div>
          ) : snapshot.notifications.length ? snapshot.notifications.map(notification => (
            <div className="result-row" key={notification._id}>
              <span><strong>{notification.title || "Notification"}</strong><br />{notification.message}</span>
              <strong>{notification.createdAt ? new Date(notification.createdAt).toLocaleDateString() : notification.severity || ""}</strong>
            </div>
          )) : <div className="empty-state">No relevant notifications are available.</div>}
        </section>

        <section className="content-card">
          <div className="card-heading"><div><h2>Authorized workspaces</h2><p>Open a role-authorized management area</p></div></div>
          <div className="quick-actions">
            {quickLinks.map(({ path, label, icon: Icon }) => (
              <Link to={path} key={path}><Icon size={17} /> {label}</Link>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}

export default ForestOfficerDashboard;
