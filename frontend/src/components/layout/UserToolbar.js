import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

const pageTitles = {
  '/dashboard': 'Management Dashboard',
  '/forests': 'Forest Management',
  '/wildlife': 'Wildlife Management',
  '/inspections': 'Forest Inspection & Monitoring',
  '/gis': 'GIS Mapping',
  '/users': 'User Management',
};

function UserToolbar({ mobileNavOpen, onMenuClick }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const title = pageTitles[location.pathname] || 'EcoTrack AI';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="topbar">
      <button
        type="button"
        className="mobile-menu-button"
        onClick={onMenuClick}
        aria-label="Open navigation menu"
        aria-controls="main-sidebar"
        aria-expanded={mobileNavOpen}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      <div className="topbar-title">
        <p className="topbar-breadcrumb">Workspace <span>/</span> {title}</p>
        <h1>{title}</h1>
      </div>
      <div className="topbar-actions">
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {theme === 'light'
              ? <path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4z" />
              : <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z" />}
          </svg>
          <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
        </button>
        <details className="profile-menu">
          <summary className="profile-summary" aria-label="Open profile menu">
            <span className="profile-avatar" aria-hidden="true">{user?.name?.trim()?.charAt(0)?.toUpperCase() || 'U'}</span>
            <span className="profile-copy">
              <strong>{user?.name}</strong>
              <small>{user?.role}</small>
            </span>
            <svg className="profile-menu-chevron" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m7 10 5 5 5-5" />
            </svg>
          </summary>
          <div className="profile-menu-panel">
            <p className="eyebrow">Account</p>
            <strong>{user?.name}</strong>
            {user?.email && <span>{user.email}</span>}
            <span className="profile-menu-role">{user?.role}</span>
          </div>
        </details>
        <button type="button" className="button button-secondary logout-button" onClick={handleLogout}>Log out</button>
      </div>
    </header>
  );
}

export default UserToolbar;
