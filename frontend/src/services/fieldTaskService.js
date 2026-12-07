import api from "./api";

export async function getFieldTasks(params = {}, signal) {
  const response = await api.get("/field-tasks", { params, signal });
  return response.data;
}

export async function getFieldTaskAssignees(signal) {
  const response = await api.get("/field-tasks/assignees", { signal });
  return response.data;
}

export async function getFieldTaskHistory(id, signal) {
  const response = await api.get(`/field-tasks/${id}/history`, { signal });
  return response.data;
}

export async function createFieldTask(data) {
  const response = await api.post("/field-tasks", data);
  return response.data;
}

export async function updateFieldTask(id, data) {
  const response = await api.patch(`/field-tasks/${id}`, data);
  return response.data;
}

export async function assignFieldTask(id, assignedTo) {
  const response = await api.patch(`/field-tasks/${id}/assign`, { assignedTo });
  return response.data;
}

export async function updateFieldTaskStatus(id, status) {
  const response = await api.patch(`/field-tasks/${id}/status`, { status });
  return response.data;
}

export async function completeFieldTask(id) {
  const response = await api.post(`/field-tasks/${id}/complete`);
  return response.data;
}

export async function uploadFieldTaskEvidence(id, formData, onUploadProgress) {
  const response = await api.post(`/field-tasks/${id}/evidence`, formData, {
    headers: {
      "Content-Type": null
    },
    onUploadProgress: progressEvent => {
      if (onUploadProgress && progressEvent.total) {
        onUploadProgress(Math.round((progressEvent.loaded * 100) / progressEvent.total));
      }
    }
  });
  return response.data;
}
