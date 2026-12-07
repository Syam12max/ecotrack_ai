
import React, { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Trees } from "lucide-react";

import api from "../../services/api";
import {
  hasAuthSession,
  storeAuthSession
} from "../../services/authService";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(() => {
    const stored = sessionStorage.getItem("ecotrackAuthNotice") || "";
    sessionStorage.removeItem("ecotrackAuthNotice");
    return stored;
  });

  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  if (hasAuthSession()) {
    return <Navigate to="/dashboard" replace />;
  }

  const submit = async (event) => {
    event.preventDefault();

    setError("");
    setNotice("");

    const normalizedEmail = email.trim().toLowerCase();

    if (!password) {
      setError("Enter your password.");
      return;
    }

    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    setLoading(true);

    try {
      const response = await api.post("/auth/login", {
        email: normalizedEmail,
        password
      });

      const session = response.data?.data;

      if (!session?.token || !session?.user) {
        throw new Error("Invalid authentication response from server.");
      }

      storeAuthSession(session);

      const destination =
        location.state?.from?.pathname ||
        sessionStorage.getItem("ecotrackRedirect") ||
        "/dashboard";

      sessionStorage.removeItem("ecotrackRedirect");

      navigate(destination, { replace: true });

    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        requestError.message ||
        "Authentication failed. Check the backend connection."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <form
        className="login-card"
        onSubmit={submit}
        noValidate
      >
        <div className="brand-mark">
          <Trees size={22} />
        </div>

        <h1>EcoTrack AI</h1>

        <p>Forest Intelligence Management System</p>

        <label htmlFor="login-email">
          Email Address
        </label>

        <input
          id="login-email"
          type="email"
          placeholder="name@organization.org"
          autoComplete="username"
          value={email}
          onChange={event => setEmail(event.target.value)}
          maxLength={254}
          required
        />

        <label htmlFor="login-password">
          Password
        </label>

        <div className="password-field">
          <input
            id="login-password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter password"
            autoComplete="current-password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            maxLength={1024}
            required
          />

          <button
            type="button"
            className="password-toggle"
            aria-label={
              showPassword ? "Hide password" : "Show password"
            }
            onClick={() =>
              setShowPassword(value => !value)
            }
          >
            {showPassword
              ? <EyeOff size={17} />
              : <Eye size={17} />}
          </button>
        </div>

        {notice && (
          <p className="connection-warning" role="status">
            {notice}
          </p>
        )}

        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="primary-btn"
          disabled={loading}
        >
          {loading ? "Signing In..." : "Sign In"}
        </button>

        <small>
          Authorized forest monitoring personnel only
        </small>
        <Link className="text-button" to="/register">Register as a Forest Officer</Link>
      </form>
    </div>
  );
}

export default Login;
