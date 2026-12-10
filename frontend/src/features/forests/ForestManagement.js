import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import Pagination from '../../components/shared/Pagination';
import ForestForm from './components/ForestForm';
import ForestTable from './components/ForestTable';

const emptyForm = {
  name: '',
  location: '',
  areaHectares: '',
  forestType: '',
  forestClass: '',
  status: 'Healthy',
  description: '',
  latitude: '',
  longitude: '',
  boundary: '',
};
const emptyPlantation = { speciesName: '', treesPlanted: '', plantedAt: '', notes: '' };
const emptyActivity = { activityType: '', description: '', occurredAt: '' };

function recordToForm(record) {
  return {
    name: record.name || '',
    location: record.location || '',
    areaHectares: record.areaHectares ?? '',
    forestType: record.forestType || '',
    forestClass: record.forestClass || '',
    status: record.status || 'Healthy',
    description: record.description || '',
    latitude: record.coordinates?.latitude ?? '',
    longitude: record.coordinates?.longitude ?? '',
    boundary: record.boundary ? JSON.stringify(record.boundary) : '',
  };
}

function ForestManagement() {
  const { user } = useAuth();
  const [result, setResult] = useState({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [query, setQuery] = useState({ q: '', status: '', sortBy: 'name', order: 'asc', page: 1, pageSize: 20 });
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [plantation, setPlantation] = useState(emptyPlantation);
  const [plantationEditingId, setPlantationEditingId] = useState(null);
  const [activity, setActivity] = useState(emptyActivity);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canWrite = ['Admin', 'Forest Officer'].includes(user?.role);
  const isAdmin = user?.role === 'Admin';

  const queryString = useMemo(() => new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== '')
  ).toString(), [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setResult(await api.get(`/forests?${queryString}`));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const payload = {
      ...form,
      areaHectares: form.areaHectares === '' ? undefined : Number(form.areaHectares),
    };
    delete payload.latitude;
    delete payload.longitude;
    delete payload.boundary;
    if (form.latitude !== '' || form.longitude !== '') {
      payload.coordinates = { latitude: Number(form.latitude), longitude: Number(form.longitude) };
    }
    if (form.boundary.trim()) {
      try {
        payload.boundary = JSON.parse(form.boundary);
      } catch {
        setError('Boundary must be valid GeoJSON Polygon JSON.');
        return;
      }
    }

    setSaving(true);
    try {
      if (editingId) await api.patch(`/forests/${editingId}`, payload);
      else await api.post('/forests', payload);
      resetForm();
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const edit = (record) => {
    setForm(recordToForm(record));
    setEditingId(record._id);
    setSelectedId(record._id);
  };

  const remove = async (record) => {
    if (!window.confirm(`Delete forest record "${record.name}"?`)) return;
    setError('');
    try {
      await api.delete(`/forests/${record._id}`);
      if (selectedId === record._id) setSelectedId(null);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const savePlantation = async (event) => {
    event.preventDefault();
    if (!selectedId) return;
    setError('');
    try {
      const payload = {
        ...plantation,
        treesPlanted: Number(plantation.treesPlanted),
        plantedAt: plantation.plantedAt || undefined,
      };
      if (plantationEditingId) await api.patch(`/forests/${selectedId}/plantations/${plantationEditingId}`, payload);
      else await api.post(`/forests/${selectedId}/plantations`, payload);
      setPlantation(emptyPlantation);
      setPlantationEditingId(null);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const deletePlantation = async (plantationId) => {
    if (!window.confirm('Delete this plantation record?')) return;
    setError('');
    try {
      await api.delete(`/forests/${selectedId}/plantations/${plantationId}`);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const editPlantation = (item) => {
    setPlantation({
      speciesName: item.speciesName || '',
      treesPlanted: item.treesPlanted ?? '',
      plantedAt: item.plantedAt ? new Date(item.plantedAt).toISOString().slice(0, 10) : '',
      notes: item.notes || '',
    });
    setPlantationEditingId(item._id);
  };

  const addActivity = async (event) => {
    event.preventDefault();
    if (!selectedId) return;
    setError('');
    try {
      await api.post(`/forests/${selectedId}/activities`, {
        ...activity,
        occurredAt: activity.occurredAt ? new Date(activity.occurredAt).toISOString() : undefined,
      });
      setActivity(emptyActivity);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const selectedForest = result.items.find((record) => record._id === selectedId);
  const updateQuery = (key, value) => setQuery((current) => ({ ...current, [key]: value, page: 1 }));

  return (
    <div>
      <div className="page-heading"><div><p className="eyebrow">Module</p><h1>Forest Management</h1></div></div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {canWrite && (
        <ForestForm
          form={form}
          setForm={setForm}
          onSubmit={submit}
          onCancel={resetForm}
          submitLabel={editingId ? 'Save Forest Changes' : 'Add Forest Record'}
          saving={saving}
        />
      )}

      <section className="panel filter-bar" aria-label="Forest filters">
        <label>Search<input value={query.q} onChange={(event) => updateQuery('q', event.target.value)} placeholder="Name, location, type" /></label>
        <label>Status<select value={query.status} onChange={(event) => updateQuery('status', event.target.value)}><option value="">All statuses</option><option>Healthy</option><option>At Risk</option><option>Critical</option></select></label>
        <label>Sort by<select value={query.sortBy} onChange={(event) => updateQuery('sortBy', event.target.value)}><option value="name">Name</option><option value="areaHectares">Area</option><option value="status">Status</option><option value="createdAt">Newest</option></select></label>
        <label>Order<select value={query.order} onChange={(event) => updateQuery('order', event.target.value)}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      </section>

      {loading ? <p className="loading-state" role="status">Loading forest records…</p> : (
        <>
          <ForestTable
            records={result.items}
            canWrite={canWrite}
            isAdmin={isAdmin}
            selectedId={selectedId}
            onSelect={(record) => {
              setSelectedId(record._id === selectedId ? null : record._id);
              setPlantation(emptyPlantation);
              setPlantationEditingId(null);
            }}
            onEdit={edit}
            onDelete={remove}
          />
          <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.total}
            totalPages={result.totalPages}
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPageSizeChange={(pageSize) => setQuery((current) => ({ ...current, page: 1, pageSize }))}
          />
        </>
      )}

      {selectedForest && canWrite && (
        <section className="panel">
          <h2>{selectedForest.name}: plantations and activity log</h2>
          <div className="detail-grid">
            <form className="form-grid" onSubmit={savePlantation}>
              <h3>Record plantation</h3>
              <label>Tree species<input required value={plantation.speciesName} onChange={(event) => setPlantation({ ...plantation, speciesName: event.target.value })} /></label>
              <label>Number planted<input type="number" min="0" step="1" required value={plantation.treesPlanted} onChange={(event) => setPlantation({ ...plantation, treesPlanted: event.target.value })} /></label>
              <label>Planting date<input type="date" value={plantation.plantedAt} onChange={(event) => setPlantation({ ...plantation, plantedAt: event.target.value })} /></label>
              <label>Notes<input value={plantation.notes} onChange={(event) => setPlantation({ ...plantation, notes: event.target.value })} /></label>
              <div className="form-actions"><button className="button button-primary" type="submit">{plantationEditingId ? 'Save plantation' : 'Add plantation'}</button>{plantationEditingId && <button className="button button-secondary" type="button" onClick={() => { setPlantation(emptyPlantation); setPlantationEditingId(null); }}>Cancel</button>}</div>
            </form>
            <form className="form-grid" onSubmit={addActivity}>
              <h3>Log forest activity</h3>
              <label>Activity<input required value={activity.activityType} onChange={(event) => setActivity({ ...activity, activityType: event.target.value })} placeholder="Patrol, restoration, firebreak…" /></label>
              <label>Date/time<input type="datetime-local" value={activity.occurredAt} onChange={(event) => setActivity({ ...activity, occurredAt: event.target.value })} /></label>
              <label>Description<textarea required value={activity.description} onChange={(event) => setActivity({ ...activity, description: event.target.value })} /></label>
              <button className="button button-primary" type="submit">Add activity</button>
            </form>
          </div>
          <h3>Plantation records</h3>
          {!selectedForest.plantations?.length && <p className="empty-state">No plantation records.</p>}
          {selectedForest.plantations?.map((item) => (
            <div className="record-line" key={item._id}>
              <span>{item.speciesName} — {item.treesPlanted} trees {item.plantedAt ? `· ${new Date(item.plantedAt).toLocaleDateString()}` : ''}</span>
              {canWrite && <button className="button-link" type="button" onClick={() => editPlantation(item)}>Edit</button>}
              {isAdmin && <button className="button-link danger" type="button" onClick={() => deletePlantation(item._id)}>Delete</button>}
            </div>
          ))}
          <h3>Activity history</h3>
          {!selectedForest.activities?.length && <p className="empty-state">No activities recorded.</p>}
          {selectedForest.activities?.map((item) => (
            <div className="record-line" key={item._id}>
              <span>{new Date(item.occurredAt).toLocaleString()} — <strong>{item.activityType}</strong>: {item.description}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

export default ForestManagement;
