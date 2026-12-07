
import React, { useCallback, useEffect, useState } from "react";
import legalService from "../../services/legalService";
import { getStoredUser } from "../../services/authService";
import "./Legal.css";

const categories = [
  "forest",
  "wildlife",
  "environment",
  "land",
  "fire",
  "other"
];

const jurisdictions = ["India Central", "Telangana"];

const createEmptyForm = () => ({
  title: "",
  shortTitle: "",
  jurisdiction: "Telangana",
  category: "forest",
  year: "",
  actNumber: "",
  summary: "",
  sourceAuthority: "",
  officialSourceUrl: "",
  sourceReference: "",
  sourceStatus: "pending",
  sections: []
});

function Legal() {
  const [acts, setActs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [jurisdiction, setJurisdiction] = useState("all");
  const [category, setCategory] = useState("all");
  const [sourceStatus, setSourceStatus] = useState("all");

  const [selectedAct, setSelectedAct] = useState(null);
  const [sections, setSections] = useState([]);
  const [sectionsLoading, setSectionsLoading] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [message, setMessage] = useState("");

  const [form, setForm] = useState(createEmptyForm);

  // Authentication and role permissions
  const user = getStoredUser();
  const role = user?.role;

  // Admin, Analyst and Forest Officer can submit new legal acts
  const canSubmit = ["admin", "analyst", "forest_officer"].includes(role);

  // Only Admin and Analyst can edit existing legal acts
  const canEdit = ["admin", "analyst"].includes(role);

  // Only Admin can verify and delete legal acts
  const isAdmin = role === "admin";

  // Load legal acts
  const loadActs = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await legalService.getActs({
        search: search.trim() || undefined,
        jurisdiction,
        category,
        sourceStatus
      });

      setActs(response.data || []);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        "Unable to load legal references. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [search, jurisdiction, category, sourceStatus]);

  useEffect(() => {
    loadActs();
  }, [loadActs]);

  // Open act details and load sections
  const openAct = async (act) => {
    setSelectedAct(act);
    setSections([]);
    setMessage("");
    setSectionsLoading(true);

    try {
      const response = await legalService.getActSections(act._id);
      setSections(response.data?.sections || []);
    } catch (err) {
      setMessage(
        err.response?.data?.message ||
        "Unable to load legal sections."
      );
    } finally {
      setSectionsLoading(false);
    }
  };

  // Update form fields
  const updateForm = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value
    }));
  };

  // Reset form
  const resetForm = () => {
    setForm(createEmptyForm());
    setSelectedAct(null);
    setSections([]);
  };

  // Start creating a new act
  const startCreate = () => {
    resetForm();
    setShowForm(true);
    setMessage("");
    setError("");
  };

  // Edit existing act
  const editAct = (act) => {
    if (!canEdit) {
      setError("You do not have permission to edit legal references.");
      return;
    }

    setSelectedAct(act);

    setForm({
      title: act.title || "",
      shortTitle: act.shortTitle || "",
      jurisdiction: act.jurisdiction || "Telangana",
      category: act.category || "forest",
      year: act.year || "",
      actNumber: act.actNumber || "",
      summary: act.summary || "",
      sourceAuthority: act.sourceAuthority || "",
      officialSourceUrl: act.officialSourceUrl || "",
      sourceReference: act.sourceReference || "",
      sourceStatus: "pending",
      sections: (act.sections || []).map((section) => ({
        sectionNumber: section.sectionNumber || "",
        title: section.title || "",
        summary: section.summary || "",
        officialSourceUrl: section.officialSourceUrl || "",
        sourceReference: section.sourceReference || ""
      }))
    });

    setShowForm(true);
    setMessage("");
    setError("");
  };

  // Add a section
  const addSection = () => {
    setForm((previous) => ({
      ...previous,
      sections: [
        ...previous.sections,
        {
          sectionNumber: "",
          title: "",
          summary: "",
          officialSourceUrl: "",
          sourceReference: ""
        }
      ]
    }));
  };

  // Update a section
  const updateSection = (index, field, value) => {
    setForm((previous) => ({
      ...previous,
      sections: previous.sections.map((section, i) =>
        i === index
          ? { ...section, [field]: value }
          : section
      )
    }));
  };

  // Remove a section
  const removeSection = (index) => {
    setForm((previous) => ({
      ...previous,
      sections: previous.sections.filter((_, i) => i !== index)
    }));
  };

  // Create or update legal act
  const saveAct = async (event) => {
    event.preventDefault();

    const isEditing = Boolean(selectedAct);

    // Forest Officer can submit new acts but cannot edit existing acts
    if (isEditing && !canEdit) {
      setError("You do not have permission to edit legal references.");
      return;
    }

    // Only authorized roles can submit new acts
    if (!isEditing && !canSubmit) {
      setError("You do not have permission to submit legal references.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const payload = {
        ...form,
        year: form.year ? Number(form.year) : null,
        sourceStatus: "pending"
      };

      if (isEditing) {
        await legalService.updateAct(selectedAct._id, payload);

        setMessage(
          "Legal reference updated. Its source status is Pending verification."
        );
      } else {
        await legalService.createAct(payload);

        setMessage(
          "Legal reference submitted successfully. Its source status is Pending verification."
        );
      }

      setShowForm(false);
      resetForm();

      await loadActs();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        "Unable to save legal reference."
      );
    } finally {
      setSaving(false);
    }
  };

  // Verify official source - Admin only
  const verifyAct = async (act) => {
    if (!isAdmin || verifying) return;

    const confirmed = window.confirm(
      `Have you checked the official government source for "${act.title}"?`
    );

    if (!confirmed) return;

    setVerifying(true);
    setError("");
    setMessage("");

    try {
      const response = await legalService.verifyAct(act._id);

      setSelectedAct(response.data);

      setMessage("Legal source verified successfully.");

      await loadActs();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        "Unable to verify legal source."
      );
    } finally {
      setVerifying(false);
    }
  };

  // Delete legal act - Admin only
  const deleteAct = async (act) => {
    if (!isAdmin) {
      setError("Only administrators can delete legal references.");
      return;
    }

    const confirmed = window.confirm(
      `Delete "${act.title}"? This action cannot be undone.`
    );

    if (!confirmed) return;

    try {
      await legalService.deleteAct(act._id);

      if (selectedAct?._id === act._id) {
        setSelectedAct(null);
        setSections([]);
      }

      setMessage("Legal reference deleted successfully.");
      setError("");

      await loadActs();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        "Unable to delete legal reference."
      );
    }
  };

  // Cancel form
  const cancelForm = () => {
    setShowForm(false);
    resetForm();
    setError("");
  };

  return (
    <div className="legal-page">

      {/* Header */}
      <div className="legal-header">
        <div>
          <h1>Legal &amp; Compliance</h1>
          <p>
            Environmental laws, forest regulations and official legal references
          </p>
        </div>

        {canSubmit && (
          <button
            type="button"
            className="legal-primary-btn"
            onClick={startCreate}
          >
            + Add Legal Act
          </button>
        )}
      </div>

      {/* Statistics */}
      <div className="legal-stats">
        <div className="legal-stat-card">
          <span>Legal Acts</span>
          <strong>{acts.length}</strong>
        </div>

        <div className="legal-stat-card">
          <span>Verified Sources</span>
          <strong>
            {acts.filter((act) => act.sourceStatus === "verified").length}
          </strong>
        </div>

        <div className="legal-stat-card">
          <span>Pending Verification</span>
          <strong>
            {acts.filter((act) => act.sourceStatus === "pending").length}
          </strong>
        </div>
      </div>

      {/* Filters */}
      <div className="legal-filters">
        <input
          type="search"
          placeholder="Search acts, sections or references..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <select
          value={jurisdiction}
          onChange={(event) => setJurisdiction(event.target.value)}
        >
          <option value="all">All Jurisdictions</option>

          {jurisdictions.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>

        <select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="all">All Categories</option>

          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>

        <select
          value={sourceStatus}
          onChange={(event) => setSourceStatus(event.target.value)}
        >
          <option value="all">All Source Status</option>
          <option value="verified">Verified</option>
          <option value="pending">Pending</option>
        </select>
      </div>

      {/* Messages */}
      {message && (
        <div className="legal-success">
          {message}
        </div>
      )}

      {error && (
        <div className="legal-error">
          {error}
        </div>
      )}

      {/* Create / Edit Form */}
      {showForm && canSubmit && (
        <form className="legal-form" onSubmit={saveAct}>
          <h2>{selectedAct ? "Edit Legal Act" : "Add Legal Act"}</h2>

          <div className="legal-form-grid">

            <label>
              Act Title *
              <input
                name="title"
                maxLength="240"
                required
                value={form.title}
                onChange={updateForm}
              />
            </label>

            <label>
              Short Title
              <input
                name="shortTitle"
                maxLength="160"
                value={form.shortTitle}
                onChange={updateForm}
              />
            </label>

            <label>
              Jurisdiction *
              <select
                name="jurisdiction"
                value={form.jurisdiction}
                onChange={updateForm}
              >
                {jurisdictions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Category *
              <select
                name="category"
                value={form.category}
                onChange={updateForm}
              >
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Year
              <input
                name="year"
                type="number"
                min="1800"
                max="2200"
                value={form.year}
                onChange={updateForm}
              />
            </label>

            <label>
              Act Number
              <input
                name="actNumber"
                maxLength="80"
                value={form.actNumber}
                onChange={updateForm}
              />
            </label>

            <label>
              Source Authority *
              <input
                name="sourceAuthority"
                maxLength="160"
                required
                value={form.sourceAuthority}
                onChange={updateForm}
              />
            </label>

            <label>
              Official Government URL *
              <input
                name="officialSourceUrl"
                type="url"
                required
                value={form.officialSourceUrl}
                onChange={updateForm}
                placeholder="https://..."
              />
            </label>

            <label className="legal-full-width">
              Source Reference *
              <input
                name="sourceReference"
                maxLength="240"
                required
                value={form.sourceReference}
                onChange={updateForm}
              />
            </label>

            <label className="legal-full-width">
              Summary
              <textarea
                name="summary"
                maxLength="2000"
                rows="3"
                value={form.summary}
                onChange={updateForm}
              />
            </label>

          </div>

          {/* Sections Editor */}
          <div className="legal-sections-editor">
            <div className="legal-section-heading">
              <h3>Act Sections</h3>

              <button type="button" onClick={addSection}>
                + Add Section
              </button>
            </div>

            {form.sections.map((section, index) => (
              <div className="legal-section-edit" key={index}>

                <input
                  placeholder="Section number"
                  maxLength="40"
                  required
                  value={section.sectionNumber}
                  onChange={(event) =>
                    updateSection(index, "sectionNumber", event.target.value)
                  }
                />

                <input
                  placeholder="Section title"
                  maxLength="240"
                  value={section.title}
                  onChange={(event) =>
                    updateSection(index, "title", event.target.value)
                  }
                />

                <input
                  placeholder="Official source URL (optional)"
                  type="url"
                  value={section.officialSourceUrl}
                  onChange={(event) =>
                    updateSection(
                      index,
                      "officialSourceUrl",
                      event.target.value
                    )
                  }
                />

                <input
                  placeholder="Source reference"
                  maxLength="240"
                  value={section.sourceReference}
                  onChange={(event) =>
                    updateSection(index, "sourceReference", event.target.value)
                  }
                />

                <textarea
                  placeholder="Section summary"
                  maxLength="2000"
                  value={section.summary}
                  onChange={(event) =>
                    updateSection(index, "summary", event.target.value)
                  }
                />

                <button
                  type="button"
                  onClick={() => removeSection(index)}
                >
                  Remove Section
                </button>

              </div>
            ))}
          </div>

          <p className="legal-note">
            New and edited references are submitted as Pending. An authorized
            administrator must verify the official source separately.
          </p>

          <div className="legal-form-actions">
            <button type="button" onClick={cancelForm}>
              Cancel
            </button>

            <button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Legal Act"}
            </button>
          </div>
        </form>
      )}

      {/* Main Content */}
      <div className="legal-content">

        {/* Legal Acts List */}
        <section className="legal-list">
          <h2>Legal Acts &amp; Regulations</h2>

          {loading ? (
            <p>Loading legal references...</p>
          ) : acts.length === 0 ? (
            <p>No legal acts found. Add an official reference to get started.</p>
          ) : (
            acts.map((act) => (
              <article
                className={`legal-act-card ${
                  selectedAct?._id === act._id ? "selected" : ""
                }`}
                key={act._id}
              >
                <div className="legal-act-top">
                  <span className={`legal-status ${act.sourceStatus}`}>
                    {act.sourceStatus}
                  </span>

                  <span>{act.jurisdiction}</span>
                </div>

                <h3>{act.title}</h3>

                <p>
                  {act.shortTitle || act.category}
                  {act.year ? ` • ${act.year}` : ""}
                  {act.actNumber ? ` • ${act.actNumber}` : ""}
                </p>

                <div className="legal-card-actions">
                  <button
                    type="button"
                    onClick={() => openAct(act)}
                  >
                    View Details
                  </button>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => editAct(act)}
                    >
                      Edit
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      className="legal-delete"
                      onClick={() => deleteAct(act)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </section>

        {/* Details Panel */}
        <section className="legal-details">
          <h2>Legal Act Details</h2>

          {!selectedAct ? (
            <p>Select a legal act to view its details and sections.</p>
          ) : (
            <>

              <h3>{selectedAct.title}</h3>

              <p>
                {selectedAct.summary || "No summary provided."}
              </p>

              <p>
                <strong>Jurisdiction:</strong> {selectedAct.jurisdiction}
              </p>

              <p>
                <strong>Category:</strong> {selectedAct.category}
              </p>

              <p>
                <strong>Year:</strong>{" "}
                {selectedAct.year || "Not specified"}
              </p>

              <p>
                <strong>Authority:</strong> {selectedAct.sourceAuthority}
              </p>

              <p>
                <strong>Reference:</strong> {selectedAct.sourceReference}
              </p>

              <p>
                <strong>Status:</strong>{" "}
                <span className={`legal-status ${selectedAct.sourceStatus}`}>
                  {selectedAct.sourceStatus}
                </span>
              </p>

              {/* Admin Source Verification Button */}
              {isAdmin && selectedAct.sourceStatus === "pending" && (
                <button
                  type="button"
                  className="legal-primary-btn"
                  onClick={() => verifyAct(selectedAct)}
                  disabled={verifying}
                >
                  {verifying
                    ? "Verifying..."
                    : "Verify Official Source"}
                </button>
              )}

              {selectedAct.sourceStatus === "verified" && (
                <p className="legal-success">
                  Official source has been marked as verified.
                </p>
              )}

              {selectedAct.officialSourceUrl && (
                <p>
                  <a
                    href={selectedAct.officialSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open Official Source
                  </a>
                </p>
              )}

              {/* Sections */}
              <h3>Sections</h3>

              {sectionsLoading ? (
                <p>Loading sections...</p>
              ) : sections.length === 0 ? (
                <p>No sections are available for this act.</p>
              ) : (
                sections.map((section, index) => (
                  <div className="legal-section-card" key={index}>
                    <strong>
                      Section {section.sectionNumber}
                      {section.title ? `: ${section.title}` : ""}
                    </strong>

                    <p>{section.summary}</p>

                    {section.officialSourceUrl && (
                      <p>
                        <a
                          href={section.officialSourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Section Official Source
                        </a>
                      </p>
                    )}
                  </div>
                ))
              )}

              {isAdmin && (
                <button
                  type="button"
                  className="legal-delete"
                  onClick={() => deleteAct(selectedAct)}
                >
                  Delete Legal Act
                </button>
              )}

            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default Legal;
