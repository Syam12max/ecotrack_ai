import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import UserToolbar from './UserToolbar';

function AppLayout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { pathname } = useLocation();
  const isWildlifeWorkspace = pathname === '/wildlife';

  return (
    <div className={`app-shell${sidebarCollapsed ? ' sidebar-collapsed' : ''}${mobileNavOpen ? ' mobile-nav-open' : ''}`}>
      <button
        className="sidebar-scrim"
        type="button"
        aria-label="Close navigation menu"
        onClick={() => setMobileNavOpen(false)}
      />
      <Sidebar
        id="main-sidebar"
        collapsed={sidebarCollapsed}
        mobileOpen={mobileNavOpen}
        onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
        onCloseMobile={() => setMobileNavOpen(false)}
      />
      <div className={`workspace${isWildlifeWorkspace ? ' wildlife-workspace' : ''}`}>
        <UserToolbar
          mobileNavOpen={mobileNavOpen}
          onMenuClick={() => setMobileNavOpen(true)}
        />
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}

export default AppLayout;
