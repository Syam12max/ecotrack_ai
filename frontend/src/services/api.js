
import axios from "axios";
import { clearAuthSession } from "./authService";

// Backend API URL
const API_URL =
  process.env.REACT_APP_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: API_URL.replace(/\/+$/, ""),
  timeout: 30000,
  headers: {
    "Content-Type": "application/json"
  }
});

// Attach JWT token to every API request
api.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem("ecotrackToken");

    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Handle expired authentication sessions
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const token = sessionStorage.getItem("ecotrackToken");
    const requestUrl = error.config?.url || "";

    const authEntry =
      requestUrl.endsWith("/auth/login") ||
      requestUrl.endsWith("/auth/bootstrap");

    if (
      error.response?.status === 401 &&
      token &&
      !authEntry
    ) {
      clearAuthSession();

      if (window.location.pathname !== "/login") {
        window.location.replace("/login");
      }
    }

    return Promise.reject(error);
  }
);

export default api;
