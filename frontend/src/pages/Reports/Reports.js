
import React, { useCallback, useEffect, useMemo, useState } from "react";
import api from "../../services/api";
import { getStoredUser } from "../../services/authService";

const reportOptions = {
  forests: {
    label: "Forest report",
    columns: [
      ["name", "Forest name"],
      ["forestType", "Forest type"],
      ["district", "District"],
      ["areaHectares", "Area (ha)"],
      ["healthStatus", "Health status"],
      ["healthScore", "Health score"],
      ["riskLevel", "Risk level"],
      ["latitude", "Latitude"],
      ["longitude", "Longitude"],
      ["createdAt", "Created"]
    ]
  },
  incidents: {
    label: "Incident report",
    columns: [
      ["category", "Category"],
      ["severity", "Severity"],
      ["status", "Status"],
      ["description", "Description"],
      ["locationName", "Location"],
      ["district", "District"],
      ["latitude", "Latitude"],
      ["longitude", "Longitude"],
      ["reportedAt", "Reported"]
    ]
  },
  predictions: {
    label: "AI analysis report",
    columns: [
      ["detectionType", "Detection"],
      ["confidence", "Confidence"],
      ["modelName", "Model"],
      ["analysisStatus", "Status"],
      ["incidentId", "Incident ID"],
      ["createdAt", "Analyzed"]
    ]
  },
  field_tasks: {
    label: "Field task report",
    columns: [
      ["title", "Task"],
      ["incident", "Related incident"],
      ["assignedOfficer", "Assigned officer"],
      ["priority", "Priority"],
      ["status", "Status"],
      ["dueAt", "Due"],
      ["completedAt", "Completed"]
    ]
  },
  officer_activity: {
    label: "Officer activity report",
    columns: [
      ["name", "Officer"],
      ["email", "Email"],
      ["activityCount", "Activity events"],
      ["completedActions", "Completion actions"],
      ["completedTasks", "Tasks completed"],
      ["lastActivity", "Last activity"]
    ]
  },
  monthly_incidents: {
    label: "Monthly incident report",
    columns: [
      ["month", "Month"],
      ["incidents", "Incidents"],
      ["highRisk", "High-risk incidents"]
    ]
  }
};

function getRecords(response) {
  const records = response?.data?.data ?? response?.data;
  return Array.isArray(records) ? records : [];
}

function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function recordDate(record, type) {
  if (type === "incidents") return record.reportedAt || record.createdAt;
  if (type === "officer_activity") return record.lastActivity;
  if (type === "monthly_incidents") return `${record.month}-01`;
  return record.createdAt;
}

function formatValue(value, key) {
  if (value == null || value === "") return "";

  if (key === "confidence" && Number.isFinite(Number(value))) {
    return `${(Number(value) * 100).toFixed(2)}%`;
  }

  if (["createdAt", "reportedAt"].includes(key)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
  }

  return value;
}

