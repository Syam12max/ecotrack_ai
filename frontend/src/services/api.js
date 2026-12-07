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
