import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Pagination from '../components/shared/Pagination';

const roles = ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'];
const emptyCreateForm = { name: '', email: '', password: '', role: 'Forest Inspector' };

function UserManagement() {
  const { user: currentUser } = useAuth();
  const [result, setResult] = useState({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [query, setQuery] = useState({ q: '', role: '', isActive: '', sortBy: 'name', order: 'asc', page: 1, pageSize: 20 });
  const [createForm, setCreateForm] = useState(emptyCreateForm);
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', role: '', isActive: true });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const queryString = useMemo(() => new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== '')
  ).toString(), [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setResult(await api.get(`/auth/users?${queryString}`));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    load();
  }, [load]);

  const createUser = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api.post('/auth/users', createForm);
      setCreateForm(emptyCreateForm);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (user) => {
    setEditingUser(user);
    setEditForm({ name: user.name, role: user.role, isActive: user.isActive });
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    if (!editingUser) return;
    setError('');
    setSaving(true);
    try {
      await api.patch(`/auth/users/${editingUser._id}`, editForm);
      setEditingUser(null);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (user) => {
    setError('');
    try {
      await api.patch(`/auth/users/${user._id}`, { isActive: !user.isActive });
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const deleteUser = async (user) => {
    if (!window.confirm(`Permanently delete user "${user.name}"?`)) return;
    setError('');
    try {
      await api.delete(`/auth/users/${user._id}`);
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const updateQuery = (key, value) => setQuery((current) => ({ ...current, [key]: value, page: 1 }));

  return (
    <div>
      <div className="page-heading"><div><p className="eyebrow">Administration</p><h1>User & Role Management</h1></div></div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <form className="panel form-grid" onSubmit={createUser}>
        <h2 className="form-grid-heading">Create user</h2>
        <label>Name<input value={createForm.name} onChange={(event) => setCreateForm({ ...createForm, name: event.target.value })} required /></label>
        <label>Email<input type="email" value={createForm.email} onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })} required /></label>
        <label>Temporary password<input type="password" minLength="12" autoComplete="new-password" value={createForm.password} onChange={(event) => setCreateForm({ ...createForm, password: event.target.value })} required /></label>
        <label>Role<select value={createForm.role} onChange={(event) => setCreateForm({ ...createForm, role: event.target.value })}>{roles.map((role) => <option key={role}>{role}</option>)}</select></label>
        <button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create User'}</button>
      </form>

      {editingUser && (
        <form className="panel form-grid" onSubmit={saveEdit}>
          <h2 className="form-grid-heading">Edit {editingUser.name}</h2>
          <label>Name<input value={editForm.name} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} required /></label>
          <label>Role<select value={editForm.role} onChange={(event) => setEditForm({ ...editForm, role: event.target.value })}>{roles.map((role) => <option key={role}>{role}</option>)}</select></label>
          <label className="checkbox-label"><input type="checkbox" checked={editForm.isActive} onChange={(event) => setEditForm({ ...editForm, isActive: event.target.checked })} /> Active account</label>
          <div className="form-actions"><button className="button button-primary" type="submit" disabled={saving}>Save user</button><button className="button button-secondary" type="button" onClick={() => setEditingUser(null)}>Cancel</button></div>
        </form>
      )}

      <section className="panel filter-bar" aria-label="User filters">
        <label>Search<input value={query.q} onChange={(event) => updateQuery('q', event.target.value)} placeholder="Name or email" /></label>
        <label>Role<select value={query.role} onChange={(event) => updateQuery('role', event.target.value)}><option value="">All roles</option>{roles.map((role) => <option key={role}>{role}</option>)}</select></label>
        <label>Status<select value={query.isActive} onChange={(event) => updateQuery('isActive', event.target.value)}><option value="">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
        <label>Sort by<select value={query.sortBy} onChange={(event) => updateQuery('sortBy', event.target.value)}><option value="name">Name</option><option value="email">Email</option><option value="role">Role</option><option value="createdAt">Newest</option></select></label>
      </section>

      {loading ? <p className="loading-state" role="status">Loading users…</p> : (
        <>
          <div className="table-panel">
            <table>
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {result.items.map((user) => (
                  <tr key={user._id}>
                    <td>{user.name}{user._id === currentUser?.id ? ' (you)' : ''}</td>
                    <td>{user.email}</td>
                    <td>{user.role}</td>
                    <td><span className={`status ${user.isActive ? 'status-healthy' : 'status-cancelled'}`}>{user.isActive ? 'Active' : 'Inactive'}</span></td>
                    <td className="table-actions">
                      <button className="button-link" type="button" onClick={() => startEdit(user)}>Edit</button>
                      <button className="button-link" type="button" disabled={user._id === currentUser?.id} onClick={() => toggleActive(user)}>{user.isActive ? 'Deactivate' : 'Activate'}</button>
                      <button className="button-link danger" type="button" disabled={user._id === currentUser?.id} onClick={() => deleteUser(user)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!result.items.length && <p className="empty-state">No users match these filters.</p>}
          </div>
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
    </div>
  );
}

export default UserManagement;
