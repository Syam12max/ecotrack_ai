import React from 'react';

function InspectionTable({ records, canEdit, canUploadEvidence, isAdmin, selectedId, onSelect, onEdit, onDelete }) {
  return (
    <div className="table-panel">
      <table>
        <thead><tr><th>Title</th><th>Forest</th><th>Status</th><th>Incident</th><th>Scheduled</th><th>Findings</th><th>Evidence</th>{(canEdit || canUploadEvidence) && <th>Actions</th>}</tr></thead>
        <tbody>
          {records.map((record) => (
            <tr key={record._id} className={selectedId === record._id ? 'selected-row' : ''}>
              <td>{record.title}</td>
              <td>{record.forestId?.name || '—'}</td>
              <td><span className={`status status-${record.status.toLowerCase().replace(' ', '-')}`}>{record.status}</span></td>
              <td>{record.incidentType && record.incidentType !== 'None' ? `${record.incidentType}${record.severity ? ` · ${record.severity}` : ''}` : '—'}</td>
              <td>{record.scheduledAt ? new Date(record.scheduledAt).toLocaleString() : '—'}</td>
              <td>{record.findings || '—'}</td>
              <td>{record.evidence?.length || 0}</td>
              {(canEdit || canUploadEvidence) && <td className="table-actions">
                {canUploadEvidence && <button className="button-link" type="button" onClick={() => onSelect(record)}>{selectedId === record._id ? 'Hide evidence' : 'Evidence'}</button>}
                {canEdit && <button className="button-link" type="button" onClick={() => onEdit(record)}>Edit</button>}
                {isAdmin && <button className="button-link danger" type="button" onClick={() => onDelete(record)}>Delete</button>}
              </td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!records.length && <p className="empty-state">No inspections match these filters.</p>}
    </div>
  );
}

export default InspectionTable;