function Reports() {
  const [snapshot, setSnapshot] = useState(null);
  const [reportType, setReportType] = useState("forests");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);

  const user = getStoredUser() || {};

  const canViewTaskReports = [
    "admin",
    "analyst",
    "forest_officer"
  ].includes(user.role);

  const canViewOfficerReports = [
    "admin",
    "analyst"
  ].includes(user.role);

  const loadReports = useCallback(async signal => {
    setLoading(true);
    setError("");

    try {
      const optionalRequest = async (path, enabled = true) => {
        if (!enabled) {
          return { response: null, error: "" };
        }

        try {
          return {
            response: await api.get(path, { signal }),
            error: ""
          };
        } catch (requestError) {
          if (signal.aborted) {
            return { response: null, error: "" };
          }

          return {
            response: null,
            error:
              requestError.response?.data?.message ||
              `${path} could not be loaded.`
          };
        }
      };

      const [
        forestResponse,
        incidentResponse,
        predictionResponse,
        taskResult,
        monthlyResult,
        officerResult
      ] = await Promise.all([
        api.get("/gis/forests", { signal }),
        api.get("/gis/incidents", { signal }),
        api.get("/ai/predictions", { signal }),
        optionalRequest("/field-tasks", canViewTaskReports),
        optionalRequest("/analytics/monthly-reports"),
        optionalRequest("/analytics/officers", canViewOfficerReports)
      ]);

      if (signal.aborted) return;

      const taskRecords = getRecords(taskResult.response).map(task => ({
        ...task,
        incident: task.incidentId
          ? [
              task.incidentId.category,
              task.incidentId.locationName
            ].filter(Boolean).join(" · ")
          : "",
        assignedOfficer: task.assignedTo?.name || ""
      }));

      setSnapshot({
        forests: getRecords(forestResponse),
        incidents: getRecords(incidentResponse),
        predictions: getRecords(predictionResponse),
        field_tasks: taskRecords,
        monthly_incidents: getRecords(monthlyResult.response),
        officer_activity: getRecords(officerResult.response)
      });

      setError(
        [
          taskResult.error,
          monthlyResult.error,
          officerResult.error
        ].filter(Boolean).join(" ")
      );
    } catch (requestError) {
      if (signal.aborted) return;

      setSnapshot(null);

      setError(
        requestError.response?.data?.message ||
        "Report data could not be loaded from the backend."
      );
    } finally {
      if (!signal.aborted) {
        setLoading(false);
      }
    }
  }, [canViewTaskReports, canViewOfficerReports]);

  useEffect(() => {
    const controller = new AbortController();

    loadReports(controller.signal);

    return () => controller.abort();
  }, [loadReports, retry]);

  const selectedConfig = reportOptions[reportType];

  const filteredRecords = useMemo(() => {
    if (!snapshot) return [];

    return (snapshot[reportType] || []).filter(record => {
      const dateValue = recordDate(record, reportType);

      if (!dateValue) {
        return !startDate && !endDate;
      }

      const date = new Date(dateValue);

      if (Number.isNaN(date.getTime())) return false;

      const day = date.toISOString().slice(0, 10);

      return (
        (!startDate || day >= startDate) &&
        (!endDate || day <= endDate)
      );
    });
  }, [snapshot, reportType, startDate, endDate]);

  const saveReportMetadata = async format => {
    const response = await api.post("/reports", {
      title: selectedConfig.label,
      reportType,
      format,
      filters: {
        from: startDate || null,
        to: endDate || null
      },
      recordCount: filteredRecords.length
    });

    return response.data?.data;
  };

  const exportExcelCsv = async () => {
    setError("");
    setNotice("");
    setExporting(true);

    try {
      const report = await saveReportMetadata("csv");

      if (!report?._id) {
        throw new Error(
          "Report metadata was not returned by the backend."
        );
      }

      const rows = [
        selectedConfig.columns.map(([, label]) => label),
        ...filteredRecords.map(record =>
          selectedConfig.columns.map(([key]) =>
            formatValue(record[key], key)
          )
        )
      ];

      const csv = `\uFEFF${rows
        .map(row => row.map(csvCell).join(","))
        .join("\r\n")}`;

      const url = URL.createObjectURL(
        new Blob([csv], { type: "text/csv;charset=utf-8" })
      );

      const link = document.createElement("a");

      link.href = url;
      link.download = `ecotrack-${reportType}-report.csv`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => URL.revokeObjectURL(url), 0);

      await api.patch(`/reports/${report._id}`, {
        status: "generated"
      });

      setNotice(
        "CSV report generated. Its metadata is saved in the database."
      );
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        requestError.message ||
        "CSV report could not be generated and saved."
      );
    } finally {
      setExporting(false);
    }
  };

  const exportPdf = async () => {
    setError("");
    setNotice("");
    setExporting(true);

    try {
      const report = await saveReportMetadata("pdf");

      if (!report?._id) {
        throw new Error(
          "Report metadata was not returned by the backend."
        );
      }

      window.print();

      setNotice(
        "PDF print dialog opened. Prepared report metadata is saved in the database."
      );
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        requestError.message ||
        "PDF report could not be prepared."
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Evidence-led reporting</div>
          <h1>Reports</h1>
          <p>
            Build and export forest, incident, and AI analysis reports
            from stored records.
          </p>
        </div>

        <div className="report-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={exportPdf}
            disabled={!filteredRecords.length || exporting}
          >
            {exporting ? "Preparing…" : "Export PDF / Print"}
          </button>

          <button
            type="button"
            className="primary-btn"
            onClick={exportExcelCsv}
            disabled={!filteredRecords.length || exporting}
          >
            {exporting ? "Preparing…" : "Export for Excel (.csv)"}
          </button>
        </div>
      </div>

      <div className="report-filters">
        <label>
          Report type
          <select
            value={reportType}
            onChange={event => setReportType(event.target.value)}
          >
            {Object.entries(reportOptions).map(([key, option]) => (
              <option key={key} value={key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label>
          From
          <input
            type="date"
            value={startDate}
            max={endDate || undefined}
            onChange={event => setStartDate(event.target.value)}
          />
        </label>

        <label>
          To
          <input
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={event => setEndDate(event.target.value)}
          />
        </label>

        <span>{filteredRecords.length} matching records</span>

        <button
          type="button"
          className="secondary-btn"
          onClick={() => setRetry(value => value + 1)}
          disabled={loading}
        >
          Refresh data
        </button>
      </div>

      {error && (
        <div className="connection-warning" role="alert">
          {error}
        </div>
      )}

      {notice && (
        <div className="success-banner" role="status">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="loading-state" role="status">
          Loading report records…
        </div>
      ) : error ? null : (
        <div className="content-card table-scroll report-table">
          <div className="card-heading">
            <div>
              <h2>{selectedConfig.label}</h2>
              <p>
                Generated from the current database records;
                no values are synthesized.
              </p>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                {selectedConfig.columns.map(([, label]) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filteredRecords.map((record, index) => (
                <tr key={record._id || `${reportType}-${index}`}>
                  {selectedConfig.columns.map(([key]) => (
                    <td key={key}>
                      {formatValue(
                        record[key] ??
                        (key === "name" ? record.forestName : undefined),
                        key
                      ) || "—"}
                    </td>
                  ))}
                </tr>
              ))}

              {!filteredRecords.length && (
                <tr>
                  <td colSpan={selectedConfig.columns.length}>
                    No records match this report and date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default Reports;
