import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getIncidents } from "../../services/gisService";
import {
  getNotification,
  getNotificationHistory,
  markNotificationRead,
  sendIncidentAlert
} from "../../services/notificationService";
import { getStoredUser } from "../../services/authService";

function getRecords(response) {
  const records = response?.data ?? response;
  return Array.isArray(records) ? records : [];
}

function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [selectedIncident, setSelectedIncident] = useState("");
  const [selected, setSelected] = useState(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const user = getStoredUser() || {};
  const canSendIncidentAlert = ["admin", "analyst", "forest_officer"].includes(user.role);

  const loadNotifications = useCallback(async signal => {
    setLoading(true);
    setError("");
    try {
      const response = await getNotificationHistory({
        unread: unreadOnly ? "true" : undefined,
        limit: 100
      }, signal);
      setNotifications(getRecords(response));
    } catch (requestError) {
      if (signal?.aborted) return;
      setNotifications([]);
      setError(
        requestError.response?.data?.message ||
        "Notification history could not be loaded."
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    const controller = new AbortController();
    loadNotifications(controller.signal);
    return () => controller.abort();
  }, [loadNotifications, retry]);

  useEffect(() => {
    if (!canSendIncidentAlert) return undefined;
    const controller = new AbortController();
    getIncidents("all", controller.signal)
      .then(response => setIncidents(getRecords(response)))
      .catch(requestError => {
        if (!controller.signal.aborted) {
          setError(
            requestError.response?.data?.message ||
            "Incidents for alerting could not be loaded."
          );
        }
      });
    return () => controller.abort();
  }, [canSendIncidentAlert]);

  const unreadCount = useMemo(
    () => notifications.filter(notification => !notification.isRead).length,
    [notifications]
  );

  const openNotification = async item => {
    setError("");
    try {
      const response = await getNotification(item._id);
      setSelected(response?.data ?? response);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Notification details could not be loaded.");
    }
  };

  const markRead = async item => {
    setError("");
    setNotice("");
    try {
      const response = await markNotificationRead(item._id);
      const updated = response?.data ?? response;
      setNotifications(current => current.map(notification =>
        notification._id === item._id ? updated : notification
      ));
      if (selected?._id === item._id) setSelected(updated);
      setNotice("Notification marked as read.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Notification could not be marked as read.");
    }
  };

  const createIncidentAlert = async event => {
    event.preventDefault();
    if (!selectedIncident) {
      setError("Choose an incident before sending an alert.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await sendIncidentAlert(selectedIncident);
      setNotice(
        `Incident alert sent to ${response?.data?.recipientCount ?? 0} eligible recipients.`
      );
      setRetry(value => value + 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Incident alert could not be sent.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Operational communications</div>
          <h1>Notifications</h1>
          <p>Review recipient-scoped notifications and incident alert history.</p>
        </div>
        <span className="status-pill">{unreadCount} unread in this view</span>
      </div>

      {canSendIncidentAlert && (
        <form className="content-card incident-toolbar" onSubmit={createIncidentAlert}>
          <label htmlFor="notification-incident">Incident alert</label>
          <select
            id="notification-incident"
            value={selectedIncident}
            onChange={event => setSelectedIncident(event.target.value)}
          >
            <option value="">Select an incident</option>
            {incidents.map(incident => (
              <option value={incident._id} key={incident._id}>
                {[incident.category, incident.locationName, incident.status]
                  .filter(Boolean)
                  .join(" · ")}
              </option>
            ))}
          </select>
          <button type="submit" className="primary-btn" disabled={saving || !incidents.length}>
            {saving ? "Sending…" : "Send incident alert"}
          </button>
          <small>Only the assigned officer, reporter, and active administrators are notified.</small>
        </form>
      )}

      <div className="incident-toolbar">
        <label htmlFor="notifications-unread">Show</label>
        <select
          id="notifications-unread"
          value={unreadOnly ? "unread" : "all"}
          onChange={event => setUnreadOnly(event.target.value === "unread")}
        >
          <option value="all">Notification history</option>
          <option value="unread">Unread notifications</option>
        </select>
        <button type="button" className="secondary-btn" onClick={() => setRetry(value => value + 1)} disabled={loading}>
          Refresh
        </button>
      </div>

      {error && <div className="connection-warning" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      {selected && (
        <div className="content-card detail-card">
          <div className="card-heading">
            <div>
              <h2>{selected.title}</h2>
              <p>{selected.createdAt ? new Date(selected.createdAt).toLocaleString() : "Date not reported"}</p>
            </div>
            <button type="button" className="secondary-btn" onClick={() => setSelected(null)}>Close</button>
          </div>
          <p>{selected.message}</p>
          <dl className="detail-grid">
            <div><dt>Type</dt><dd>{selected.type}</dd></div>
            <div><dt>Severity</dt><dd>{selected.severity}</dd></div>
            <div><dt>Status</dt><dd>{selected.isRead ? "Read" : "Unread"}</dd></div>
            <div><dt>Related record</dt><dd>{selected.relatedModel || "—"} · {selected.relatedId || "—"}</dd></div>
          </dl>
          {!selected.isRead && (
            <button type="button" className="primary-btn" onClick={() => markRead(selected)}>Mark as read</button>
          )}
        </div>
      )}

      {loading ? (
        <div className="loading-state" role="status">Loading notification history…</div>
      ) : (
        <div className="content-card notification-list">
          {notifications.length ? notifications.map(notification => (
            <article className="notification-entry" key={notification._id}>
              <button type="button" className="text-button" onClick={() => openNotification(notification)}>
                <strong>{notification.title}</strong>
                <p>{notification.message}</p>
                <small>
                  {notification.createdAt ? new Date(notification.createdAt).toLocaleString() : "Date not reported"}
                  {" · "}{notification.severity} · {notification.isRead ? "Read" : "Unread"}
                </small>
              </button>
              {!notification.isRead && (
                <button type="button" className="secondary-btn" onClick={() => markRead(notification)}>
                  Mark read
                </button>
              )}
            </article>
          )) : (
            <div className="empty-state">No notifications match this view.</div>
          )}
        </div>
      )}
    </section>
  );
}

export default Notifications;
