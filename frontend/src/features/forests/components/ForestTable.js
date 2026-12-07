import React from 'react';

function ForestTable({ records, canWrite, isAdmin, selectedId, onSelect, onEdit, onDelete }) {
  return (
    <div className="table-panel">
      <table>
        <thead><tr><th>Name</th><th>Location</th><th>Area</th><th>Forest type / class</th><th>Status</th>{canWrite && <th>Actions</th>}</tr></thead>
        <tbody>
          {records.map((record) => (
            <tr key={record._id} className={selectedId === record._id ? 'selected-row' : ''}>
              <td>{record.name}</td>
              <td>{record.location}</td>
              <td>{record.areaHectares ?? 0} ha</td>
              <td>{[record.forestType, record.forestClass].filter(Boolean).join(' · ') || '—'}</td>
              <td><span className={`status status-${record.status.toLowerCase().replace(' ', '-')}`}>{record.status}</span></td>
              {canWrite && <td className="table-actions">
                <button className="button-link" type="button" onClick={() => onSelect(record)}>{selectedId === record._id ? 'Hide records' : 'Plantations & activity'}</button>
                <button className="button-link" type="button" onClick={() => onEdit(record)}>Edit</button>
                {isAdmin && <button className="button-link danger" type="button" onClick={() => onDelete(record)}>Delete</button>}
              </td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!records.length && <p className="empty-state">No forest records match these filters.</p>}
    </div>
  );
}

export default ForestTable;
