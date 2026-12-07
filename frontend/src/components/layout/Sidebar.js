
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
