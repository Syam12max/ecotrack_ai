import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './App.css';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import Layout from './components/layout/AppLayout';
import ProtectedRoute from './components/routing/ProtectedRoute';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ForestManagement from './features/forests/ForestManagement';
import WildlifeManagement from './features/wildlife/WildlifeManagement';
import Inspections from './features/inspections/Inspections';
import GISMap from './pages/GISMap';
import UserManagement from './pages/UserManagement';

function App() {
  return (
    <ThemeProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<Layout />}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route element={<ProtectedRoute roles={['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector']} />}>
                  <Route path="/forests" element={<ForestManagement />} />
                  <Route path="/gis" element={<GISMap />} />
                </Route>
                <Route element={<ProtectedRoute roles={['Admin', 'Wildlife Officer', 'Forest Officer']} />}>
                  <Route path="/wildlife" element={<WildlifeManagement />} />
                </Route>
                <Route element={<ProtectedRoute roles={['Admin', 'Forest Officer', 'Forest Inspector']} />}>
                  <Route path="/inspections" element={<Inspections />} />
                </Route>
                <Route element={<ProtectedRoute roles={['Admin']} />}>
                  <Route path="/users" element={<UserManagement />} />
                </Route>
              </Route>
            </Route>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>

import React from "react";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes
} from "react-router-dom";

import MainLayout from "./components/layout/MainLayout";
import ProtectedRoute from "./components/ProtectedRoute";
import { getStoredUser } from "./services/authService";
import { ROLES, ROUTE_ROLES } from "./roleAccess";

import Login from "./pages/Login/Login";
import Register from "./pages/Register/Register";
import Dashboard from "./pages/Dashboard/Dashboard";
import SuperAdminDashboard from "./pages/Dashboard/SuperAdminDashboard";
import ForestOfficerDashboard from "./pages/Dashboard/ForestOfficerDashboard";
import FieldStaffDashboard from "./pages/Dashboard/FieldStaffDashboard";
import PublicUserDashboard from "./pages/Dashboard/PublicUserDashboard";
import AIAnalysis from "./pages/AIAnalysis/AIAnalysis";
import GISDashboard from "./pages/GISDashboard/GISDashboard";
import Forests from "./pages/Forests/Forests";
import Incidents from "./pages/Incidents/Incidents";
import PredictionHistory from "./pages/AIAnalysis/PredictionHistory";
import Reports from "./pages/Reports/Reports";
import Analytics from "./pages/Analytics/Analytics";
import Users from "./pages/Users/Users";
import Settings from "./pages/Settings/Settings";
import Notifications from "./pages/Notifications/Notifications";
import FieldOperations from "./pages/FieldOperations/FieldOperations";
import PublicComplaintForm from "./pages/Complaints/PublicComplaintForm";
import AdminDashboard from "./pages/Admin/AdminDashboard";
import AuditLogs from "./pages/AuditLogs/AuditLogs";

// Team Member 3 - Legal & Compliance
import Legal from "./pages/Legal/Legal";

// Protected workspace layout
function ProtectedWorkspace() {
  return (
    <ProtectedRoute authenticationOnly>
      <MainLayout>
        <Outlet />
      </MainLayout>
    </ProtectedRoute>
  );
}

function protectRoute(path, element) {
  return (
    <ProtectedRoute roles={ROUTE_ROLES[path]}>
      {element}
    </ProtectedRoute>
  );
}

function DashboardForRole() {
  const user = getStoredUser();
  if (user?.role === ROLES.SUPER_ADMIN) return <SuperAdminDashboard />;
  if (user?.role === ROLES.FOREST_OFFICER) return <ForestOfficerDashboard />;
  if (user?.role === ROLES.FIELD_STAFF) return <FieldStaffDashboard />;
  if (user?.role === ROLES.PUBLIC_USER) return <PublicUserDashboard />;
  return <Dashboard />;
}

function App() {
  return (
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true
      }}
    >
      <Routes>

        {/* Public Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Protected Application Pages */}
        <Route element={<ProtectedWorkspace />}>

          <Route
            path="/dashboard"
            element={protectRoute("/dashboard", <DashboardForRole />)}
          />

          <Route
            path="/forests"
            element={protectRoute("/forests", <Forests />)}
          />

          <Route
            path="/gis-map"
            element={protectRoute("/gis-map", <GISDashboard />)}
          />

          <Route
            path="/ai-analysis"
            element={protectRoute("/ai-analysis", <AIAnalysis />)}
          />

          <Route
            path="/incidents"
            element={protectRoute("/incidents", <Incidents />)}
          />

          <Route
            path="/complaints/new"
            element={protectRoute("/complaints/new", <PublicComplaintForm />)}
          />

          <Route
            path="/predictions"
            element={protectRoute(
              "/predictions",
              <PredictionHistory mode="predictions" />
            )}
          />

          <Route
            path="/analytics"
            element={protectRoute("/analytics", <Analytics />)}
          />

          <Route
            path="/reports"
            element={protectRoute("/reports", <Reports />)}
          />

          <Route
            path="/ai-history"
            element={protectRoute("/ai-history", <PredictionHistory />)}
          />

          <Route
            path="/users"
            element={protectRoute("/users", <Users />)}
          />

          <Route
            path="/settings"
            element={protectRoute("/settings", <Settings />)}
          />

          <Route
            path="/notifications"
            element={protectRoute("/notifications", <Notifications />)}
          />

          <Route
            path="/field-operations"
            element={protectRoute("/field-operations", <FieldOperations />)}
          />

          {/* Legal & Compliance */}
          <Route
            path="/legal"
            element={protectRoute("/legal", <Legal />)}
          />

          <Route
            path="/admin"
            element={protectRoute("/admin", <AdminDashboard />)}
          />

          <Route
            path="/audit-logs"
            element={protectRoute("/audit-logs", <AuditLogs />)}
          />

        </Route>

        {/* Default Routes */}
        <Route
          path="/"
          element={<Navigate to="/login" replace />}
        />

        <Route
          path="*"
          element={<Navigate to="/login" replace />}
        />

      </Routes>
    </BrowserRouter>
  );
}

export default App;
