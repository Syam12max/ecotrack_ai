import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, ClipboardList, Trees } from "lucide-react";
import { Link } from "react-router-dom";
import StatCard from "../../components/common/StatCard";
import { getStoredUser } from "../../services/authService";
import { getFieldTasks } from "../../services/fieldTaskService";
import { getNotificationHistory } from "../../services/notificationService";
import { canAccessRoute, ROLES } from "../../roleAccess";

function getRecords(response) {
  const records = response?.data?.data ?? response?.data ?? response;
  return Array.isArray(records) ? records : [];
}

function getReferenceId(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  const id = value._id ?? value.id;
  return id === null || id === undefined ? "" : String(id);
}

function getTaskStatus(task) {
  return String(task.status || "").toLowerCase().replace(/[\s-]+/g, "_");
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function getRequestError(error, fallback) {
  return error?.response?.data?.message || fallback;
}

function StatusTaskList({ tasks, emptyMessage }) {
  if (!tasks.length) {
    return <div className="empty-state">{emptyMessage}</div>;
  }

  return tasks.map((task, index) => (
    <div className="result-row" key={task._id || `${task.title || "task"}-${index}`}>
      <span><strong>{task.title || "Field task"}</strong></span>
      <strong>{getTaskStatus(task).replace(/_/g, " ") || "Status unavailable"}</strong>
    </div>
  ));
}

function FieldStaffDashboard() {
  const user = getStoredUser() || {};
  const role = user.role;
  const userId = getReferenceId(user.id || user._id);
  const isFieldStaff = role === ROLES.FIELD_STAFF;
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notificationError, setNotificationError] = useState("");
  const [requestNumber, setRequestNumber] = useState(0);

  const loadDashboard = useCallback(async signal => {
    if (signal.aborted) return;
    setLoading(true);
    setError("");
    setNotificationError("");

    if (!userId) {
      setError("Your account details are unavailable. Sign in again to load assigned work.");
      setLoading(false);
      return;
    }

    try {
      const [taskResponse, notificationResult] = await Promise.all([
        getFieldTasks({ status: "all", assignedTo: userId }, signal),
        getNotificationHistory({ limit: 5 }, signal)
          .then(response => ({ response, error: "" }))
          .catch(requestError => ({
            response: null,
            error: getRequestError(requestError, "Notifications could not be loaded.")
          }))
      ]);

      if (signal.aborted) return;

      const tasks = getRecords(taskResponse).filter(task =>
        getReferenceId(task.assignedTo) === userId
      );
      const notifications = getRecords(notificationResult.response).filter(notification =>
        getReferenceId(notification.recipient) === userId
      );

      setSnapshot({ tasks, notifications });
      setNotificationError(notificationResult.error);
    } catch (requestError) {
      if (signal.aborted) return;
      setSnapshot(null);
      setError(getRequestError(requestError, "Assigned tasks could not be loaded."));
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!isFieldStaff) return undefined;

    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [isFieldStaff, loadDashboard, requestNumber, role]);

  const tasks = snapshot?.tasks || [];
  const notifications = snapshot?.notifications || [];
  const pendingTasks = useMemo(
    () => tasks.filter(task => ["assigned", "accepted"].includes(getTaskStatus(task))),
    [tasks]
  );
  const inProgressTasks = useMemo(
    () => tasks.filter(task => getTaskStatus(task) === "in_progress"),
    [tasks]
  );
  const completedTasks = useMemo(
    () => tasks.filter(task => getTaskStatus(task) === "completed"),
    [tasks]
  );
  const quickLinks = [
    { path: "/field-operations", label: "Field Operations", icon: ClipboardList },
    { path: "/notifications", label: "Notifications", icon: Bell }
  ].filter(item => canAccessRoute(role, item.path));

  if (!isFieldStaff) {
    return <div className="connection-warning" role="alert">This dashboard is only available to Field Staff.</div>;
  }

  if (loading) {
    return <div className="loading-state" role="status">Loading Field Staff dashboard...</div>;
  }

  const retry = () => setRequestNumber(current => current + 1);
  const displayName = user.name || "Field Staff";

  if (error) {
    return (
      <section>
        <div className="page-heading">
          <div>
            <div className="eyebrow">Field operations</div>
            <h1>Field Staff dashboard</h1>
          </div>
          <button type="button" className="secondary-btn" onClick={retry}>Retry</button>
        </div>
        <div className="connection-warning" role="alert">{error}</div>
      </section>
    );
  }

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Field operations</div>
          <h1>Field Staff dashboard</h1>
          <p>Welcome back, {displayName}{user.email ? ` (${user.email})` : ""}.</p>
        </div>
        <button type="button" className="secondary-btn" onClick={retry}>Refresh dashboard</button>
      </div>

      <div className="stats-grid">
        <StatCard title="My assigned tasks" value={tasks.length}
          subtitle="Tasks assigned to your account" icon={ClipboardList} color="blue" />
        <StatCard title="Pending tasks" value={pendingTasks.length}
          subtitle="Assigned or accepted" icon={ClipboardList} color="orange" />
        <StatCard title="In progress tasks" value={inProgressTasks.length}
          subtitle="Work started" icon={ClipboardList} color="purple" />
        <StatCard title="Completed tasks" value={completedTasks.length}
          subtitle="Completed work" icon={Trees} color="green" />
      </div>

      <div className="dashboard-grid">
        <section className="content-card">
          <div className="card-heading">
            <div><h2>Pending tasks</h2><p>Tasks waiting for you to start or accept</p></div>
          </div>
          <StatusTaskList tasks={pendingTasks} emptyMessage="You have no pending tasks." />
        </section>
        <section className="content-card">
          <div className="card-heading">
            <div><h2>In progress tasks</h2><p>Tasks currently underway</p></div>
          </div>
          <StatusTaskList tasks={inProgressTasks} emptyMessage="You have no tasks in progress." />
        </section>
        <section className="content-card">
          <div className="card-heading">
            <div><h2>Completed tasks</h2><p>Tasks completed by your account</p></div>
          </div>
          <StatusTaskList tasks={completedTasks} emptyMessage="You have no completed tasks yet." />
        </section>
      </div>

      <div className="dashboard-grid">
        <section className="content-card">
          <div className="card-heading">
            <div><h2>My assigned task details</h2><p>Instructions and linked forest information from your tasks</p></div>
          </div>
          {tasks.length ? tasks.map((task, index) => {
            const evidence = Array.isArray(task.evidence) ? task.evidence : null;
            const forestId = getReferenceId(task.forestId);
            const forest = task.forestId && typeof task.forestId === "object"
              ? task.forestId
              : null;
            const forestDetails = [
              forest?.name || forest?.forestName,
              forest?.district
            ].filter(Boolean).join(" - ");
            const dueAt = formatDate(task.dueAt);
            const observations = [
              ...(typeof task.observations === "string" ? [task.observations] : []),
              ...(Array.isArray(task.observations) ? task.observations : []),
              ...(evidence || []).map(item => item?.notes)
            ].filter(value => typeof value === "string" && value.trim());

            return (
              <article className="content-card" key={task._id || `${task.title || "task"}-${index}`}>
                <div className="card-heading">
                  <div>
                    <h3>{task.title || "Field task"}</h3>
                    <p>Status: {getTaskStatus(task).replace(/_/g, " ") || "Not reported"}</p>
                  </div>
                </div>
                {task.description && <p><strong>Instructions:</strong> {task.description}</p>}
                {task.priority && <p><strong>Priority:</strong> {task.priority}</p>}
                {dueAt && <p><strong>Due:</strong> {dueAt}</p>}
                <p>
                  <strong>Assigned forest:</strong>{" "}
                  {forestDetails || (forestId ? "Linked forest details unavailable." : "No forest linked.")}
                </p>
                {evidence && (
                  <p><strong>Photo evidence:</strong> {evidence.length
                    ? `${evidence.length} item${evidence.length === 1 ? "" : "s"} submitted`
                    : "Not submitted"}</p>
                )}
                {observations.length > 0 && (
                  <div>
                    <h4>Observations</h4>
                    {observations.map((observation, observationIndex) => (
                      <p key={`${task._id || index}-observation-${observationIndex}`}>{observation}</p>
                    ))}
                  </div>
                )}
              </article>
            );
          }) : <div className="empty-state">No assigned tasks yet.</div>}
        </section>

        <section className="content-card">
          <div className="card-heading">
            <div><h2>My notifications</h2><p>Recent notifications for your account</p></div>
          </div>
          {notificationError ? (
            <div className="connection-warning" role="alert">{notificationError}</div>
          ) : notifications.length ? notifications.map((notification, index) => (
            <div className="result-row" key={notification._id || `notification-${index}`}>
              <span><strong>{notification.title || "Notification"}</strong><br />
                {notification.message || ""}</span>
              <strong>{formatDate(notification.createdAt) || notification.severity || ""}</strong>
            </div>
          )) : <div className="empty-state">No personal notifications are available.</div>}
        </section>
      </div>

      <section className="content-card">
        <div className="card-heading">
          <div><h2>Quick links</h2><p>Open your authorized workspaces</p></div>
        </div>
        <div className="quick-actions">
          {quickLinks.map(({ path, label, icon: Icon }) => (
            <Link to={path} key={path}><Icon size={17} /> {label}</Link>
          ))}
        </div>
      </section>
    </section>
  );
}

export default FieldStaffDashboard;
