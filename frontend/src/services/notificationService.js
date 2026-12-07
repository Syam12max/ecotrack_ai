import api from "./api";

export async function getNotifications(params = {}, signal) {
  const response = await api.get("/notifications", { params, signal });
  return response.data;
}

export async function getNotificationHistory(params = {}, signal) {
  const response = await api.get("/notifications/history", { params, signal });
  return response.data;
}

export async function getNotification(id, signal) {
  const response = await api.get(`/notifications/${id}`, { signal });
  return response.data;
}

export async function createNotification(data) {
  const response = await api.post("/notifications", data);
  return response.data;
}

export async function markNotificationRead(id) {
  const response = await api.put(`/notifications/${id}/read`);
  return response.data;
}

export async function sendIncidentAlert(incidentId) {
  const response = await api.post(`/notifications/incidents/${incidentId}/alert`);
  return response.data;
}
