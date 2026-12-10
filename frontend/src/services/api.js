const API_URL = (process.env.REACT_APP_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

async function request(path, options = {}, responseType = 'json') {
  let response;
  try {
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(`Could not reach ${API_URL}. Check that the backend is running and that FRONTEND_URL allows this frontend origin.`);
    }
    throw error;
  }

  if (response.status === 204) return null;
  if (responseType === 'blob') {
    if (!response.ok) {
      let data = {};
      try {
        data = await response.json();
      } catch {
        throw new Error(`Request failed with status ${response.status}`);
      }
      throw new Error(data?.message || `Request failed with status ${response.status}`);
    }
    return response.blob();
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    if (response.ok) throw new Error('The API returned an invalid response.');
  }
  if (!response.ok) throw new Error(data?.message || `Request failed with status ${response.status}`);
  return data;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: (path) => request(path, { method: 'DELETE' }),
  upload: (path, body) => request(path, { method: 'POST', body }),
  getBlob: (path) => request(path, {}, 'blob'),
};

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
