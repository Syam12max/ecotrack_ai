import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LockKeyhole, SlidersHorizontal, UserRound } from "lucide-react";
import api from "../../services/api";
import {
  clearAuthSession,
  getStoredUser,
  storeAuthSession
} from "../../services/authService";

function Settings() {
  const [user, setUser] = useState(getStoredUser() || {});
  const [profile, setProfile] = useState({ name: user.name || "", email: user.email || "" });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [compact, setCompact] = useState(
    () => localStorage.getItem("ecotrackCompactUi") === "true"
  );
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const controller = new AbortController();
    api.get("/auth/me", { signal: controller.signal })
      .then(response => {
        const account = response.data?.data ?? response.data;
        setUser(account);
        setProfile({ name: account.name || "", email: account.email || "" });
        storeAuthSession({
          token: sessionStorage.getItem("ecotrackToken"),
          user: account
        });
      })
      .catch(requestError => {
        if (!controller.signal.aborted) {
          setError(requestError.response?.data?.message || "Account information could not be loaded.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    localStorage.setItem("ecotrackCompactUi", String(compact));
    window.dispatchEvent(new Event("ecotrack-preferences"));
  }, [compact]);

  const saveProfile = async event => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!profile.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim())) {
      setError("Enter a name and a valid email address.");
      return;
    }
    setSavingProfile(true);
    try {
      const response = await api.patch("/auth/me", {
        name: profile.name.trim(),
        email: profile.email.trim()
      });
      const updatedUser = response.data?.data ?? response.data;
      setUser(updatedUser);
      setProfile({ name: updatedUser.name, email: updatedUser.email });
      storeAuthSession({
        token: sessionStorage.getItem("ecotrackToken"),
        user: updatedUser
      });
      setNotice("Profile updated.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Profile could not be updated.");
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async event => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 12) {
      setError("Use a new password with at least 12 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The new password confirmation does not match.");
      return;
    }
    setSavingPassword(true);
    try {
      await api.post("/auth/change-password", { currentPassword, newPassword });
      clearAuthSession();
      sessionStorage.setItem("ecotrackAuthNotice", "Password updated. Sign in again with your new password.");
      navigate("/login", { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Password could not be changed.");
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <section>
      <div className="page-heading">
        <div><div className="eyebrow">Account and workspace</div><h1>Settings</h1><p>Manage your account using the authenticated backend APIs.</p></div>
      </div>
      {error && <div className="connection-warning" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      {loading ? <div className="loading-state" role="status">Loading account settings…</div> : (
        <div className="settings-grid">
          <form className="content-card settings-card" onSubmit={saveProfile}>
            <div className="settings-title"><UserRound size={19} /><div><h2>Profile</h2><p>Account details stored by the backend.</p></div></div>
            <label>Name<input required maxLength={120} value={profile.name} onChange={event => setProfile({ ...profile, name: event.target.value })} /></label>
            <label>Email<input required type="email" maxLength={254} value={profile.email} onChange={event => setProfile({ ...profile, email: event.target.value })} /></label>
            <div className="detail-grid account-details">
              <div><dt>Role</dt><dd>{user.role || "Not reported"}</dd></div>
              <div><dt>Account status</dt><dd>{user.isActive ? "Active" : "Inactive"}</dd></div>
            </div>
            <button type="submit" className="primary-btn" disabled={savingProfile}>{savingProfile ? "Saving…" : "Save profile"}</button>
          </form>

          <form className="content-card settings-card" onSubmit={changePassword}>
            <div className="settings-title"><LockKeyhole size={19} /><div><h2>Change password</h2><p>Changing your password signs out all active sessions.</p></div></div>
            <label>Current password<input required type="password" autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label>
            <label>New password<input required type="password" minLength={12} autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} /></label>
            <label>Confirm new password<input required type="password" minLength={12} autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} /></label>
            <button type="submit" className="secondary-btn" disabled={savingPassword}>{savingPassword ? "Updating…" : "Update password"}</button>
          </form>

          <div className="content-card settings-card">
            <div className="settings-title"><SlidersHorizontal size={19} /><div><h2>Display preferences</h2><p>Local workspace appearance settings.</p></div></div>
            <label className="preference-row">
              <span><strong>Compact data tables</strong><small>Reduce spacing in dashboard panels and tables.</small></span>
              <input type="checkbox" checked={compact} onChange={event => setCompact(event.target.checked)} />
            </label>
            <p className="settings-note">Notification preferences are unavailable because no notification delivery service is configured.</p>
          </div>
        </div>
      )}
    </section>
  );
}

export default Settings;
