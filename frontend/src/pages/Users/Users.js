import React, { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, Pencil, Plus, UserRoundCheck, X } from "lucide-react";
import api from "../../services/api";
import { getStoredUser } from "../../services/authService";

const userRoles = [
  ["super_admin", "Super Admin"],
  ["forest_officer", "Forest Officer"],
  ["field_staff", "Field Staff / Forest Ranger"],
  ["public_user", "Public User"]
];
const legacyRoles = [
  ["admin", "Administrator"],
  ["analyst", "Analyst"],
  ["viewer", "Viewer"]
];
const primaryRoleValues = new Set(userRoles.map(([role]) => role));
const legacyRoleValues = new Set(legacyRoles.map(([role]) => role));
const roleFilterOptions = [...userRoles, ...legacyRoles.map(([role, label]) => [
  role,
  `${label} (legacy)`
])];
const emptyUser = { name: "", email: "", role: "", password: "" };

function getEditableRoleOptions(editing, canAssignSuperAdmin) {
  let options = canAssignSuperAdmin
    ? userRoles
    : userRoles.filter(([role]) => role !== "super_admin");
  if (!editing) return options;

  if (primaryRoleValues.has(editing.role) && !options.some(([role]) => role === editing.role)) {
    const currentRole = userRoles.find(([role]) => role === editing.role);
    options = [...options, [editing.role, `${currentRole[1]} (keep current)`]];
  }
  const legacyRole = legacyRoles.find(([role]) => role === editing.role);
  return legacyRole
    ? [...options, [editing.role, `${legacyRole[1]} (legacy; keep current)`]]
    : options;
}

function getRecords(response) {
  const records = response?.data?.data ?? response?.data;
  return Array.isArray(records) ? records : [];
}

