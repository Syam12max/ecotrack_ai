import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, ClipboardList } from "lucide-react";
import { Link } from "react-router-dom";
import StatCard from "../../components/common/StatCard";
import { getStoredUser } from "../../services/authService";
import { getIncidentRecords } from "../../services/gisService";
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

function getComplaintStatus(complaint) {
  return String(complaint.status || "").toLowerCase().replace(/[\s-]+/g, "_");
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function getRequestError(error, fallback) {
  return error?.response?.data?.message || fallback;
}

function PublicUserDashboard() {
  const user = getStoredUser() || {};
  const role = user.role;
  const userId = getReferenceId(user.id || user._id);
  const isPublicUser = role === ROLES.PUBLIC_USER;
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
      setError("Your account details are unavailable. Sign in again to view your complaints.");
      setLoading(false);
      return;
    }

    try {
      const [complaintResponse, notificationResult] = await Promise.all([
        getIncidentRecords({ category: "all", status: "all", severity: "all" }, signal),
        getNotificationHistory({ limit: 5 }, signal)
          .then(response => ({ response, error: "" }))
          .catch(requestError => ({
            response: null,
            error: getRequestError(requestError, "Notifications could not be loaded.")
          }))
      ]);

      if (signal.aborted) return;

      const complaints = getRecords(complaintResponse);
      const notifications = getRecords(notificationResult.response).filter(notification =>
        getReferenceId(notification.recipient) === userId
      );

      setSnapshot({ complaints, notifications });
      setNotificationError(notificationResult.error);
    } catch (requestError) {
      if (signal.aborted) return;
      setSnapshot(null);
      setError(getRequestError(requestError, "Your complaints could not be loaded."));
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!isPublicUser) return undefined;

    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [isPublicUser, loadDashboard, requestNumber, role]);

  const complaints = snapshot?.complaints || [];
  const notifications = snapshot?.notifications || [];
  const pendingCount = useMemo(
    () => complaints.filter(complaint => getComplaintStatus(complaint) === "reported").length,
    [complaints]
  );
  const underReviewCount = useMemo(
    () => complaints.filter(complaint =>
      ["investigating", "in_progress"].includes(getComplaintStatus(complaint))
    ).length,
    [complaints]
  );
  const resolvedCount = useMemo(
    () => complaints.filter(complaint =>
      ["resolved", "closed"].includes(getComplaintStatus(complaint))
    ).length,
    [complaints]
  );
  const quickLinks = [
    { path: "/dashboard#my-complaints", policyPath: "/dashboard", label: "My complaints", icon: ClipboardList },
    { path: "/complaints/new", policyPath: "/complaints/new", label: "Submit a complaint", icon: ClipboardList },
    { path: "/notifications", policyPath: "/notifications", label: "Notifications", icon: Bell }
  ].filter(item => canAccessRoute(role, item.policyPath));

  if (!isPublicUser) {
    return <div className="connection-warning" role="alert">This dashboard is only available to Public Users.</div>;
  }

  if (loading) {
    return <div className="loading-state" role="status">Loading Public User dashboard...</div>;
  }

  const retry = () => setRequestNumber(current => current + 1);
  const displayName = user.name || "Public User";

  if (error) {
    return (
      <section>
        <div className="page-heading">
          <div>
            <div className="eyebrow">Your reports</div>
            <h1>Public User dashboard</h1>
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
          <div className="eyebrow">Your reports</div>
          <h1>Public User dashboard</h1>
          <p>Welcome back, {displayName}{user.email ? ` (${user.email})` : ""}.</p>
        </div>
        <button type="button" className="secondary-btn" onClick={retry}>Refresh dashboard</button>
      </div>

      <div className="stats-grid">
        <StatCard title="My complaints" value={complaints.length}
          subtitle="Reports submitted by your account" icon={ClipboardList} color="blue" />
        <StatCard title="Pending" value={pendingCount}
          subtitle="Reported and awaiting review" icon={ClipboardList} color="orange" />
        <StatCard title="Under review" value={underReviewCount}
          subtitle="Investigating or in progress" icon={ClipboardList} color="purple" />
        <StatCard title="Resolved" value={resolvedCount}
          subtitle="Resolved or closed reports" icon={ClipboardList} color="green" />
      </div>

      <div className="dashboard-grid">
        <section className="content-card" id="my-complaints">
          <div className="card-heading">
            <div><h2>My complaints</h2><p>Status and details for reports submitted by your account</p></div>
          </div>
          {complaints.length ? complaints.map((complaint, index) => {
            const reportedAt = formatDate(complaint.reportedAt || complaint.createdAt);
            const status = getComplaintStatus(complaint);
            return (
              <article className="content-card" key={complaint._id || `complaint-${index}`}>
                <div className="card-heading">
                  <div>
                    <h3>{complaint.category || complaint.type || "Complaint"}</h3>
                    <p>Status: {status.replace(/_/g, " ") || "Not reported"}</p>
                  </div>
                </div>
                {complaint.description && <p>{complaint.description}</p>}
                <p>
                  <strong>Location:</strong>{" "}
                  {[complaint.locationName, complaint.district].filter(Boolean).join(" - ") || "Not reported"}
                </p>
                {complaint.severity && <p><strong>Severity:</strong> {complaint.severity}</p>}
                {complaint.verificationStatus && (
                  <p><strong>Review status:</strong> {complaint.verificationStatus.replace(/_/g, " ")}</p>
                )}
                {complaint.rejectionReason && <p><strong>Update:</strong> {complaint.rejectionReason}</p>}
                {reportedAt && <p><strong>Submitted:</strong> {reportedAt}</p>}
              </article>
            );
          }) : (
            <div className="empty-state">
              No complaints have been submitted from your account.
            </div>
          )}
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
          <div><h2>Quick links</h2><p>Report a concern or open your tracking and notification areas</p></div>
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

export default PublicUserDashboard;
