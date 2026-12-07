
import React, { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, UploadCloud } from "lucide-react";
import { analyzeImage } from "../../services/aiService";
import { getForests, getIncidents } from "../../services/gisService";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png"];

function getRecords(response) {
  const records = response?.data ?? response;
  return Array.isArray(records) ? records : [];
}

function ImageUpload({ onResult }) {
  const fileInput = useRef(null);

  const [image, setImage] = useState(null);
  const [forests, setForests] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [recordsError, setRecordsError] = useState("");

  const [incidentId, setIncidentId] = useState("");
  const [forestId, setForestId] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");

  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");

  // Load forest and incident records.
  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      getForests(controller.signal),
      getIncidents("all", controller.signal)
    ])
      .then(([forestResponse, incidentResponse]) => {
        setForests(getRecords(forestResponse));
        setIncidents(getRecords(incidentResponse));
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setRecordsError(
            error.response?.data?.message ||
            "Related forest and incident records could not be loaded."
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setRecordsLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  // Release preview URL when it changes or component unmounts.
  useEffect(() => {
    if (!preview) return undefined;

    return () => {
      URL.revokeObjectURL(preview);
    };
  }, [preview]);

  // Validate and select image.
  const selectImage = file => {
    if (!file) return;

    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setMessage("Choose a JPG, JPEG, or PNG image.");
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setMessage("Image size must be 10 MB or less.");
      return;
    }

    setImage(file);
    setPreview(URL.createObjectURL(file));
    setMessage("");
    setProgress(0);

    if (onResult) {
      onResult(null, null);
    }
  };

  // Remove selected image.
  const removeImage = () => {
    if (loading) return;

    setImage(null);
    setPreview("");
    setProgress(0);
    setMessage("");

    if (fileInput.current) {
      fileInput.current.value = "";
    }

    if (onResult) {
      onResult(null, null);
    }
  };

  // Validate coordinates.
  const validateCoordinates = () => {
    const lat = latitude === "" ? null : Number(latitude);
    const lng = longitude === "" ? null : Number(longitude);

    if (
      (lat === null) !== (lng === null) ||
      (lat !== null &&
        (!Number.isFinite(lat) || Math.abs(lat) > 90)) ||
      (lng !== null &&
        (!Number.isFinite(lng) || Math.abs(lng) > 180))
    ) {
      return false;
    }

    return true;
  };

  // Upload image and run AI analysis.
  const handleSubmit = async event => {
    event.preventDefault();

    if (loading) return;

    if (!image) {
      setMessage("Select an image before starting the analysis.");
      return;
    }

    if (!validateCoordinates()) {
      setMessage("Enter both valid coordinates, or leave both empty.");
      return;
    }

    setLoading(true);
    setProgress(0);
    setMessage("");

    try {
      const result = await analyzeImage(
        image,
        incidentId,
        latitude,
        longitude,
        percent => {
          // aiService sends a percentage number, not an event object.
          const safePercent = Number(percent) || 0;

          setProgress(
            Math.max(0, Math.min(100, Math.round(safePercent)))
          );
        },
        forestId
      );

      if (onResult) {
        onResult(result, preview);
      }

      setProgress(100);
      setMessage("Analysis completed and saved to AI history.");
    } catch (error) {
      setMessage(
        error.response?.data?.detail ||
        error.response?.data?.message ||
        error.message ||
        "AI service unavailable. Confirm the FastAPI service and model weights are configured."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      className="content-card upload-card"
      onSubmit={handleSubmit}
    >
      <div className="card-heading">
        <div>
          <h2>Upload forest imagery</h2>
          <p>
            Run a real model analysis using the connected AI service.
          </p>
        </div>
      </div>

      <div
        className={`upload-area${dragging ? " is-dragging" : ""}`}
        onDragOver={event => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={event => {
          if (
            !event.currentTarget.contains(event.relatedTarget)
          ) {
            setDragging(false);
          }
        }}
        onDrop={event => {
          event.preventDefault();
          setDragging(false);

          if (!loading) {
            selectImage(event.dataTransfer.files[0]);
          }
        }}
      >
        <UploadCloud size={35} />

        <h3>
          {image ? image.name : "Drop an image here"}
        </h3>

        <p>JPG, JPEG, or PNG · maximum 10 MB</p>

        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,.jpg,.jpeg,.png"
          onChange={event => {
            selectImage(event.target.files[0]);
            event.target.value = "";
          }}
          disabled={loading}
          hidden
        />

        <button
          type="button"
          className="secondary-btn"
          onClick={() => fileInput.current?.click()}
          disabled={loading}
        >
          <ImagePlus size={15} />
          Browse images
        </button>
      </div>

      {preview && (
        <div className="preview-controls">
          <img
            className="image-preview"
            src={preview}
            alt="Selected forest scene preview"
          />

          <button
            type="button"
            className="secondary-btn"
            onClick={removeImage}
            disabled={loading}
          >
            <Trash2 size={15} />
            Remove image
          </button>

          <small>
            {(image.size / (1024 * 1024)).toFixed(2)} MB
          </small>
        </div>
      )}

      {recordsError && (
        <p className="connection-warning" role="alert">
          {recordsError}
        </p>
      )}

      <label htmlFor="analysis-forest-id">
        Related forest (optional)
      </label>

      <select
        id="analysis-forest-id"
        value={forestId}
        onChange={event => setForestId(event.target.value)}
        disabled={recordsLoading || loading}
      >
        <option value="">
          {recordsLoading
            ? "Loading forests…"
            : "No related forest"}
        </option>

        {forests.map(forest => (
          <option key={forest._id} value={forest._id}>
            {[
              forest.name || forest.forestName || "Unnamed forest",
              forest.district
            ]
              .filter(Boolean)
              .join(" · ")}
          </option>
        ))}
      </select>

      <label htmlFor="analysis-incident-id">
        Related incident (optional)
      </label>

      <select
        id="analysis-incident-id"
        value={incidentId}
        onChange={event => setIncidentId(event.target.value)}
        disabled={recordsLoading || loading}
      >
        <option value="">
          {recordsLoading
            ? "Loading incidents…"
            : "No related incident"}
        </option>

        {incidents.map(incident => (
          <option key={incident._id} value={incident._id}>
            {[
              incident.category || incident.type || "Incident",
              incident.locationName
            ]
              .filter(Boolean)
              .join(" · ")}
          </option>
        ))}
      </select>

      <div className="coordinate-fields">
        <div>
          <label htmlFor="analysis-latitude">
            Latitude (optional)
          </label>

          <input
            id="analysis-latitude"
            type="number"
            min="-90"
            max="90"
            step="any"
            value={latitude}
            onChange={event => setLatitude(event.target.value)}
            placeholder="-90 to 90"
            disabled={loading}
          />
        </div>

        <div>
          <label htmlFor="analysis-longitude">
            Longitude (optional)
          </label>

          <input
            id="analysis-longitude"
            type="number"
            min="-180"
            max="180"
            step="any"
            value={longitude}
            onChange={event => setLongitude(event.target.value)}
            placeholder="-180 to 180"
            disabled={loading}
          />
        </div>
      </div>

      {loading && (
        <div className="upload-progress" aria-live="polite">
          <div className="progress-caption">
            <span>
              {progress >= 100
                ? "AI model processing…"
                : "Uploading image…"}
            </span>

            <span>{progress}%</span>
          </div>

          <progress
            aria-label="Image upload progress"
            max="100"
            value={progress}
          />
        </div>
      )}

      <button
        disabled={loading || !image}
        className="primary-btn"
        type="submit"
      >
        {loading ? "Processing image…" : "Analyze image"}
      </button>

      {message && (
        <p
          className={
            message.startsWith("Analysis completed")
              ? "success-text"
              : "error-text"
          }
          role="status"
        >
          {message}
        </p>
      )}
    </form>
  );
}

export default ImageUpload;
