import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const links = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard', roles: ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'] },
  { to: '/forests', label: 'Forest Management', icon: 'forest', roles: ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'] },
  { to: '/wildlife', label: 'Wildlife Management', icon: 'wildlife', roles: ['Admin', 'Wildlife Officer', 'Forest Officer'] },
  { to: '/inspections', label: 'Forest Inspection', icon: 'inspection', roles: ['Admin', 'Forest Officer', 'Forest Inspector'] },
  { to: '/gis', label: 'GIS Mapping', icon: 'map', roles: ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'] },
  { to: '/users', label: 'User Management', icon: 'users', roles: ['Admin'] },
];

const iconPaths = {
  dashboard: 'M3 3h7v7H3z M14 3h7v4h-7z M14 10h7v11h-7z M3 14h7v7H3z',
  forest: 'M12 3 5 10h4l-3 4h5v7h2v-7h5l-3-4h4z',
  wildlife: 'M12 4c-3.8 0-7 2.7-7 6.2 0 2.1 1.3 3.9 3.2 4.9L7 21l5-2 5 2-1.2-5.9c1.9-1 3.2-2.8 3.2-4.9C19 6.7 15.8 4 12 4z M9 10h.01 M15 10h.01',
  inspection: 'M8 3h8l1 2h3v16H4V5h3z M8 11l2.5 2.5L16 8 M8 17h8',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15',
  users: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
};

function Sidebar({ id, collapsed, mobileOpen, onToggleCollapsed, onCloseMobile }) {
  const { user } = useAuth();

  return (
    <aside id={id} className={`sidebar${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-open' : ''}`}>
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">E</span>
        <div className="brand-copy">
          <strong>EcoTrack AI</strong>
          <small>Forest operations</small>
        </div>
      </div>
      <nav aria-label="Main navigation">
        {links
          .filter((link) => link.roles.includes(user?.role))
          .map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              title={collapsed ? link.label : undefined}
              aria-label={collapsed ? link.label : undefined}
              onClick={onCloseMobile}
            >
              <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d={iconPaths[link.icon]} />
              </svg>
              <span className="nav-label">{link.label}</span>
            </NavLink>
          ))}
      </nav>
      <div className="sidebar-footer">
        <span className="sidebar-footer-dot" aria-hidden="true" />
        <span className="sidebar-footer-label">Operations workspace</span>
        <button
          type="button"
          className="sidebar-collapse-button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={collapsed ? 'm9 18 6-6-6-6' : 'm15 18-6-6 6-6'} />
          </svg>

import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Trees,
  ScanSearch,
  Map,
  AlertTriangle,
  History,
  ChartNoAxesCombined,
  FileText,
  Users,
  Settings,
  LogOut,
  BrainCircuit,
  Bell,
  ClipboardList,
  Scale,
  ShieldCheck,
  ScrollText
} from "lucide-react";
import { getStoredUser, signOut } from "../../services/authService";
import { canAccessRoute } from "../../roleAccess";

const menuItems = [
  { name: "Overview", path: "/dashboard", icon: LayoutDashboard },
  { name: "Report Complaint", path: "/complaints/new", icon: FileText },
  { name: "Forest Monitoring", path: "/forests", icon: Trees },
  { name: "GIS Map", path: "/gis-map", icon: Map },
  { name: "AI Image Analysis", path: "/ai-analysis", icon: ScanSearch },
  { name: "Incident Management", path: "/incidents", icon: AlertTriangle },
  { name: "AI Predictions", path: "/predictions", icon: BrainCircuit },
  { name: "Analytics", path: "/analytics", icon: ChartNoAxesCombined },
  { name: "Reports", path: "/reports", icon: FileText },
  { name: "AI History", path: "/ai-history", icon: History },
  { name: "User Management", path: "/users", icon: Users },
  { name: "Settings", path: "/settings", icon: Settings },
  { name: "Notifications", path: "/notifications", icon: Bell },
  { name: "Field Operations", path: "/field-operations", icon: ClipboardList },
  { name: "Legal & Compliance", path: "/legal", icon: Scale },
  { name: "Administration", path: "/admin", icon: ShieldCheck },
  { name: "Audit Logs", path: "/audit-logs", icon: ScrollText }
];

function Sidebar({ onNavigate }) {
  const navigate = useNavigate();
  const [logoutPending, setLogoutPending] = React.useState(false);
  const user = getStoredUser() || {};
  const visibleItems = menuItems.filter(item =>
    canAccessRoute(user.role, item.path)
  );

  const handleSignOut = async () => {
    if (logoutPending) return;
    setLogoutPending(true);
    const confirmed = await signOut();
    if (!confirmed) {
      sessionStorage.setItem(
        "ecotrackAuthNotice",
        "This device was signed out, but the server could not confirm token revocation."
      );
    }
    navigate("/login", { replace: true });
    onNavigate();
  };

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark"><Trees size={20} /></div>
        <div className="brand-copy">
          <h2>EcoTrack AI</h2>
          <small>Forest Intelligence</small>
        </div>
      </div>

      <p className="menu-heading">WORKSPACE</p>

      <nav>
        {visibleItems.map(item => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.name}
              to={item.path}
              className={({ isActive }) =>
                isActive ? "menu-link active" : "menu-link"
              }
              onClick={onNavigate}
              title={item.name}
            >
              <Icon size={18} />
              <span>{item.name}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <button
          type="button"
          title="Sign out"
          disabled={logoutPending}
          onClick={handleSignOut}
        >
          <LogOut size={18} />
          <span>{logoutPending ? "Signing out…" : "Sign out"}</span>
        </button>
      </div>
    </aside>
  );
}

export default Sidebar;
