
import api from "./api";

// Analyze uploaded forest image
export const analyzeImage = async (
  image,
  incidentId,
  latitude,
  longitude,
  onUploadProgress,
  forestId
) => {
  try {
    if (!image) {
      throw new Error("Please select an image first.");
    }

    const formData = new FormData();

    // Attach image
    formData.append("image", image);

    // Optional fields
    if (incidentId) {
      formData.append("incident_id", incidentId);
    }

    if (forestId) {
      formData.append("forest_id", forestId);
    }

    if (latitude !== undefined && latitude !== "") {
      formData.append("latitude", String(latitude));
    }

    if (longitude !== undefined && longitude !== "") {
      formData.append("longitude", String(longitude));
    }

    console.log("Uploading image:", image.name);
    console.log("Image type:", image.type);
    console.log("Image size:", image.size);

    const response = await api.post(
      "/ai/analyze",
      formData,
      {
        timeout: 120000,
        headers: {
          "Content-Type": null
        },

        onUploadProgress: (progressEvent) => {
          if (onUploadProgress && progressEvent.total) {
            const percent = Math.round(
              (progressEvent.loaded * 100) /
              progressEvent.total
            );

            onUploadProgress(percent);
          }
        }
      }
    );

    console.log("AI Analysis Response:", response.data);

    return response.data?.data ?? response.data;

  } catch (error) {
    console.error(
      "AI Image Analysis Failed:",
      error.response?.data || error.message
    );

    throw error;
  }
};


// Get all AI predictions
export const getPredictions = async (params = {}, signal) => {
  try {
    const response = await api.get(
      "/ai/predictions",
      { params, signal }
    );

    return response.data?.data ?? response.data;

  } catch (error) {
    console.error("Get Predictions Error:", error);
    throw error;
  }
};


// Get prediction by ID
export const getPredictionById = async (id) => {
  try {
    const response = await api.get(
      `/ai/predictions/${id}`
    );

    return response.data?.data ?? response.data;

  } catch (error) {
    console.error("Get Prediction Error:", error);
    throw error;
  }
};


// Delete prediction
export const deletePrediction = async (id) => {
  try {
    const response = await api.delete(
      `/ai/predictions/${id}`
    );

    return response.data;

  } catch (error) {
    console.error("Delete Prediction Error:", error);
    throw error;
  }
};
