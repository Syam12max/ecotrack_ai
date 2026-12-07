import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import Pagination from '../../components/shared/Pagination';
import WildlifeForm from './components/WildlifeForm';
import WildlifeTable from './components/WildlifeTable';
import { toReportPayload } from './reportPayload';

const emptyForm = {
  speciesName: '',
  scientificName: '',
  conservationStatus: '',
  populationEstimate: '',
  habitatArea: '',
  sightings: '',
  notes: '',
  forestId: '',
  latitude: '',
  longitude: '',
};
const emptyReport = {
  reportType: 'Sighting',
  reportedAt: '',
  populationCount: '',
  severity: '',
  description: '',
  latitude: '',
  longitude: '',
  resolved: false,
};
const knownConservationStatuses = ['Endangered', 'Vulnerable'];

function toWildlifeForm(record) {
  return {
    speciesName: record.speciesName || '',
    scientificName: record.scientificName || '',
    conservationStatus: record.conservationStatus || '',
    populationEstimate: record.populationEstimate ?? '',
    habitatArea: record.habitatArea || '',
    sightings: record.sightings ?? '',
    notes: record.notes || '',
    forestId: record.forestId?._id || record.forestId || '',
    latitude: record.coordinates?.latitude ?? '',
    longitude: record.coordinates?.longitude ?? '',
  };
}

