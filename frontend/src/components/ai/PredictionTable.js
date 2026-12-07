import React from "react";
import { Eye, Trash2 } from "lucide-react";

function PredictionTable({ predictions, onView, onDelete, canDelete }) {
  return (
    <div className="content-card table-scroll">
      <table>
        <thead>
          <tr><th>Detection</th><th>Confidence</th><th>Risk</th><th>Model</th><th>Status</th><th>Date</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {predictions.map(item => (
            <tr key={item._id}>
              <td>{item.detectionType || "Unclassified"}</td>
              <td>{item.confidence == null ? "Not reported" : `${(Number(item.confidence) * 100).toFixed(1)}%`}</td>
              <td>{item.riskLevel || "Not reported"}</td>
              <td>{item.modelName || "—"}</td>
              <td>{item.analysisStatus || "—"}</td>
              <td>{item.createdAt && !Number.isNaN(new Date(item.createdAt).getTime()) ? new Date(item.createdAt).toLocaleString() : "—"}</td>
              <td className="row-actions">
                <button type="button" className="icon-button" aria-label={`View ${item.detectionType || "analysis"} details`} onClick={() => onView(item)}><Eye size={15} /></button>
                {canDelete && <button type="button" className="icon-button danger-icon" aria-label={`Delete ${item.detectionType || "analysis"}`} onClick={() => onDelete(item)}><Trash2 size={15} /></button>}
              </td>
            </tr>
          ))}
          {!predictions.length && <tr><td colSpan="7">No analysis records match the selected filters.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default PredictionTable;
