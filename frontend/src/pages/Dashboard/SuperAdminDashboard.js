import React from "react";
import AdminDashboard from "../Admin/AdminDashboard";
import Dashboard from "./Dashboard";

function SuperAdminDashboard() {
  return (
    <div className="super-admin-dashboard">
      <AdminDashboard />
      <Dashboard />
    </div>
  );
}

export default SuperAdminDashboard;
