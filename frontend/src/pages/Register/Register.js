import React, { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Trees } from "lucide-react";
import api from "../../services/api";
import { hasAuthSession } from "../../services/authService";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  if (hasAuthSession()) return <Navigate to="/dashboard" replace />;

  const submit = async event => {
    event.preventDefault();
    setError("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!name.trim() || name.trim().length > 120 || !EMAIL_PATTERN.test(normalizedEmail)) {
      setError("Enter your name and a valid email address.");
      return;
    }
    if (password.length < 12 || password.length > 1024) {
      setError("Use a password between 12 and 1024 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The password confirmation does not match.");
      return;
    }

    setLoading(true);
    try {
      await api.post("/auth/register", {
        name: name.trim(),
        email: normalizedEmail,
        password
      });
      sessionStorage.setItem(
        "ecotrackAuthNotice",
        "Registration successful. Sign in with your new account."
      );
      navigate("/login", { replace: true });
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        "Registration failed. Check the backend connection and try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit} noValidate>
        <div className="brand-mark"><Trees size={22} /></div>
        <h1>Join EcoTrack AI</h1>
        <p>Register a Forest Officer account</p>

        <label htmlFor="register-name">Full name</label>
        <input
          id="register-name"
          value={name}
          onChange={event => setName(event.target.value)}
          autoComplete="name"
          maxLength={120}
          required
        />

        <label htmlFor="register-email">Email address</label>
        <input
          id="register-email"
          type="email"
          value={email}
          onChange={event => setEmail(event.target.value)}
          autoComplete="email"
          maxLength={254}
          required
        />

        <label htmlFor="register-password">Password</label>
        <input
          id="register-password"
          type="password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          autoComplete="new-password"
          minLength={12}
          maxLength={1024}
          required
        />

        <label htmlFor="register-confirm-password">Confirm password</label>
        <input
          id="register-confirm-password"
          type="password"
          value={confirmPassword}
          onChange={event => setConfirmPassword(event.target.value)}
          autoComplete="new-password"
          minLength={12}
          maxLength={1024}
          required
        />

        {error && <p className="error-text" role="alert">{error}</p>}
        <button type="submit" className="primary-btn" disabled={loading}>
          {loading ? "Creating account…" : "Create account"}
        </button>
        <small>New accounts receive the least-privileged Forest Officer role.</small>
        <Link className="text-button" to="/login">Return to sign in</Link>
      </form>
    </div>
  );
}

export default Register;
