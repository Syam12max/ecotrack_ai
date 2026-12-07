import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import Pagination from '../../components/shared/Pagination';
import InspectionForm from './components/InspectionForm';
import InspectionTable from './components/InspectionTable';

const emptyForm = {
  title: '',
  forestId: '',
  inspector: '',
  scheduledAt: '',
  status: 'Scheduled',
  observations: '',
  findings: '',
  recommendations: '',
  incidentType: 'None',
  severity: '',
  latitude: '',
  longitude: '',
};

function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function toInspectionForm(record) {
  return {
    title: record.title || '',
    forestId: record.forestId?._id || record.forestId || '',
    inspector: record.inspector?._id || record.inspector || '',
    scheduledAt: localDateTime(record.scheduledAt),
    status: record.status || 'Scheduled',
    observations: record.observations || '',
    findings: record.findings || '',
    recommendations: record.recommendations || '',
    incidentType: record.incidentType || 'None',
    severity: record.severity || '',
    latitude: record.coordinates?.latitude ?? '',
    longitude: record.coordinates?.longitude ?? '',
  };
}

function EvidenceImage({ inspectionId, evidence, onError }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    api.getBlob(`/inspections/${inspectionId}/evidence/${evidence.fileId}`)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setSrc(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(onError);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [inspectionId, evidence.fileId, onError]);
  return src ? <a href={src} target="_blank" rel="noreferrer"><img className="evidence-thumbnail" src={src} alt={evidence.filename} /></a> : <span className="loading-inline">Loading image…</span>;
}

function Inspections() {
  const { user } = useAuth();
  const [result, setResult] = useState({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [query, setQuery] = useState({ q: '', status: '', incidentType: '', sortBy: 'scheduledAt', order: 'desc', page: 1, pageSize: 20 });
  const [forests, setForests] = useState([]);
  const [inspectors, setInspectors] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canEdit = ['Admin', 'Forest Inspector'].includes(user?.role);
  const canCreate = canEdit;
  const canUploadEvidence = ['Admin', 'Forest Officer', 'Forest Inspector'].includes(user?.role);
  const isAdmin = user?.role === 'Admin';
  const handleEvidenceError = useCallback((requestError) => setError(requestError.message), []);

  const queryString = useMemo(() => new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== '')
  ).toString(), [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setResult(await api.get(`/inspections?${queryString}`));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    load();
    api.get('/forests?page=1&pageSize=100&sortBy=name&order=asc')
      .then((data) => setForests(data.items))
      .catch((requestError) => setError(requestError.message));
    if (isAdmin) {
      api.get('/auth/users?role=Forest%20Inspector&page=1&pageSize=100&sortBy=name')
        .then((data) => setInspectors(data.items))
        .catch((requestError) => setError(requestError.message));
    }
  }, [load, isAdmin]);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const payload = {
      ...form,
      scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : undefined,
    };
    delete payload.latitude;
    delete payload.longitude;
    if (!isAdmin) delete payload.inspector;
    if (form.latitude !== '' || form.longitude !== '') {
      payload.coordinates = { latitude: Number(form.latitude), longitude: Number(form.longitude) };
    }
    if (!payload.severity) delete payload.severity;
    setSaving(true);
    try {
      if (editingId) await api.patch(`/inspections/${editingId}`, payload);
      else await api.post('/inspections', payload);
      resetForm();
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const edit = (record) => {
    setForm(toInspectionForm(record));
    setEditingId(record._id);
  };

  const remove = async (record) => {
    if (!window.confirm(`Delete inspection "${record.title}" and its evidence?`)) return;
    setError('');
    try {
      await api.delete(`/inspections/${record._id}`);
      if (selectedId === record._id) setSelectedId(null);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const uploadEvidence = async (inspectionId, event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    const payload = new FormData();
    payload.append('file', file);
    try {
      await api.upload(`/inspections/${inspectionId}/evidence`, payload);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      event.target.value = '';
    }
  };

  const removeEvidence = async (inspectionId, fileId) => {
    if (!window.confirm('Delete this evidence image?')) return;
    setError('');
    try {
      await api.delete(`/inspections/${inspectionId}/evidence/${fileId}`);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const selectedRecord = result.items.find((record) => record._id === selectedId);
  const updateQuery = (key, value) => setQuery((current) => ({ ...current, [key]: value, page: 1 }));

  return (
    <div>
      <div className="page-heading"><div><p className="eyebrow">Module</p><h1>Forest Inspection & Monitoring</h1></div></div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {canCreate && (
        <InspectionForm
          form={form}
          setForm={setForm}
          forests={forests}
          inspectors={inspectors}
          isAdmin={isAdmin}
          onSubmit={submit}
          onCancel={resetForm}
          submitLabel={editingId ? 'Save Inspection Changes' : 'Create Inspection'}
          saving={saving}
        />
      )}

      <section className="panel filter-bar" aria-label="Inspection filters">
        <label>Search<input value={query.q} onChange={(event) => updateQuery('q', event.target.value)} placeholder="Title, finding, incident" /></label>
        <label>Status<select value={query.status} onChange={(event) => updateQuery('status', event.target.value)}><option value="">All statuses</option><option>Scheduled</option><option>In Progress</option><option>Completed</option><option>Cancelled</option></select></label>
        <label>Incident type<select value={query.incidentType} onChange={(event) => updateQuery('incidentType', event.target.value)}><option value="">All incidents</option><option>Illegal Logging</option><option>Encroachment</option><option>Fire</option><option>Other</option></select></label>
        <label>Sort by<select value={query.sortBy} onChange={(event) => updateQuery('sortBy', event.target.value)}><option value="scheduledAt">Scheduled</option><option value="title">Title</option><option value="status">Status</option><option value="createdAt">Newest</option></select></label>
        <label>Order<select value={query.order} onChange={(event) => updateQuery('order', event.target.value)}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      </section>

      {loading ? <p className="loading-state" role="status">Loading inspections…</p> : (
        <>
          <InspectionTable
            records={result.items}
            canEdit={canEdit}
            canUploadEvidence={canUploadEvidence}
            isAdmin={isAdmin}
            selectedId={selectedId}
            onSelect={(record) => setSelectedId(record._id === selectedId ? null : record._id)}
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

      {selectedRecord && (
        <section className="panel">
          <h2>{selectedRecord.title}: evidence</h2>
          {canUploadEvidence && (
            <label className="upload-field">Add evidence image (JPEG, PNG, WebP; up to 10 MB)
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => uploadEvidence(selectedRecord._id, event)} />
            </label>
          )}
          {!selectedRecord.evidence?.length && <p className="empty-state">No evidence uploaded.</p>}
          <div className="evidence-grid">
            {selectedRecord.evidence?.map((evidence) => (
              <article className="evidence-card" key={evidence.fileId}>
                <EvidenceImage
                  inspectionId={selectedRecord._id}
                  evidence={evidence}
                  onError={handleEvidenceError}
                />
                <span>{evidence.filename} · {(evidence.size / 1024 / 1024).toFixed(2)} MB</span>
                {(isAdmin || (user?.role === 'Forest Inspector' && selectedRecord.inspector?._id === user.id)) && (
                  <button className="button-link danger" type="button" onClick={() => removeEvidence(selectedRecord._id, evidence.fileId)}>Delete image</button>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default Inspections;
