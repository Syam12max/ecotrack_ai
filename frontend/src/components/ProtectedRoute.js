import React from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { getStoredUser, hasAuthSession } from "../services/authService";
import { hasAuthorizedRole } from "../roleAccess";

function ProtectedRoute({ children, roles, authenticationOnly = false }) {
  const location = useLocation();
  if (!hasAuthSession()) {
    sessionStorage.setItem(
      "ecotrackRedirect",
      `${location.pathname}${location.search}`
    );
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const user = getStoredUser();
  if (!authenticationOnly && !hasAuthorizedRole(user?.role, roles)) {
    return (
      <section className="access-denied">
        <div className="connection-warning" role="alert">
          <strong>Access restricted</strong>
          Your account does not have permission to open this page.
          Frontend role checks only control navigation; backend APIs must enforce authorization independently.
          <Link to="/dashboard" className="secondary-btn">Return to dashboard</Link>
        </div>
      </section>
    );
  }

  return children;
}

export default ProtectedRoute;
