import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { createIncident } from "../../services/gisService";

const complaintCategories = [
  ["fire", "Forest fire"],
  ["illegal_logging", "Illegal logging"],
  ["deforestation", "Deforestation"],
  ["forest_damage", "Forest damage"],
  ["wildlife", "Wildlife"]
];

const initialForm = {
  category: "",
  description: "",
  locationName: "",
  district: "",
  latitude: "",
  longitude: ""
};

function validateForm(form) {
  const errors = {};
  const latitudeValue = form.latitude.trim();
  const longitudeValue = form.longitude.trim();
  const hasLatitude = latitudeValue !== "";
  const hasLongitude = longitudeValue !== "";
  const decimalNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

  if (!complaintCategories.some(([value]) => value === form.category)) {
    errors.category = "Choose a complaint category.";
  }
  if (!form.description.trim()) {
    errors.description = "Enter a description.";
  } else if (form.description.length > 4000) {
    errors.description = "Description must be 4000 characters or fewer.";
  }
  if (!form.locationName.trim()) errors.locationName = "Enter a location name.";
  if (!form.district.trim()) errors.district = "Enter a district.";

  if (hasLatitude !== hasLongitude) {
    errors.coordinates = "Provide both latitude and longitude, or leave both empty.";
  } else if (hasLatitude) {
    const latitude = Number(latitudeValue);
    const longitude = Number(longitudeValue);
    if (!decimalNumber.test(latitudeValue) || !Number.isFinite(latitude) ||
      latitude < -90 || latitude > 90) {
      errors.latitude = "Enter a valid latitude between -90 and 90.";
    }
    if (!decimalNumber.test(longitudeValue) || !Number.isFinite(longitude) ||
      longitude < -180 || longitude > 180) {
      errors.longitude = "Enter a valid longitude between -180 and 180.";
    }
  }

  return errors;
}

