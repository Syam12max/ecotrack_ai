import React from 'react';

function WildlifeTable({ records, canViewReports, canWrite, isAdmin, selectedId, onSelect, onEdit, onDelete }) {
  const showActions = canViewReports || canWrite;
  return (
    <div className="table-panel">
      <table>
        <thead><tr><th>Species</th><th>Scientific name</th><th>Conservation</th><th>Population</th><th>Habitat</th>{showActions && <th>Actions</th>}</tr></thead>
        <tbody>
          {records.map((record) => (
            <tr key={record._id} className={selectedId === record._id ? 'selected-row' : ''}>
              <td>{record.speciesName}</td>
              <td>{record.scientificName || '—'}</td>
              <td>{record.conservationStatus || '—'}</td>
              <td>{record.populationEstimate ?? '—'}</td>
              <td>{record.habitatArea || '—'}</td>
              {showActions && <td className="table-actions">
                {canViewReports && <button className="button-link" type="button" onClick={() => onSelect(record)}>{selectedId === record._id ? 'Hide reports' : `Reports (${record.reports?.length || 0})`}</button>}
                {canWrite && <button className="button-link" type="button" onClick={() => onEdit(record)}>Edit</button>}
                {canWrite && isAdmin && <button className="button-link danger" type="button" onClick={() => onDelete(record)}>Delete</button>}
              </td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!records.length && <p className="empty-state">No wildlife records match these filters.</p>}
    </div>
  );
}

export default WildlifeTable;
