import React from 'react';

function InspectionForm({ form, setForm, forests, inspectors, isAdmin, onSubmit, onCancel, submitLabel, saving }) {
  return (
    <form className="panel form-grid" onSubmit={onSubmit}>
      <label>Forest<select value={form.forestId} onChange={(event) => setForm({ ...form, forestId: event.target.value })} required><option value="">Select forest</option>{forests.map((forest) => <option key={forest._id} value={forest._id}>{forest.name}</option>)}</select></label>
      <label>Inspection title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
      <label>Scheduled date<input type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} /></label>
      <label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option>Scheduled</option><option>In Progress</option><option>Completed</option><option>Cancelled</option></select></label>
      <label>Incident type<select value={form.incidentType} onChange={(event) => setForm({ ...form, incidentType: event.target.value })}><option>None</option><option>Illegal Logging</option><option>Encroachment</option><option>Fire</option><option>Other</option></select></label>
      <label>Severity<select value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}><option value="">Select severity</option><option>Low</option><option>Moderate</option><option>High</option><option>Critical</option></select></label>
      {isAdmin && <label>Assigned inspector<select value={form.inspector} onChange={(event) => setForm({ ...form, inspector: event.target.value })}><option value="">Unassigned</option>{inspectors.map((inspector) => <option key={inspector._id} value={inspector._id}>{inspector.name} ({inspector.email})</option>)}</select></label>}
      <label>Latitude<input type="number" min="-90" max="90" step="any" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} /></label>
      <label>Longitude<input type="number" min="-180" max="180" step="any" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} /></label>
      <label>Observations<textarea value={form.observations} onChange={(event) => setForm({ ...form, observations: event.target.value })} /></label>
      <label>Findings<textarea value={form.findings} onChange={(event) => setForm({ ...form, findings: event.target.value })} /></label>
      <label>Recommendations<textarea value={form.recommendations} onChange={(event) => setForm({ ...form, recommendations: event.target.value })} /></label>
      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>
        {onCancel && <button className="button button-secondary" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export default InspectionForm;