function PublicComplaintForm() {
  const [form, setForm] = useState(initialForm);
  const [validationErrors, setValidationErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submission, setSubmission] = useState(null);
  const submissionInProgress = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const updateField = event => {
    const { name, value } = event.target;
    setForm(current => ({ ...current, [name]: value }));
    setValidationErrors(current => ({
      ...current,
      [name]: "",
      ...(name === "latitude" || name === "longitude" ? { coordinates: "" } : {})
    }));
    setSubmitError("");
  };

  const submitComplaint = async event => {
    event.preventDefault();
    if (submissionInProgress.current) return;

    const errors = validateForm(form);
    setValidationErrors(errors);
    setSubmitError("");
    if (Object.keys(errors).length) return;

    const payload = {
      category: form.category,
      description: form.description.trim(),
      locationName: form.locationName.trim(),
      district: form.district.trim()
    };
    if (form.latitude.trim() && form.longitude.trim()) {
      payload.latitude = Number(form.latitude);
      payload.longitude = Number(form.longitude);
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);
    try {
      const response = await createIncident(payload);
      if (response?.success === false) {
        throw new Error(response.message || "Your complaint could not be submitted.");
      }

      const incident = response?.data;
      const rawId = incident?._id ?? incident?.id;
      if (mounted.current) {
        setSubmission({
          id: rawId === null || rawId === undefined || String(rawId).trim() === ""
            ? null
            : String(rawId)
        });
      }
    } catch (error) {
      if (mounted.current) {
        setSubmitError(
          error?.response?.data?.message ||
          error?.message ||
          "Your complaint could not be submitted. Please try again."
        );
      }
    } finally {
      submissionInProgress.current = false;
      if (mounted.current) setIsSubmitting(false);
    }
  };

  if (submission) {
    return (
      <section>
        <div className="page-heading">
          <div>
            <div className="eyebrow">Public reporting</div>
            <h1>Complaint submitted</h1>
          </div>
        </div>
        <div className="content-card" role="status">
          <h2>Thank you for your report</h2>
          {submission.id ? (
            <p><strong>Complaint tracking ID:</strong> {submission.id}</p>
          ) : (
            <p>
              Your complaint was submitted, but the server did not return a tracking ID.
              Please contact support before submitting it again.
            </p>
          )}
          <Link className="primary-btn" to="/dashboard">
            Return to Public User Dashboard
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Public reporting</div>
          <h1>Report a complaint</h1>
          <p>Share a forest or wildlife concern for review by the response team.</p>
        </div>
      </div>

      <form
        className="content-card record-form"
        aria-label="Public complaint form"
        noValidate
        onSubmit={submitComplaint}
      >
        <div className="form-grid">
          <label htmlFor="complaint-category">
            Complaint category
            <select
              id="complaint-category"
              name="category"
              value={form.category}
              onChange={updateField}
              required
              aria-invalid={Boolean(validationErrors.category)}
              aria-describedby={validationErrors.category ? "complaint-category-error" : undefined}
            >
              <option value="">Choose a category</option>
              {complaintCategories.map(([value, label]) => (
                <option value={value} key={value}>{label}</option>
              ))}
            </select>
            {validationErrors.category && (
              <span className="error-text" id="complaint-category-error" role="alert">
                {validationErrors.category}
              </span>
            )}
          </label>

          <label htmlFor="complaint-location">
            Location name
            <input
              id="complaint-location"
              name="locationName"
              value={form.locationName}
              onChange={updateField}
              maxLength={200}
              required
              aria-invalid={Boolean(validationErrors.locationName)}
              aria-describedby={validationErrors.locationName ? "complaint-location-error" : undefined}
            />
            {validationErrors.locationName && (
              <span className="error-text" id="complaint-location-error" role="alert">
                {validationErrors.locationName}
              </span>
            )}
          </label>

          <label htmlFor="complaint-district">
            District
            <input
              id="complaint-district"
              name="district"
              value={form.district}
              onChange={updateField}
              maxLength={120}
              required
              aria-invalid={Boolean(validationErrors.district)}
              aria-describedby={validationErrors.district ? "complaint-district-error" : undefined}
            />
            {validationErrors.district && (
              <span className="error-text" id="complaint-district-error" role="alert">
                {validationErrors.district}
              </span>
            )}
          </label>

          <label htmlFor="complaint-latitude">
            Latitude (optional)
            <input
              id="complaint-latitude"
              name="latitude"
              type="text"
              inputMode="decimal"
              value={form.latitude}
              onChange={updateField}
              aria-invalid={Boolean(validationErrors.latitude || validationErrors.coordinates)}
              aria-describedby={
                validationErrors.latitude ? "complaint-latitude-error" :
                  validationErrors.coordinates ? "complaint-coordinates-error" : undefined
              }
            />
            {validationErrors.latitude && (
              <span className="error-text" id="complaint-latitude-error" role="alert">
                {validationErrors.latitude}
              </span>
            )}
          </label>

          <label htmlFor="complaint-longitude">
            Longitude (optional)
            <input
              id="complaint-longitude"
              name="longitude"
              type="text"
              inputMode="decimal"
              value={form.longitude}
              onChange={updateField}
              aria-invalid={Boolean(validationErrors.longitude || validationErrors.coordinates)}
              aria-describedby={
                validationErrors.longitude ? "complaint-longitude-error" :
                  validationErrors.coordinates ? "complaint-coordinates-error" : undefined
              }
            />
            {validationErrors.longitude && (
              <span className="error-text" id="complaint-longitude-error" role="alert">
                {validationErrors.longitude}
              </span>
            )}
          </label>
        </div>

        {validationErrors.coordinates && (
          <p className="error-text" id="complaint-coordinates-error" role="alert">
            {validationErrors.coordinates}
          </p>
        )}

        <label htmlFor="complaint-description">
          Description
          <textarea
            id="complaint-description"
            name="description"
            value={form.description}
            onChange={updateField}
            rows={5}
            maxLength={4000}
            required
            aria-invalid={Boolean(validationErrors.description)}
            aria-describedby={validationErrors.description ? "complaint-description-error" : undefined}
          />
          {validationErrors.description && (
            <span className="error-text" id="complaint-description-error" role="alert">
              {validationErrors.description}
            </span>
          )}
        </label>

        {submitError && <p className="connection-warning" role="alert">{submitError}</p>}
        <div className="form-actions">
          <button type="submit" className="primary-btn" disabled={isSubmitting}>
            {isSubmitting ? "Submitting complaint…" : "Submit complaint"}
          </button>
        </div>
      </form>
    </section>
  );
}

export default PublicComplaintForm;