function UsersPage() {
  const canAssignSuperAdmin = getStoredUser()?.role === "super_admin";
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [activeFilter, setActiveFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [passwordTarget, setPasswordTarget] = useState(null);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyUser);
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);

  const loadUsers = useCallback(async signal => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/users", {
        params: {
          search: search.trim() || undefined,
          role: roleFilter,
          active: activeFilter
        },
        signal
      });
      setUsers(getRecords(response));
    } catch (requestError) {
      if (signal?.aborted) return;
      setUsers([]);
      setError(requestError.response?.data?.message || "User accounts could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [activeFilter, roleFilter, search]);

  useEffect(() => {
    const controller = new AbortController();
    loadUsers(controller.signal);
    return () => controller.abort();
  }, [loadUsers, retry]);

  const visibleUsers = useMemo(() => users, [users]);

  const startCreate = () => {
    setEditing(null);
    setForm(emptyUser);
    setFormOpen(true);
    setError("");
  };

  const startEdit = user => {
    setEditing(user);
    setForm({ name: user.name, email: user.email, role: user.role, password: "" });
    setFormOpen(true);
    setError("");
  };

  const saveUser = async event => {
    event.preventDefault();
    setError("");
    setNotice("");
    const isPrimaryRole = primaryRoleValues.has(form.role);
    const keepsCurrentSuperAdminRole = editing?.role === "super_admin" &&
      form.role === editing.role;
    const canUseSelectedPrimaryRole = isPrimaryRole &&
      (form.role !== "super_admin" || canAssignSuperAdmin || keepsCurrentSuperAdminRole);
    const keepsExistingLegacyRole = editing &&
      form.role === editing.role &&
      legacyRoleValues.has(form.role);
    if (!canUseSelectedPrimaryRole && !keepsExistingLegacyRole) {
      setError("Choose one of the four primary roles.");
      return;
    }
    if (!form.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError("Enter a name and valid email address.");
      return;
    }
    if (!editing && form.password.length < 12) {
      setError("Use an initial password with at least 12 characters.");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const response = await api.patch(`/users/${editing.id}`, {
          name: form.name.trim(),
          email: form.email.trim(),
          role: form.role,
          isActive: editing.isActive
        });
        if (selected?.id === editing.id) setSelected(response.data?.data ?? response.data);
        setNotice("User account updated.");
      } else {
        await api.post("/users", {
          name: form.name.trim(),
          email: form.email.trim(),
          role: form.role,
          password: form.password
        });
        setNotice("User account created.");
      }
      setFormOpen(false);
      await loadUsers();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "User account could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const changeActiveState = async user => {
    const nextState = !user.isActive;
    if (!nextState && !window.confirm(`Deactivate ${user.email}? They will lose access immediately.`)) return;
    setError("");
    setNotice("");
    try {
      const response = await api.patch(`/users/${user.id}`, {
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: nextState
      });
      if (selected?.id === user.id) setSelected(response.data?.data ?? response.data);
      setNotice(nextState ? "User activated." : "User deactivated.");
      await loadUsers();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "User status could not be updated.");
    }
  };

  const resetPassword = async event => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 12) {
      setError("Use a password with at least 12 characters.");
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/users/${passwordTarget.id}/password`, { password: newPassword });
      setPasswordTarget(null);
      setNewPassword("");
      setNotice("User password updated; their existing sessions are now invalid.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "User password could not be updated.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <div className="page-heading">
        <div><div className="eyebrow">Access administration</div><h1>User management</h1><p>Create accounts, set roles, and manage active access.</p></div>
        <button type="button" className="primary-btn" onClick={startCreate}><Plus size={16} /> Add user</button>
      </div>

      <div className="incident-toolbar">
        <label className="sr-only" htmlFor="user-search">Search users</label>
        <input id="user-search" type="search" placeholder="Search name or email" value={search} onChange={event => setSearch(event.target.value)} />
        <label className="sr-only" htmlFor="user-role-filter">Filter by role</label>
        <select id="user-role-filter" value={roleFilter} onChange={event => setRoleFilter(event.target.value)}>
          <option value="all">All roles</option>{roleFilterOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
        <label className="sr-only" htmlFor="user-active-filter">Filter by status</label>
        <select id="user-active-filter" value={activeFilter} onChange={event => setActiveFilter(event.target.value)}>
          <option value="all">All account states</option><option value="true">Active</option><option value="false">Inactive</option>
        </select>
        <button type="button" className="secondary-btn" onClick={() => setRetry(value => value + 1)} disabled={loading}>Refresh users</button>
      </div>

      {error && <div className="connection-warning" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      {formOpen && (
        <form className="content-card record-form" onSubmit={saveUser}>
          <div className="card-heading"><div><h2>{editing ? "Edit user" : "Create user"}</h2><p>Passwords are hashed by the backend and never returned to the browser.</p></div><button type="button" className="icon-button" aria-label="Close user form" onClick={() => setFormOpen(false)}><X size={17} /></button></div>
          <div className="form-grid">
            <label>Name<input required maxLength={120} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
            <label>Email<input required type="email" maxLength={254} value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} /></label>
            <label>Role<select required value={form.role} onChange={event => setForm({ ...form, role: event.target.value })}>
              {!editing && <option value="">Select a role</option>}
              {getEditableRoleOptions(editing, canAssignSuperAdmin).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select></label>
            {!editing && <label>Initial password<input required type="password" minLength={12} autoComplete="new-password" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} /></label>}
          </div>
          {error && <p className="error-text" role="alert">{error}</p>}
          <div className="form-actions"><button type="submit" className="primary-btn" disabled={saving}>{saving ? "Saving…" : editing ? "Save user" : "Create user"}</button><button type="button" className="secondary-btn" disabled={saving} onClick={() => setFormOpen(false)}>Cancel</button></div>
        </form>
      )}

      {passwordTarget && (
        <form className="content-card record-form" onSubmit={resetPassword}>
          <div className="card-heading"><div><h2>Reset password</h2><p>For {passwordTarget.email}; all previous sessions will be revoked.</p></div><button type="button" className="icon-button" aria-label="Close password form" onClick={() => setPasswordTarget(null)}><X size={17} /></button></div>
          <label>New password<input required type="password" minLength={12} autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} /></label>
          {error && <p className="error-text" role="alert">{error}</p>}
          <div className="form-actions"><button type="submit" className="primary-btn" disabled={saving}>{saving ? "Updating…" : "Set password"}</button><button type="button" className="secondary-btn" disabled={saving} onClick={() => setPasswordTarget(null)}>Cancel</button></div>
        </form>
      )}

      {selected && (
        <div className="content-card detail-card">
          <div className="card-heading"><div><h2>{selected.name}</h2><p>{selected.email}</p></div><button type="button" className="icon-button" aria-label="Close user details" onClick={() => setSelected(null)}><X size={17} /></button></div>
          <dl className="detail-grid"><div><dt>Role</dt><dd>{selected.role}</dd></div><div><dt>Status</dt><dd>{selected.isActive ? "Active" : "Inactive"}</dd></div><div><dt>Created</dt><dd>{selected.createdAt ? new Date(selected.createdAt).toLocaleString() : "Not reported"}</dd></div><div><dt>User ID</dt><dd>{selected.id}</dd></div></dl>
        </div>
      )}

      {loading ? <div className="loading-state" role="status">Loading users…</div> : error && users.length === 0 ? null : (
        <div className="content-card table-scroll">
          <table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead>
            <tbody>{visibleUsers.map(user => (
              <tr key={user.id}>
                <td><button type="button" className="text-button" onClick={() => setSelected(user)}>{user.name}</button></td>
                <td>{user.email}</td>
                <td><span className="status-pill">{user.role}</span></td>
                <td>{user.isActive ? "Active" : "Inactive"}</td>
                <td>{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—"}</td>
                <td className="row-actions">
                  <button type="button" className="icon-button" aria-label={`Edit ${user.name}`} onClick={() => startEdit(user)}><Pencil size={15} /></button>
                  <button type="button" className="icon-button" aria-label={`Reset password for ${user.name}`} onClick={() => { setPasswordTarget(user); setNewPassword(""); }}><KeyRound size={15} /></button>
                  <button type="button" className="icon-button" aria-label={`${user.isActive ? "Deactivate" : "Activate"} ${user.name}`} onClick={() => changeActiveState(user)}><UserRoundCheck size={15} /></button>
                </td>
              </tr>
            ))}{!visibleUsers.length && <tr><td colSpan="6">No user accounts match these filters.</td></tr>}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default UsersPage;
