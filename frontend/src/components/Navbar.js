import React, { useMemo } from "react";
import {
  Bell,
  Menu,
  UserCircle,
  ChevronDown,
  Settings,
  LogOut
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { getStoredUser, signOut } from "../services/authService";
import api from "../services/api";

const pageTitles = {
  "/dashboard": "Forest intelligence overview",
  "/forests": "Forest monitoring",
  "/gis": "Geospatial monitoring",
  "/gis-map": "Geospatial monitoring",
  "/ai-analysis": "AI image analysis",
  "/incidents": "Incident management",
  "/ai-predictions": "AI predictions",
  "/history": "AI analysis history",
  "/ai-history": "AI analysis history",
  "/predictions": "AI predictions",
  "/analytics": "Forest analytics",
  "/reports": "Reports and analytics",
  "/users": "User management",
  "/settings": "Workspace settings",
  "/notifications": "Notifications",
  "/field-operations": "Field operations",
  "/legal": "Legal and compliance",
  "/admin": "Administration",
  "/audit-logs": "Audit logs"
};

function Navbar({ onMenuClick }) {
  const location = useLocation();
  const navigate = useNavigate();
  const profileRef = React.useRef(null);

  const title = useMemo(
    () => pageTitles[location.pathname] || "Forest intelligence",
    [location.pathname]
  );

  const [user, setUser] = React.useState(() => getStoredUser() || {});
  const [alertsOpen, setAlertsOpen] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [alerts, setAlerts] = React.useState([]);
  const [notifications, setNotifications] = React.useState([]);
  const [alertsLoading, setAlertsLoading] = React.useState(false);
  const [alertsError, setAlertsError] = React.useState("");

  const unreadCount = notifications.filter(
    notification => !notification.isRead
  ).length;

  React.useEffect(() => {
    const updateUser = () => setUser(getStoredUser() || {});

    window.addEventListener("ecotrack-session", updateUser);
    window.addEventListener("storage", updateUser);

    return () => {
      window.removeEventListener("ecotrack-session", updateUser);
      window.removeEventListener("storage", updateUser);
    };
  }, []);

  React.useEffect(() => {
    const handleOutsideClick = event => {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target)
      ) {
        setProfileOpen(false);
      }
    };

    const handleEscape = event => {
      if (event.key === "Escape") {
        setProfileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const toggleAlerts = async () => {
    if (alertsOpen) {
      setAlertsOpen(false);
      return;
    }

    setAlertsOpen(true);
    setAlertsLoading(true);
    setAlertsError("");

    try {
      const [notificationResponse, incidentResponse] = await Promise.all([
        api.get("/notifications"),
        api.get("/gis/incidents")
      ]);

      const records =
        incidentResponse.data?.data ?? incidentResponse.data;

      const savedNotifications =
        notificationResponse.data?.data ?? notificationResponse.data;

      setNotifications(
        Array.isArray(savedNotifications) ? savedNotifications : []
      );

      const activeStatuses = [
        "new",
        "reported",
        "open",
        "active",
        "investigating",
        "in_progress",
        "in progress"
      ];

      setAlerts(
        Array.isArray(records)
          ? records.filter(item =>
              ["high", "critical", "severe"].includes(
                String(item.severity || "").toLowerCase()
              ) &&
              activeStatuses.includes(
                String(item.status || "").toLowerCase()
              )
            ).slice(0, 5)
          : []
      );
    } catch (requestError) {
      setNotifications([]);
      setAlerts([]);

      setAlertsError(
        requestError.response?.data?.message ||
        "Notifications and current alerts could not be loaded."
      );
    } finally {
      setAlertsLoading(false);
    }
  };

  const markNotificationRead = async notification => {
    setAlertsError("");

    try {
      const response = await api.put(
        `/notifications/${notification._id}/read`
      );

      const updated = response.data?.data;

      setNotifications(current =>
        current.map(item =>
          item._id === notification._id
            ? updated || { ...item, isRead: true }
            : item
        )
      );
    } catch (requestError) {
      setAlertsError(
        requestError.response?.data?.message ||
        "Notification could not be marked as read."
      );
    }
  };

  const handleSignOut = async () => {
    setProfileOpen(false);
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <header className="navbar">
      <div className="navbar-title">
        <button
          type="button"
          className="icon-button"
          aria-label="Toggle navigation"
          onClick={onMenuClick}
        >
          <Menu size={18} />
        </button>

        <div>
          <h3>{title}</h3>
          <small>
            <Link to="/dashboard">Dashboard</Link>
            &nbsp; / &nbsp;{title}
          </small>
        </div>
      </div>

      <div className="navbar-actions">
        <div className="notification-wrap">
          <button
            type="button"
            className="icon-button"
            aria-label={`Open notifications and alerts${
              unreadCount ? `, ${unreadCount} unread` : ""
            }`}
            aria-expanded={alertsOpen}
            onClick={toggleAlerts}
          >
            <Bell size={20} />
          </button>

          {alertsOpen && (
            <div className="notification-popover">
              <div className="card-heading">
                <div>
                  <h3>Notifications and alerts</h3>
                  <p>Refreshed when opened - not real-time</p>
                </div>

                <button
                  type="button"
                  className="text-button"
                  onClick={() => setAlertsOpen(false)}
                >
                  Close
                </button>
              </div>

              {alertsLoading ? (
                <div className="loading-state" role="status">
                  Loading alerts...
                </div>
              ) : alertsError ? (
                <div className="error-text" role="alert">
                  {alertsError}
                </div>
              ) : (
                <>
                  <div className="notification-list">
                    <strong className="notification-section-title">
                      Saved notifications
                    </strong>

                    {notifications.length ? (
                      notifications.slice(0, 8).map(notification => (
                        <div
                          className="notification-entry"
                          key={notification._id}
                        >
                          <div>
                            <strong>{notification.title}</strong>
                            <p>{notification.message}</p>
                            <small>
                              {new Date(
                                notification.createdAt
                              ).toLocaleString()}
                              {" - "}
                              {notification.severity}
                            </small>
                          </div>

                          {!notification.isRead && (
                            <button
                              type="button"
                              className="text-button"
                              onClick={() =>
                                markNotificationRead(notification)
                              }
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="empty-state">
                        No saved notifications.
                      </div>
                    )}
                  </div>

                  <div className="notification-list">
                    <strong className="notification-section-title">
                      Current high-risk incidents
                    </strong>

                    {alerts.length ? (
                      alerts.map((item, index) => (
                        <div
                          className="result-row"
                          key={item._id || `alert-${index}`}
                        >
                          <span>
                            {item.category || item.type || "Forest incident"}
                            {" - "}
                            {item.locationName || "Location not reported"}
                          </span>

                          <strong>
                            {item.severity} / {item.status}
                          </strong>
                        </div>
                      ))
                    ) : (
                      <div className="empty-state">
                        No active high-severity incidents were returned.
                      </div>
                    )}
                  </div>
                </>
              )}

              <Link
                to="/incidents"
                onClick={() => setAlertsOpen(false)}
              >
                Open incident management
              </Link>
            </div>
          )}
        </div>

        <div className="profile-wrap" ref={profileRef}>
          <button
            type="button"
            className="profile profile-trigger"
            aria-label="Open user profile menu"
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            onClick={() => {
              setProfileOpen(current => !current);
              setAlertsOpen(false);
            }}
          >
            <UserCircle size={28} />

            <div className="profile-user-info">
              <strong>
                {user.name || user.email || "Workspace user"}
              </strong>
              <small>{user.role || "Signed-in session"}</small>
            </div>

            <ChevronDown
              size={16}
              className={`profile-chevron ${
                profileOpen ? "profile-chevron-open" : ""
              }`}
            />
          </button>

          {profileOpen && (
            <div className="profile-menu" role="menu">
              <div className="profile-menu-header">
                <UserCircle size={38} />

                <div>
                  <strong>
                    {user.name || "Workspace user"}
                  </strong>
                  <small>
                    {user.email || "Email not available"}
                  </small>
                  <span>
                    {user.role || "User"}
                  </span>
                </div>
              </div>

              <div className="profile-menu-divider" />

              <Link
                to="/settings"
                className="profile-menu-item"
                role="menuitem"
                onClick={() => setProfileOpen(false)}
              >
                <Settings size={17} />
                <span>Workspace Settings</span>
              </Link>

              <button
                type="button"
                className="profile-menu-item profile-logout"
                role="menuitem"
                onClick={handleSignOut}
              >
                <LogOut size={17} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default Navbar;
