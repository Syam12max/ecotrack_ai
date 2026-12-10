
import React from "react";

function StatCard({ title, value, subtitle, icon: Icon, color }) {
  return (
    <div className="stat-card">
      <div>
        <p>{title}</p>
        <h2>{value}</h2>
        <small>{subtitle}</small>
      </div>

      <div className={`stat-icon ${color}`}>
        <Icon size={25} />
      </div>
    </div>
  );
}

export default StatCard;
