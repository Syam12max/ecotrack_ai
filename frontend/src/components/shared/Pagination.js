import React from 'react';

function Pagination({ page, pageSize, total, totalPages, onPageChange, onPageSizeChange }) {
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div className="pagination" aria-label="Pagination">
      <span>{`Showing ${start}-${end} of ${total}`}</span>
      <label>
        Rows
        <select value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
          {[10, 20, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <button type="button" className="button button-secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</button>
      <span>{`Page ${page} of ${Math.max(totalPages, 1)}`}</span>
      <button type="button" className="button button-secondary" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Next</button>
    </div>
  );
}

export default Pagination;
