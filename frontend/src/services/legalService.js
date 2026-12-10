
import api from "./api";

const legalService = {
  // Get legal acts with optional filters
  getActs: async (filters = {}) => {
    const response = await api.get("/legal/acts", {
      params: filters
    });

    return response.data;
  },

  // Get a single legal act by ID
  getActById: async (id) => {
    const response = await api.get(`/legal/acts/${id}`);

    return response.data;
  },

  // Get sections of a legal act
  getActSections: async (id) => {
    const response = await api.get(`/legal/acts/${id}/sections`);

    return response.data;
  },

  // Search legal references
  searchReferences: async (query) => {
    const response = await api.get("/legal/references/search", {
      params: { q: query }
    });

    return response.data;
  },

  // Create a new legal act
  createAct: async (data) => {
    const response = await api.post("/legal/acts", data);

    return response.data;
  },

  // Update an existing legal act
  updateAct: async (id, data) => {
    const response = await api.put(`/legal/acts/${id}`, data);

    return response.data;
  },

  // Verify official legal source (Admin only)
  verifyAct: async (id) => {
    const response = await api.patch(`/legal/acts/${id}/verify`);

    return response.data;
  },

  // Delete legal act (Admin only)
  deleteAct: async (id) => {
    const response = await api.delete(`/legal/acts/${id}`);

    return response.data;
  }
};

export default legalService;
