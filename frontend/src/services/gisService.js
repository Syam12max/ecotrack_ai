
import api from "./api";

export const getForests = async signal => {
  const response = await api.get("/gis/forests", { signal });
  return response.data;
};

export const getIncidents = async (category = "all", signal) => {
  const response = await api.get("/gis/incidents", {
    params: { category },
    signal
  });

  return response.data;
};

export const getIncidentRecords = async (params = {}, signal) => {
  const response = await api.get("/gis/incidents", { params, signal });
  return response.data;
};

export const getIncidentAssignees = async signal => {
  const response = await api.get("/gis/incidents/assignees", { signal });
  return response.data;
};

export const createForest = async data => {
  const response = await api.post("/gis/forests", data);
  return response.data;
};

export const updateForest = async (id, data) => {
  const response = await api.put(`/gis/forests/${id}`, data);
  return response.data;
};

export const deleteForest = async id => {
  const response = await api.delete(`/gis/forests/${id}`);
  return response.data;
};

export const createIncident = async data => {
  const response = await api.post("/gis/incidents", data);
  return response.data;
};

export const updateIncident = async (id, data) => {
  const response = await api.put(`/gis/incidents/${id}`, data);
  return response.data;
};

export const updateIncidentStatus = async (id, status) => {
  const response = await api.patch(`/gis/incidents/${id}/status`, { status });
  return response.data;
};

export const assignIncident = async (id, assignedTo) => {
  const response = await api.patch(`/gis/incidents/${id}/assign`, { assignedTo });
  return response.data;
};

export const verifyIncident = async (id, note = "") => {
  const response = await api.post(`/gis/incidents/${id}/verify`, { note });
  return response.data;
};

export const rejectIncident = async (id, reason) => {
  const response = await api.post(`/gis/incidents/${id}/reject`, { reason });
  return response.data;
};

export const deleteIncident = async id => {
  const response = await api.delete(`/gis/incidents/${id}`);
  return response.data;
};
