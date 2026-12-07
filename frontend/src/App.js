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
  );
}

export default App;