function toReportForm(report) {
  const reportDate = report.reportedAt ? new Date(report.reportedAt) : null;
  return {
    reportType: report.reportType,
    reportedAt: reportDate
      ? new Date(reportDate.getTime() - reportDate.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : '',
    populationCount: report.populationCount ?? '',
    severity: report.severity || '',
    description: report.description || '',
    latitude: report.coordinates?.latitude ?? '',
    longitude: report.coordinates?.longitude ?? '',
    resolved: Boolean(report.resolved),
  };
}

function WildlifeManagement() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedRecordId = searchParams.get('recordId');
  const requestedReportId = searchParams.get('reportId');
  const hasRecordContext = searchParams.has('recordId');
  const [result, setResult] = useState({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [query, setQuery] = useState({ q: '', conservationStatus: '', sortBy: 'speciesName', order: 'asc', page: 1, pageSize: 20 });
  const [conservationStatuses, setConservationStatuses] = useState([]);
  const [forests, setForests] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [reportForm, setReportForm] = useState(emptyReport);
  const [reportEditingId, setReportEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canWrite = ['Admin', 'Wildlife Officer'].includes(user?.role);
  const isAdmin = user?.role === 'Admin';

  const queryString = useMemo(() => {
    const params = hasRecordContext
      ? new URLSearchParams({ recordId: requestedRecordId || '' })
      : new URLSearchParams(Object.entries(query).filter(([, value]) => value !== ''));
    return params.toString();
  }, [hasRecordContext, query, requestedRecordId]);
  const conservationStatusOptions = useMemo(
    () => [...new Set([...knownConservationStatuses, ...conservationStatuses])]
      .sort((left, right) => left.localeCompare(right)),
    [conservationStatuses]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get(`/wildlife?${queryString}`);
      setResult(data);
      if (hasRecordContext) {
        const sourceRecord = data.items.find((record) => String(record._id).toLowerCase() === requestedRecordId?.toLowerCase());
        setSelectedId(sourceRecord?._id || null);
        if (!sourceRecord) setError('The requested Wildlife record is unavailable.');
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [hasRecordContext, queryString, requestedRecordId]);

  useEffect(() => {
    load();
    api.get('/forests?page=1&pageSize=100&sortBy=name&order=asc')
      .then((data) => setForests(data.items))
      .catch((requestError) => setError(requestError.message));
  }, [load]);

  useEffect(() => {
    api.get('/wildlife/conservation-statuses')
      .then((data) => setConservationStatuses(data.items))
      .catch((requestError) => setError(requestError.message));
  }, []);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const payload = {
      ...form,
      populationEstimate: form.populationEstimate === '' ? undefined : Number(form.populationEstimate),
      sightings: form.sightings === '' ? undefined : Number(form.sightings),
    };
    delete payload.latitude;
    delete payload.longitude;
    if (form.latitude !== '' || form.longitude !== '') {
      payload.coordinates = { latitude: Number(form.latitude), longitude: Number(form.longitude) };
    }
    setSaving(true);
    try {
      if (editingId) await api.patch(`/wildlife/${editingId}`, payload);
      else await api.post('/wildlife', payload);
      resetForm();
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const edit = (record) => {
    setForm(toWildlifeForm(record));
    setEditingId(record._id);
  };

  const remove = async (record) => {
    if (!window.confirm(`Delete wildlife record "${record.speciesName}"?`)) return;
    setError('');
    try {
      await api.delete(`/wildlife/${record._id}`);
      if (selectedId === record._id) setSelectedId(null);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const submitReport = async (event) => {
    event.preventDefault();
    if (!selectedId) return;
    setError('');
    let payload;
    try {
      payload = toReportPayload(reportForm);
    } catch (validationError) {
      setError(validationError.message);
      return;
    }
    setSaving(true);
    try {
      if (reportEditingId) await api.patch(`/wildlife/${selectedId}/reports/${reportEditingId}`, payload);
      else await api.post(`/wildlife/${selectedId}/reports`, payload);
      setReportForm(emptyReport);
      setReportEditingId(null);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteReport = async (reportId) => {
    if (!window.confirm('Delete this wildlife report?')) return;
    setError('');
    try {
      await api.delete(`/wildlife/${selectedId}/reports/${reportId}`);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const visibleRecords = useMemo(
    () => (hasRecordContext
      ? result.items.filter((record) => String(record._id).toLowerCase() === requestedRecordId?.toLowerCase())
      : result.items),
    [hasRecordContext, requestedRecordId, result.items]
  );
  const selectedRecord = visibleRecords.find((record) => record._id === selectedId);
  const selectedReport = selectedRecord?.reports?.find((report) => report._id === requestedReportId);
  useEffect(() => {
    if (!selectedReport) return;
    document.getElementById(`wildlife-report-${selectedReport._id}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [selectedReport]);

  const updateQuery = (key, value) => setQuery((current) => ({ ...current, [key]: value, page: 1 }));
  const backToAllRecords = () => {
    const params = new URLSearchParams(searchParams);
    params.delete('recordId');
    params.delete('reportId');
    setSearchParams(params, { replace: true });
    setSelectedId(null);
    setReportForm(emptyReport);
    setReportEditingId(null);
  };

  return (
    <div>
      <div className="page-heading">
        <div><p className="eyebrow">Module</p><h1>Wildlife Management</h1></div>
        {hasRecordContext && <button className="button button-secondary" type="button" onClick={backToAllRecords}>Back to All Wildlife Records</button>}
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {canWrite && (
        <WildlifeForm
          form={form}
          setForm={setForm}
          forests={forests}
          onSubmit={submit}
          onCancel={resetForm}
          submitLabel={editingId ? 'Save Wildlife Changes' : 'Add Wildlife Record'}
          saving={saving}
        />
      )}

      <section className="panel filter-bar" aria-label="Wildlife filters">
        <label>Search<input value={query.q} onChange={(event) => updateQuery('q', event.target.value)} placeholder="Species, scientific name, habitat" /></label>
        <label>Conservation status<select value={query.conservationStatus} onChange={(event) => updateQuery('conservationStatus', event.target.value)}>
          <option value="">All statuses</option>
          {conservationStatusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
        </select></label>
        <label>Sort by<select value={query.sortBy} onChange={(event) => updateQuery('sortBy', event.target.value)}><option value="speciesName">Species</option><option value="populationEstimate">Population</option><option value="sightings">Sightings</option><option value="createdAt">Newest</option></select></label>
        <label>Order<select value={query.order} onChange={(event) => updateQuery('order', event.target.value)}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      </section>

      {loading ? <p className="loading-state" role="status">Loading wildlife records…</p> : (
        <>
          {hasRecordContext && !visibleRecords.length
            ? <p className="empty-state">The requested Wildlife record could not be found.</p>
            : <WildlifeTable
              records={visibleRecords}
              canViewReports
              canWrite={canWrite}
              isAdmin={isAdmin}
              selectedId={selectedId}
              onSelect={(record) => setSelectedId(record._id === selectedId ? null : record._id)}
              onEdit={edit}
              onDelete={remove}
            />}
          {!hasRecordContext && <Pagination
            page={result.page}
            pageSize={result.pageSize}
            total={result.total}
            totalPages={result.totalPages}
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPageSizeChange={(pageSize) => { setQuery((current) => ({ ...current, page: 1, pageSize })); }}
          />}
        </>
      )}

      {selectedRecord && (
        <section className="panel">
          <h2>{selectedRecord.speciesName}: sightings, population, conflicts and incidents</h2>
          {requestedReportId && !selectedReport && <p className="alert alert-error" role="alert">The requested Wildlife report is no longer available on this record.</p>}
          {canWrite && <form className="form-grid" onSubmit={submitReport}>
            <label>Report type<select value={reportForm.reportType} onChange={(event) => setReportForm({ ...reportForm, reportType: event.target.value })}><option>Sighting</option><option>Population</option><option>Conflict</option><option>Incident</option></select></label>
            <label>Reported at<input type="datetime-local" value={reportForm.reportedAt} onChange={(event) => setReportForm({ ...reportForm, reportedAt: event.target.value })} /></label>
            <label>Population count<input type="number" min="0" step="1" value={reportForm.populationCount} onChange={(event) => setReportForm({ ...reportForm, populationCount: event.target.value })} /></label>
            <label>Severity<select required={['Conflict', 'Incident'].includes(reportForm.reportType)} value={reportForm.severity} onChange={(event) => setReportForm({ ...reportForm, severity: event.target.value })}><option value="">Not specified</option><option>Low</option><option>Moderate</option><option>High</option><option>Critical</option></select></label>
            <label>Latitude<input type="number" min="-90" max="90" step="any" value={reportForm.latitude} onChange={(event) => setReportForm({ ...reportForm, latitude: event.target.value })} /></label>
            <label>Longitude<input type="number" min="-180" max="180" step="any" value={reportForm.longitude} onChange={(event) => setReportForm({ ...reportForm, longitude: event.target.value })} /></label>
            <label>Description<textarea required value={reportForm.description} onChange={(event) => setReportForm({ ...reportForm, description: event.target.value })} /></label>
            <label className="checkbox-label"><input type="checkbox" checked={reportForm.resolved} onChange={(event) => setReportForm({ ...reportForm, resolved: event.target.checked })} /> Resolved</label>
            <div className="form-actions"><button className="button button-primary" type="submit" disabled={saving}>{reportEditingId ? 'Save report' : 'Add report'}</button>{reportEditingId && <button className="button button-secondary" type="button" onClick={() => { setReportForm(emptyReport); setReportEditingId(null); }}>Cancel</button>}</div>
          </form>}
          <div className="report-list">
            {!selectedRecord.reports?.length && <p className="empty-state">No sightings or incident reports recorded.</p>}
            {selectedRecord.reports?.map((report) => (
              <article
                className={`report-card${selectedReport?._id === report._id ? ' report-card-selected' : ''}`}
                id={`wildlife-report-${report._id}`}
                key={report._id}
              >
                <div><strong>{report.reportType}</strong> {report.severity && <span className="status status-at-risk">{report.severity}</span>} <span>{new Date(report.reportedAt).toLocaleString()}</span></div>
                <p>{report.description}</p>
                {report.populationCount !== undefined && <span>Population count: {report.populationCount}</span>}
                {canWrite && <div className="table-actions">
                  <button className="button-link" type="button" onClick={() => { setReportForm(toReportForm(report)); setReportEditingId(report._id); }}>Edit</button>
                  <button className="button-link danger" type="button" onClick={() => deleteReport(report._id)}>Delete</button>
                </div>}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default WildlifeManagement;
