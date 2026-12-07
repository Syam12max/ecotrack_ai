
import React, { useEffect, useState } from "react";
import ImageUpload from "../../components/ai/ImageUpload";
import DetectionResult from "../../components/ai/DetectionResult";
import api from "../../services/api";

function AIAnalysis() {
  const [analysis, setAnalysis] = useState(null);
  const [serviceStatus, setServiceStatus] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/health/ai", { signal: controller.signal })
      .then(response => setServiceStatus(response.data))
      .catch(error => {
        if (!controller.signal.aborted) {
          setServiceStatus({
            mode: "unavailable",
            message: error.response?.data?.message || "Cannot connect to the Python AI service."
          });
        }
      });
    return () => controller.abort();
  }, []);

  return (
    <div>
      <div className="page-heading">
        <div>
          <h1>AI Intelligence</h1>
          <p>Object detections are reported using the classes supported by the loaded model.</p>
        </div>
      </div>

      {serviceStatus && (
        <div className={`service-status${serviceStatus.modelAvailable ? " is-available" : " is-unavailable"}`} role="status">
          {serviceStatus.modelAvailable
            ? `${serviceStatus.modelName || "AI model"} (${serviceStatus.modelProfile || "unknown"} profile) — ${serviceStatus.message}`
            : serviceStatus.mode === "development"
              ? `Development mode — ${serviceStatus.message}`
              : `AI service unavailable — ${serviceStatus.message}`}
        </div>
      )}

      <div className="dashboard-grid">
        <ImageUpload onResult={(result, imagePreview) => {
          setAnalysis(result ? { result, imagePreview } : null);
        }} />
        <DetectionResult result={analysis?.result} imagePreview={analysis?.imagePreview} />
      </div>
    </div>
  );
}

export default AIAnalysis;
