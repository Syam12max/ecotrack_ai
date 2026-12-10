
import React, { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import Navbar from "../Navbar";

function MainLayout({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const applyPreference = () => {
      document.documentElement.classList.toggle(
        "compact-ui",
        localStorage.getItem("ecotrackCompactUi") === "true"
      );
    };
    const closeOnEscape = event => {
      if (event.key === "Escape") setMobileOpen(false);
    };

    applyPreference();
    window.addEventListener("ecotrack-preferences", applyPreference);
    window.addEventListener("storage", applyPreference);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("ecotrack-preferences", applyPreference);
      window.removeEventListener("storage", applyPreference);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <div className={`app-layout${collapsed ? " is-collapsed" : ""}${mobileOpen ? " is-mobile-open" : ""}`}>
      <Sidebar onNavigate={() => setMobileOpen(false)} />
      {mobileOpen && (
        <button
          aria-label="Close navigation"
          className="nav-backdrop"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <div className="main-area">
        <Navbar
          onMenuClick={() => {
            if (window.innerWidth <= 700) {
              setMobileOpen(open => !open);
            } else {
              setCollapsed(value => !value);
            }
          }}
        />
        <main className="page-content">
          {children}
        </main>
      </div>
    </div>
  );
}

export default MainLayout;
