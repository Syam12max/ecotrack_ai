import React from 'react';

function WildlifeForm({ form, setForm, forests, onSubmit, onCancel, submitLabel, saving }) {
  return (
    <form className="panel form-grid" onSubmit={onSubmit}>
      <label>Forest<select value={form.forestId} onChange={(event) => setForm({ ...form, forestId: event.target.value })} required><option value="">Select forest</option>{forests.map((forest) => <option key={forest._id} value={forest._id}>{forest.name}</option>)}</select></label>
      <label>Species name<input value={form.speciesName} onChange={(event) => setForm({ ...form, speciesName: event.target.value })} required /></label>
      <label>Scientific name<input value={form.scientificName} onChange={(event) => setForm({ ...form, scientificName: event.target.value })} /></label>
      <label>Conservation status<input value={form.conservationStatus} onChange={(event) => setForm({ ...form, conservationStatus: event.target.value })} placeholder="Endangered, Vulnerable…" /></label>
      <label>Population estimate<input type="number" min="0" step="any" value={form.populationEstimate} onChange={(event) => setForm({ ...form, populationEstimate: event.target.value })} /></label>
      <label>Habitat area<input value={form.habitatArea} onChange={(event) => setForm({ ...form, habitatArea: event.target.value })} /></label>
      <label>Existing sightings count<input type="number" min="0" step="1" value={form.sightings} onChange={(event) => setForm({ ...form, sightings: event.target.value })} /></label>
      <label>Latitude<input type="number" min="-90" max="90" step="any" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} /></label>
      <label>Longitude<input type="number" min="-180" max="180" step="any" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} /></label>
      <label>Notes<textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>
        {onCancel && <button className="button button-secondary" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export default WildlifeForm;
