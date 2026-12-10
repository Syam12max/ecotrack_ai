import React from 'react';

function ForestForm({ form, setForm, onSubmit, onCancel, submitLabel, saving }) {
  return (
    <form className="panel form-grid" onSubmit={onSubmit}>
      <label>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
      <label>Location<input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} required /></label>
      <label>Area (hectares)<input type="number" min="0" step="any" value={form.areaHectares} onChange={(event) => setForm({ ...form, areaHectares: event.target.value })} /></label>
      <label>Forest type<input value={form.forestType} onChange={(event) => setForm({ ...form, forestType: event.target.value })} /></label>
      <label>Classification<input value={form.forestClass} onChange={(event) => setForm({ ...form, forestClass: event.target.value })} placeholder="Protected, reserve…" /></label>
      <label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option>Healthy</option><option>At Risk</option><option>Critical</option></select></label>
      <label>Latitude<input type="number" min="-90" max="90" step="any" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} /></label>
      <label>Longitude<input type="number" min="-180" max="180" step="any" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} /></label>
      <label>Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      <label className="wide-field">Boundary GeoJSON Polygon<textarea value={form.boundary} onChange={(event) => setForm({ ...form, boundary: event.target.value })} placeholder='{"type":"Polygon","coordinates":[[[longitude,latitude],...]]}' /></label>
      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>
        {onCancel && <button className="button button-secondary" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export default ForestForm;
