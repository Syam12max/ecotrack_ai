import React, { useState } from "react";
import { Download } from "lucide-react";

function DetectionResult({ result, imagePreview }) {
  const [imageSize, setImageSize] = useState(null);
  if (!result) {
    return (
      <section className="content-card detection-placeholder">
        <h2>Detection results</h2>
        <p>Verified output from the YOLO service will appear here after analysis.</p>
      </section>
    );
  }

  const detectedObjects = Array.isArray(result.detectedObjects) ? result.detectedObjects : [];
  const boxes = detectedObjects.filter(item =>
    Array.isArray(item.coordinates) &&
    item.coordinates.length === 4 &&
    item.coordinates.every(value => Number.isFinite(Number(value)))
  );
  const downloadResult = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ecotrack-analysis-${result._id || "result"}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <section className="content-card">
      <div className="card-heading">
        <div><h2>AI detection results</h2><p>Output returned by the configured model service</p></div>
        <button type="button" className="secondary-btn" onClick={downloadResult}><Download size={15} /> Download JSON</button>
      </div>
      {imagePreview && (
        <div className="analysis-image-frame">
          <img src={imagePreview} alt="Analyzed forest scene with model detections" onLoad={event => setImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
          {imageSize && boxes.length > 0 && (
            <svg className="detection-overlay" viewBox={`0 0 ${imageSize.width} ${imageSize.height}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="AI object bounding boxes">
              {boxes.map((item, index) => {
                const [x1, y1, x2, y2] = item.coordinates.map(Number);
                return (
                  <g key={`${item.label}-${index}`}>
                    <rect x={x1} y={y1} width={Math.max(0, x2 - x1)} height={Math.max(0, y2 - y1)} />
                    <text x={x1 + 4} y={Math.max(14, y1 - 4)}>{item.label} {item.confidence == null ? "" : `${(Number(item.confidence) * 100).toFixed(0)}%`}</text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      )}
      <dl className="detail-grid">
        <div><dt>Detection</dt><dd>{result.detectionType || "Not reported"}</dd></div>
        <div><dt>Model</dt><dd>{result.modelName || "Not reported"}</dd></div>
        <div><dt>Model profile</dt><dd>{result.modelProfile || "Not reported"}</dd></div>
        <div><dt>Status</dt><dd>{result.analysisStatus || "Not reported"}</dd></div>
        <div><dt>Confidence</dt><dd>{result.confidence == null ? "Not reported" : `${(Number(result.confidence) * 100).toFixed(2)}%`}</dd></div>
        <div><dt>Image</dt><dd>{result.imageName || "Not saved"}</dd></div>
        <div><dt>Image type</dt><dd>{result.imageType || "Not reported"}</dd></div>
        <div><dt>Image size</dt><dd>{Number.isFinite(result.imageSize) ? `${(result.imageSize / 1024).toFixed(1)} KB` : "Not reported"}</dd></div>
      </dl>
      <h3>Detected objects</h3>
      {detectedObjects.length ? detectedObjects.map((item, index) => (
        <div className="result-row" key={`${item.label}-${index}`}>
          <span>{item.label || "Unlabeled object"} {Array.isArray(item.coordinates) ? `· box ${item.coordinates.join(", ")}` : ""}</span>
          <strong>{item.confidence == null ? "Not reported" : `${(Number(item.confidence) * 100).toFixed(2)}%`}</strong>
        </div>
      )) : <div className="empty-state">The model returned no detected objects for this image.</div>}
    </section>
  );
}

export default DetectionResult;
