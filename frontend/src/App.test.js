import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import App from "./App";
import ProtectedRoute from "./components/ProtectedRoute";
import Sidebar from "./components/layout/Sidebar";
import api from "./services/api";
import {
  LEGACY_ROLES,
  PRIMARY_ROLES,
  ROUTE_ROLES,
  ROLES,
  canAccessRoute
} from "./roleAccess";

jest.mock('./pages/GISMap', () => function GISMapMock() {
  return null;
});

test('renders the login page', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('Unavailable'));
  render(<App />);
  expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
jest.mock("./services/api", () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn()
  }
}));

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem("ecotrackToken", "test-token");
  sessionStorage.setItem("ecotrackUser", JSON.stringify({
    id: "0123456789abcdef01234567",
    name: "Test Administrator",
    email: "admin@example.org",
    role: "admin",
    isActive: true
  }));
  window.history.pushState({}, "", "/dashboard");
  api.get.mockImplementation(url => Promise.resolve({
    data: {
      data: url === "/auth/me"
        ? { id: "0123456789abcdef01234567", name: "Test Administrator", email: "admin@example.org", role: "admin", isActive: true }
        : []
    }
  }));
  api.post.mockReset();
  api.put.mockReset();
  api.patch.mockReset();
  api.delete.mockReset();
});

function setAuthenticatedRole(role) {
  sessionStorage.setItem("ecotrackUser", JSON.stringify({
    id: "0123456789abcdef01234567",
    name: "Test User",
    email: "user@example.org",
    role,
    isActive: true
  }));
}

function openPublicComplaintForm() {
  setAuthenticatedRole(ROLES.PUBLIC_USER);
  window.history.pushState({}, "", "/complaints/new");
  render(<App />);
}

function fillPublicComplaintForm({ latitude = "12.5", longitude = "77.6" } = {}) {
  fireEvent.change(screen.getByLabelText(/Complaint category/), { target: { value: "fire" } });
  fireEvent.change(screen.getByLabelText(/Description/), {
    target: { value: "Smoke visible near the northern trail." }
  });
  fireEvent.change(screen.getByLabelText(/Location name/), { target: { value: "North Ridge" } });
  fireEvent.change(screen.getByLabelText(/District/), { target: { value: "Western District" } });
  fireEvent.change(screen.getByLabelText(/Latitude \(optional\)/), { target: { value: latitude } });
  fireEvent.change(screen.getByLabelText(/Longitude \(optional\)/), { target: { value: longitude } });
}

test("defines four primary roles without promoting legacy roles", () => {
  expect(PRIMARY_ROLES).toEqual([
    "super_admin",
    "forest_officer",
    "field_staff",
    "public_user"
  ]);
  expect(canAccessRoute(LEGACY_ROLES.ANALYST, "/field-operations")).toBe(true);
  expect(canAccessRoute(LEGACY_ROLES.ANALYST, "/admin")).toBe(false);
  expect(canAccessRoute(LEGACY_ROLES.VIEWER, "/dashboard")).toBe(true);
  expect(canAccessRoute(LEGACY_ROLES.VIEWER, "/field-operations")).toBe(false);
  expect(canAccessRoute(ROLES.SUPER_ADMIN, "/unmapped")).toBe(false);
  expect(ROUTE_ROLES["/complaints/new"]).toEqual([ROLES.PUBLIC_USER]);
  expect(canAccessRoute(ROLES.PUBLIC_USER, "/complaints/new")).toBe(true);
  [ROLES.SUPER_ADMIN, ROLES.FOREST_OFFICER, ROLES.FIELD_STAFF,
    LEGACY_ROLES.ADMIN, LEGACY_ROLES.ANALYST, LEGACY_ROLES.VIEWER
  ].forEach(role => {
    expect(canAccessRoute(role, "/complaints/new")).toBe(false);
  });
});

test("renders the forest intelligence dashboard and workspace navigation", async () => {
  render(<App />);

  expect(await screen.findByRole("heading", { name: "Forest intelligence", level: 1 })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Forest Monitoring/ })).toHaveAttribute("href", "/forests");
  expect(screen.getByRole("link", { name: /GIS Map/ })).toHaveAttribute("href", "/gis-map");
  expect(screen.getByRole("link", { name: /AI Image Analysis/ })).toHaveAttribute("href", "/ai-analysis");
  expect(screen.getByRole("link", { name: /Incident Management/ })).toHaveAttribute("href", "/incidents");
  expect(screen.getByRole("link", { name: /Explore the GIS map/ })).toHaveAttribute("href", "/gis-map");
  expect(screen.getByRole("link", { name: /View AI predictions/ })).toHaveAttribute("href", "/predictions");
  expect(screen.getByRole("link", { name: /Open history/ })).toHaveAttribute("href", "/ai-history");
});

test("renders Super Admin forest and administration summaries from API data", async () => {
  setAuthenticatedRole(ROLES.SUPER_ADMIN);
  api.get.mockImplementation(url => {
    const responses = {
      "/gis/forests": {
        data: { data: [{ areaHectares: 120, healthScore: 84, riskLevel: "high" }] }
      },
      "/gis/incidents": {
        data: { data: [{ status: "reported", severity: "high", createdAt: "2026-01-15" }] }
      },
      "/ai/predictions": {
        data: {
          data: [
            { detectionType: "fire", confidence: 0.9 },
            { detectionType: "wildlife", confidence: 0.8 },
            { detectionType: "deforestation", confidence: 0.7 }
          ]
        }
      },
      "/health/ai": {
        data: { modelAvailable: true, mode: "production", message: "Ready" }
      },
      "/admin/summary": {
        data: {
          data: {
            users: { total: 12, active: 10, inactive: 2 },
            roles: [{ role: "super_admin", count: 2 }],
            recentActivity: [{
              _id: "audit-1",
              description: "Updated user role",
              createdAt: "2026-01-15T12:00:00.000Z"
            }]
          }
        }
      },
      "/admin/roles": {
        data: { data: [{ role: "super_admin", description: "System governance" }] }
      }
    };
    return Promise.resolve(responses[url] || { data: { data: [] } });
  });

  render(<App />);

  expect(await screen.findByRole("heading", { name: "Administration", level: 1 })).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Forest intelligence", level: 1 })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Forest Officer dashboard", level: 1 })).not.toBeInTheDocument();
  [
    "Forest areas",
    "Forest coverage",
    "Active incidents",
    "Total incidents",
    "AI predictions",
    "Fire detections",
    "Wildlife detections",
    "Deforestation alerts",
    "Forest health",
    "High-risk areas",
    "Total users",
    "Active users",
    "Inactive users"
  ].forEach(title => expect(screen.getByText(title)).toBeInTheDocument());
  expect(screen.getByText("Updated user role")).toBeInTheDocument();
  expect(screen.getByText("2 users")).toBeInTheDocument();
  expect(screen.getByText("AI model service available")).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/admin/summary", expect.any(Object));
  expect(api.get).toHaveBeenCalledWith("/admin/roles", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/audit-logs", expect.any(Object));
  ["/users", "/admin", "/audit-logs", "/forests", "/field-operations"].forEach(path => {
    expect(canAccessRoute(ROLES.SUPER_ADMIN, path)).toBe(true);
  });
});

test.each([
  ROLES.FOREST_OFFICER,
  ROLES.FIELD_STAFF,
  ROLES.PUBLIC_USER,
  LEGACY_ROLES.ADMIN
])("%s dashboard does not request audit or administration summaries", async role => {
  setAuthenticatedRole(role);
  render(<App />);

  const dashboardHeading = role === ROLES.FOREST_OFFICER
    ? "Forest Officer dashboard"
    : role === ROLES.FIELD_STAFF
      ? "Field Staff dashboard"
      : role === ROLES.PUBLIC_USER
        ? "Public User dashboard"
      : "Forest intelligence";
  expect(await screen.findByRole("heading", { name: dashboardHeading, level: 1 })).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalledWith("/audit-logs", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/admin/summary", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/admin/roles", expect.any(Object));
  expect(screen.queryByText("Recent activities")).not.toBeInTheDocument();
});

test.each([
  ROLES.FIELD_STAFF,
  ROLES.PUBLIC_USER
])("%s dashboard avoids APIs not required by its role", async role => {
  setAuthenticatedRole(role);
  render(<App />);

  const dashboardHeading = role === ROLES.FIELD_STAFF
    ? "Field Staff dashboard"
    : "Public User dashboard";
  expect(await screen.findByRole("heading", { name: dashboardHeading, level: 1 })).toBeInTheDocument();
  const forbiddenEndpoints = role === ROLES.FIELD_STAFF
    ? ["/gis/forests", "/gis/incidents", "/ai/predictions"]
    : ["/gis/forests", "/ai/predictions"];
  forbiddenEndpoints.forEach(endpoint => {
    expect(api.get).not.toHaveBeenCalledWith(endpoint, expect.any(Object));
  });
  expect(api.get).not.toHaveBeenCalledWith("/analytics", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/reports", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/audit-logs", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/admin/summary", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/admin/roles", expect.any(Object));
  expect(screen.queryByText("Forest areas")).not.toBeInTheDocument();
  expect(screen.queryByText("Recent audit activity")).not.toBeInTheDocument();
});

test("Public User dashboard displays reporter-scoped complaints without reportedBy", async () => {
  setAuthenticatedRole(ROLES.PUBLIC_USER);
  const userId = "0123456789abcdef01234567";
  api.get.mockImplementation(url => {
    const responses = {
      "/gis/incidents": {
        data: {
          success: true,
          data: [
            {
              _id: "complaint-pending",
              category: "fire",
              description: "Smoke near the east trail.",
              status: "reported",
              verificationStatus: "pending",
              locationName: "East Trail",
              district: "North District",
              severity: "medium",
              reportedAt: "2026-02-01T10:00:00.000Z"
            },
            {
              _id: "complaint-review",
              category: "wildlife",
              description: "Wildlife crossing near the creek.",
              status: "in_progress",
              verificationStatus: "verified",
              locationName: "Creek Road",
              district: "North District",
              createdAt: "2026-02-02T10:00:00.000Z"
            },
            {
              _id: "complaint-resolved",
              category: "forest_damage",
              description: "Damaged sign at the south entrance.",
              status: "resolved",
              locationName: "South Entrance",
              reportedAt: "2026-02-03T10:00:00.000Z"
            }
          ]
        }
      },
      "/notifications/history": {
        data: {
          success: true,
          data: [
            { _id: "personal-note", title: "Complaint update", message: "Your report is being reviewed.", recipient: userId },
            {
              _id: "other-note",
              title: "Another user's notification",
              message: "This notification is private.",
              recipient: { _id: "fedcba9876543210fedcba98" }
            }
          ]
        }
      }
    };
    return Promise.resolve(responses[url] || { data: { success: true, data: [] } });
  });

  render(<App />);

  expect(await screen.findByRole("heading", { name: "Public User dashboard", level: 1 })).toBeInTheDocument();
  expect(screen.getByText("Welcome back, Test User (user@example.org).")).toBeInTheDocument();
  expect(screen.getByText("Smoke near the east trail.")).toBeInTheDocument();
  expect(screen.getByText("Wildlife crossing near the creek.")).toBeInTheDocument();
  expect(screen.getByText("Damaged sign at the south entrance.")).toBeInTheDocument();
  expect(screen.getByText("Your report is being reviewed.")).toBeInTheDocument();
  expect(screen.queryByText("Another user's notification")).not.toBeInTheDocument();
  expect(screen.getByText("My complaints", { selector: "p" }).parentElement.querySelector("h2"))
    .toHaveTextContent("3");
  expect(screen.getByText("Pending").parentElement.querySelector("h2")).toHaveTextContent("1");
  expect(screen.getByText("Under review").parentElement.querySelector("h2")).toHaveTextContent("1");
  expect(screen.getByText("Resolved").parentElement.querySelector("h2")).toHaveTextContent("1");
  expect(screen.getAllByText("Submitted:").length).toBe(3);

  expect(api.get).toHaveBeenCalledWith("/gis/incidents", expect.objectContaining({
    params: { category: "all", status: "all", severity: "all" },
    signal: expect.any(Object)
  }));
  expect(api.get).toHaveBeenCalledWith("/notifications/history", expect.objectContaining({
    params: { limit: 5 },
    signal: expect.any(Object)
  }));
  expect(api.get.mock.calls.map(([url]) => url).sort()).toEqual([
    "/gis/incidents",
    "/notifications/history"
  ]);
  expect(canAccessRoute(ROLES.PUBLIC_USER, "/dashboard")).toBe(true);
  expect(canAccessRoute(ROLES.PUBLIC_USER, "/notifications")).toBe(true);
  expect(canAccessRoute(ROLES.PUBLIC_USER, "/incidents")).toBe(false);
  expect(screen.getByRole("link", { name: "My complaints" })).toHaveAttribute(
    "href",
    "/dashboard#my-complaints"
  );
  expect(screen.getAllByRole("link", { name: /Notifications/ })
    .every(link => link.getAttribute("href") === "/notifications")).toBe(true);
  expect(screen.getAllByRole("link").map(link => link.getAttribute("href"))).not.toContain("/incidents");
  expect(screen.getByRole("link", { name: "Submit a complaint" }))
    .toHaveAttribute("href", "/complaints/new");
});

test("Public User dashboard handles loading, empty, retry and complaint errors", async () => {
  setAuthenticatedRole(ROLES.PUBLIC_USER);
  let resolveInitialComplaints;
  let complaintRequests = 0;
  api.get.mockImplementation(url => {
    if (url === "/gis/incidents") {
      complaintRequests += 1;
      if (complaintRequests === 1) {
        return new Promise(resolve => { resolveInitialComplaints = resolve; });
      }
      if (complaintRequests === 2) {
        return Promise.reject({ response: { data: { message: "Complaint records unavailable." } } });
      }
    }
    return Promise.resolve({ data: { success: true, data: [] } });
  });

  render(<App />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading Public User dashboard");
  await act(async () => {
    resolveInitialComplaints({ data: { success: true, data: [] } });
  });
  expect(await screen.findByText("No complaints have been submitted from your account.")).toBeInTheDocument();
  expect(screen.getByText("No personal notifications are available.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Submit a complaint" }))
    .toHaveAttribute("href", "/complaints/new");
  expect(screen.getByText("Pending").parentElement.querySelector("h2")).toHaveTextContent("0");

  fireEvent.click(screen.getByRole("button", { name: "Refresh dashboard" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Complaint records unavailable.");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No complaints have been submitted from your account.")).toBeInTheDocument();
  expect(complaintRequests).toBe(3);
});

test("Public User dashboard ignores successful responses after unmount", async () => {
  setAuthenticatedRole(ROLES.PUBLIC_USER);
  const pendingRequests = {};
  const requestSignals = {};
  api.get.mockImplementation((url, config = {}) => {
    if (url === "/gis/incidents" || url === "/notifications/history") {
      requestSignals[url] = config.signal;
      return new Promise(resolve => { pendingRequests[url] = resolve; });
    }
    return Promise.resolve({ data: { success: true, data: [] } });
  });

  const { unmount } = render(<App />);
  await waitFor(() => {
    expect(pendingRequests["/gis/incidents"]).toBeDefined();
    expect(pendingRequests["/notifications/history"]).toBeDefined();
  });
  unmount();
  expect(requestSignals["/gis/incidents"].aborted).toBe(true);
  expect(requestSignals["/notifications/history"].aborted).toBe(true);

  await act(async () => {
    pendingRequests["/gis/incidents"]({
      data: {
        success: true,
        data: [{
          _id: "late-complaint",
          reportedBy: "0123456789abcdef01234567",
          description: "Late complaint response."
        }]
      }
    });
    pendingRequests["/notifications/history"]({
      data: {
        success: true,
        data: [{
          _id: "late-notification",
          title: "Late notification",
          recipient: "0123456789abcdef01234567"
        }]
      }
    });
  });
  expect(screen.queryByText("Late complaint response.")).not.toBeInTheDocument();
  expect(screen.queryByText("Late notification")).not.toBeInTheDocument();
});

test("Public complaint form validates required fields and description length", async () => {
  openPublicComplaintForm();

  expect(await screen.findByRole("heading", { name: "Report a complaint", level: 1 })).toBeInTheDocument();
  expect(screen.getByLabelText("Complaint category")).toHaveValue("");
  ["Forest fire", "Illegal logging", "Deforestation", "Forest damage", "Wildlife"].forEach(category => {
    expect(screen.getByRole("option", { name: category })).toBeInTheDocument();
  });
  fireEvent.submit(screen.getByRole("form", { name: "Public complaint form" }));

  expect(await screen.findByText("Choose a complaint category.")).toBeInTheDocument();
  expect(screen.getByText("Enter a description.")).toBeInTheDocument();
  expect(screen.getByText("Enter a location name.")).toBeInTheDocument();
  expect(screen.getByText("Enter a district.")).toBeInTheDocument();

  fillPublicComplaintForm({ latitude: "", longitude: "" });
  fireEvent.change(screen.getByLabelText(/Description/), {
    target: { value: "x".repeat(4001) }
  });
  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));
  expect(await screen.findByText("Description must be 4000 characters or fewer.")).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test("Public complaint form requires coordinate pairs and validates numeric ranges", async () => {
  openPublicComplaintForm();
  await screen.findByRole("heading", { name: "Report a complaint", level: 1 });
  fillPublicComplaintForm({ latitude: "12.5", longitude: "" });
  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));
  expect(await screen.findByText("Provide both latitude and longitude, or leave both empty.")).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test.each([
  ["not-a-number", "77.6", "Enter a valid latitude between -90 and 90."],
  ["91", "77.6", "Enter a valid latitude between -90 and 90."],
  ["12.5", "-181", "Enter a valid longitude between -180 and 180."]
])("Public complaint form rejects invalid coordinates %s, %s", async (latitude, longitude, message) => {
  openPublicComplaintForm();
  await screen.findByRole("heading", { name: "Report a complaint", level: 1 });
  fillPublicComplaintForm({ latitude, longitude });
  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));

  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test("Public complaint form submits only approved fields and shows the returned tracking ID", async () => {
  api.post.mockResolvedValue({
    data: { success: true, data: { _id: "complaint-12345" } }
  });
  openPublicComplaintForm();
  await screen.findByRole("heading", { name: "Report a complaint", level: 1 });
  fillPublicComplaintForm();
  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));

  expect(await screen.findByRole("heading", { name: "Complaint submitted", level: 1 }))
    .toBeInTheDocument();
  expect(screen.getByText("complaint-12345")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Return to Public User Dashboard" }))
    .toHaveAttribute("href", "/dashboard");
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith("/gis/incidents", {
    category: "fire",
    description: "Smoke visible near the northern trail.",
    locationName: "North Ridge",
    district: "Western District",
    latitude: 12.5,
    longitude: 77.6
  });
  expect(api.get).not.toHaveBeenCalled();
});

test("Public complaint form shows API submission errors", async () => {
  api.post.mockRejectedValue({
    response: { data: { message: "Complaint service unavailable." } }
  });
  openPublicComplaintForm();
  await screen.findByRole("heading", { name: "Report a complaint", level: 1 });
  fillPublicComplaintForm({ latitude: "", longitude: "" });
  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Complaint service unavailable.");
  expect(screen.getByRole("button", { name: "Submit complaint" })).toBeEnabled();
  expect(api.post).toHaveBeenCalledWith("/gis/incidents", {
    category: "fire",
    description: "Smoke visible near the northern trail.",
    locationName: "North Ridge",
    district: "Western District"
  });
});

test("Public complaint form prevents duplicate submissions while loading", async () => {
  let resolveSubmission;
  api.post.mockImplementation(() => new Promise(resolve => {
    resolveSubmission = resolve;
  }));
  openPublicComplaintForm();
  await screen.findByRole("heading", { name: "Report a complaint", level: 1 });
  fillPublicComplaintForm({ latitude: "", longitude: "" });

  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));
  const submittingButton = await screen.findByRole("button", { name: "Submitting complaint…" });
  expect(submittingButton).toBeDisabled();
  fireEvent.click(submittingButton);
  expect(api.post).toHaveBeenCalledTimes(1);

  await act(async () => {
    resolveSubmission({ data: { success: true, data: { _id: "complaint-once" } } });
  });
  expect(await screen.findByText("complaint-once")).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledTimes(1);
});

test("Field Staff dashboard shows only own assigned tasks and personal notifications", async () => {
  setAuthenticatedRole(ROLES.FIELD_STAFF);
  const userId = "0123456789abcdef01234567";
  api.get.mockImplementation(url => {
    const responses = {
      "/field-tasks": {
        data: {
          success: true,
          data: [
            {
              _id: "task-pending",
              title: "Inspect north boundary",
              status: "assigned",
              assignedTo: { _id: userId },
              description: "Check boundary markers.",
              priority: "high",
              dueAt: "2026-03-20T12:00:00.000Z",
              forestId: { _id: "forest-1", name: "North Ridge", district: "North District" },
              evidence: [{ _id: "evidence-1", notes: "Fresh tracks found." }]
            },
            {
              _id: "task-progress",
              title: "Check river trail",
              status: "in_progress",
              assignedTo: { _id: userId }
            },
            {
              _id: "task-completed",
              title: "Inspect south gate",
              status: "completed",
              assignedTo: userId
            },
            {
              _id: "other-staff-task",
              title: "Private task for another staff member",
              status: "assigned",
              assignedTo: { _id: "fedcba9876543210fedcba98" }
            }
          ]
        }
      },
      "/notifications/history": {
        data: {
          success: true,
          data: [
            { _id: "personal-note", title: "Patrol update", message: "Review the north trail.", recipient: userId },
            {
              _id: "other-note",
              title: "Private notification for another user",
              message: "This must remain private.",
              recipient: { _id: "fedcba9876543210fedcba98" }
            }
          ]
        }
      }
    };
    return Promise.resolve(responses[url] || { data: { success: true, data: [] } });
  });

  render(<App />);

  expect(await screen.findByRole("heading", { name: "Field Staff dashboard", level: 1 })).toBeInTheDocument();
  expect(screen.getByText("Welcome back, Test User (user@example.org).")).toBeInTheDocument();
  expect(screen.getByText("Check boundary markers.")).toBeInTheDocument();
  expect(screen.getByText("North Ridge - North District")).toBeInTheDocument();
  expect(screen.getByText("Fresh tracks found.")).toBeInTheDocument();
  expect(screen.getByText("Patrol update")).toBeInTheDocument();
  expect(screen.queryByText("Private task for another staff member")).not.toBeInTheDocument();
  expect(screen.queryByText("Private notification for another user")).not.toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/field-tasks", expect.objectContaining({
    params: { status: "all", assignedTo: userId },
    signal: expect.any(Object)
  }));
  expect(api.get).toHaveBeenCalledWith("/notifications/history", expect.objectContaining({
    params: { limit: 5 },
    signal: expect.any(Object)
  }));
  expect(api.get.mock.calls.map(([url]) => url).sort()).toEqual([
    "/field-tasks",
    "/notifications/history"
  ]);
  expect(screen.getAllByRole("link", { name: /Field Operations/ })
    .every(link => link.getAttribute("href") === "/field-operations")).toBe(true);
  expect(screen.getAllByRole("link", { name: /Notifications/ })
    .every(link => link.getAttribute("href") === "/notifications")).toBe(true);
  expect(canAccessRoute(ROLES.FIELD_STAFF, "/field-operations")).toBe(true);
  expect(canAccessRoute(ROLES.FIELD_STAFF, "/notifications")).toBe(true);
});

test("Field Staff dashboard handles loading, empty, retry and task errors", async () => {
  setAuthenticatedRole(ROLES.FIELD_STAFF);
  let resolveInitialTasks;
  let taskRequests = 0;
  api.get.mockImplementation(url => {
    if (url === "/field-tasks") {
      taskRequests += 1;
      if (taskRequests === 1) {
        return new Promise(resolve => { resolveInitialTasks = resolve; });
      }
      if (taskRequests === 2) {
        return Promise.reject({ response: { data: { message: "Assigned tasks unavailable." } } });
      }
    }
    return Promise.resolve({ data: { success: true, data: [] } });
  });

  render(<App />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading Field Staff dashboard");
  await act(async () => {
    resolveInitialTasks({ data: { success: true, data: [] } });
  });
  expect(await screen.findByText("No assigned tasks yet.")).toBeInTheDocument();
  expect(screen.getByText("You have no pending tasks.")).toBeInTheDocument();
  expect(screen.getByText("No personal notifications are available.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Refresh dashboard" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Assigned tasks unavailable.");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No assigned tasks yet.")).toBeInTheDocument();
  expect(taskRequests).toBe(3);
});

test("Field Staff Field Operations loads only assigned tasks without manager reference APIs", async () => {
  setAuthenticatedRole(ROLES.FIELD_STAFF);
  window.history.pushState({}, "", "/field-operations");
  api.get.mockImplementation(url => {
    if (url === "/field-tasks") {
      return Promise.resolve({
        data: {
          success: true,
          data: [
            {
              _id: "own-task",
              title: "Inspect assigned ridge",
              status: "assigned",
              assignedTo: { _id: "0123456789abcdef01234567" }
            },
            {
              _id: "other-task",
              title: "Private task for another staff member",
              status: "assigned",
              assignedTo: { _id: "fedcba9876543210fedcba98" }
            }
          ]
        }
      });
    }
    return Promise.resolve({ data: { success: true, data: [] } });
  });

  render(<App />);

  expect(await screen.findByRole("heading", { name: "Field Operations", level: 1 }))
    .toBeInTheDocument();
  expect(await screen.findByText("Inspect assigned ridge")).toBeInTheDocument();
  expect(screen.queryByText("Private task for another staff member")).not.toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/field-tasks", expect.objectContaining({
    params: { status: "all", search: undefined },
    signal: expect.any(Object)
  }));
  expect(api.get.mock.calls.some(([url]) =>
    url === "/gis/incidents" || url === "/field-tasks/assignees"
  )).toBe(false);
});

test("Field Staff Field Operations shows loading, error, retry, and empty states", async () => {
  setAuthenticatedRole(ROLES.FIELD_STAFF);
  window.history.pushState({}, "", "/field-operations");
  let resolveInitialTasks;
  let taskRequests = 0;
  api.get.mockImplementation(url => {
    if (url === "/field-tasks") {
      taskRequests += 1;
      if (taskRequests === 1) {
        return new Promise(resolve => { resolveInitialTasks = resolve; });
      }
      if (taskRequests === 2) {
        return Promise.reject({
          response: { data: { message: "Assigned tasks unavailable." } }
        });
      }
    }
    return Promise.resolve({ data: { success: true, data: [] } });
  });

  render(<App />);

  expect(screen.getByRole("status")).toHaveTextContent("Loading field tasks");
  await act(async () => {
    resolveInitialTasks({ data: { success: true, data: [] } });
  });
  expect(await screen.findByText("No tasks match the selected filters.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Refresh tasks" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Assigned tasks unavailable.");
  fireEvent.click(screen.getByRole("button", { name: "Refresh tasks" }));
  expect(await screen.findByText("No tasks match the selected filters.")).toBeInTheDocument();
  expect(taskRequests).toBe(3);
  expect(api.get.mock.calls.some(([url]) =>
    url === "/gis/incidents" || url === "/field-tasks/assignees"
  )).toBe(false);
});

test("Field Staff uploads JPEG evidence with notes and GPS, then sees refreshed evidence status", async () => {
  setAuthenticatedRole(ROLES.FIELD_STAFF);
  window.history.pushState({}, "", "/field-operations");
  const userId = "0123456789abcdef01234567";
  let taskListRequests = 0;
  api.get.mockImplementation(url => {
    if (url === "/field-tasks") {
      taskListRequests += 1;
      return Promise.resolve({
        data: {
          success: true,
          data: [
            {
              _id: "assigned-task",
              title: "Inspect assigned ridge",
              status: "assigned",
              assignedTo: { _id: userId },
              evidence: taskListRequests > 1 ? [{ _id: "evidence-1" }] : []
            },
            {
              _id: "other-task",
              title: "Private task for another staff member",
              status: "assigned",
              assignedTo: { _id: "fedcba9876543210fedcba98" },
              evidence: []
            }
          ]
        }
      });
    }
    return Promise.resolve({ data: { success: true, data: [] } });
  });

  let resolveUpload;
  let reportUploadProgress;
  api.post.mockImplementation((url, formData, config) => {
    reportUploadProgress = config.onUploadProgress;
    return new Promise(resolve => { resolveUpload = resolve; });
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", {
    name: "Upload photo evidence for Inspect assigned ridge"
  }));
  const image = new File(["jpeg image"], "ridge.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Photo evidence (JPEG or PNG)"), {
    target: { files: [image] }
  });
  fireEvent.change(screen.getByLabelText("Notes (optional)"), {
    target: { value: "Fresh tracks near the ridge." }
  });
  fireEvent.change(screen.getByLabelText("Latitude (optional)"), {
    target: { value: "12.5" }
  });
  fireEvent.change(screen.getByLabelText("Longitude (optional)"), {
    target: { value: "77.6" }
  });
  fireEvent.click(screen.getByRole("button", { name: "Submit evidence" }));

  const uploadingButton = await screen.findByRole("button", { name: "Uploading…" });
  expect(uploadingButton).toBeDisabled();
  await act(async () => {
    reportUploadProgress({ loaded: 50, total: 100 });
  });
  expect(screen.getByText("50%")).toBeInTheDocument();

  expect(api.post).toHaveBeenCalledTimes(1);
  const [url, payload, config] = api.post.mock.calls[0];
  expect(url).toBe("/field-tasks/assigned-task/evidence");
  expect(payload).toBeInstanceOf(FormData);
  expect(payload.get("image")).toBe(image);
  expect(payload.get("notes")).toBe("Fresh tracks near the ridge.");
  expect(payload.get("latitude")).toBe("12.5");
  expect(payload.get("longitude")).toBe("77.6");
  expect(config.headers).toEqual({ "Content-Type": null });
  expect(config.onUploadProgress).toEqual(expect.any(Function));
  fireEvent.click(uploadingButton);
  expect(api.post).toHaveBeenCalledTimes(1);

  await act(async () => {
    resolveUpload({ data: { success: true, data: { _id: "evidence-1" } } });
  });
  expect(await screen.findByText('Photo evidence uploaded for "Inspect assigned ridge".'))
    .toBeInTheDocument();
  expect(await screen.findByText("1 item submitted")).toBeInTheDocument();
  expect(taskListRequests).toBe(2);
  expect(screen.queryByText("Private task for another staff member")).not.toBeInTheDocument();
});

test("Field Staff evidence upload validates files and GPS and reports API failures", async () => {
  setAuthenticatedRole(ROLES.FIELD_STAFF);
  window.history.pushState({}, "", "/field-operations");
  api.get.mockImplementation(url => url === "/field-tasks"
    ? Promise.resolve({
      data: {
        success: true,
        data: [{
          _id: "assigned-task",
          title: "Inspect assigned ridge",
          status: "assigned",
          assignedTo: { _id: "0123456789abcdef01234567" },
          evidence: []
        }]
      }
    })
    : Promise.resolve({ data: { success: true, data: [] } }));
  api.post.mockRejectedValue({
    response: { data: { message: "Evidence storage unavailable." } }
  });

  render(<App />);
  fireEvent.click(await screen.findByRole("button", {
    name: "Upload photo evidence for Inspect assigned ridge"
  }));
  const form = screen.getByLabelText("Photo evidence (JPEG or PNG)");
  fireEvent.change(form, {
    target: { files: [new File(["gif"], "photo.gif", { type: "image/gif" })] }
  });
  fireEvent.click(screen.getByRole("button", { name: "Submit evidence" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a JPEG or PNG image.");
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.change(form, {
    target: { files: [new File(["jpeg image"], "ridge.jpg", { type: "image/jpeg" })] }
  });
  fireEvent.change(screen.getByLabelText("Latitude (optional)"), {
    target: { value: "12.5" }
  });
  fireEvent.click(screen.getByRole("button", { name: "Submit evidence" }));
  expect(await screen.findByRole("alert"))
    .toHaveTextContent("Enter both latitude and longitude, or leave both empty.");
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("Longitude (optional)"), {
    target: { value: "77.6" }
  });
  fireEvent.click(screen.getByRole("button", { name: "Submit evidence" }));
  const uploadingButton = await screen.findByRole("button", { name: "Uploading…" });
  expect(uploadingButton).toBeDisabled();
  fireEvent.click(uploadingButton);
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole("alert")).toHaveTextContent("Evidence storage unavailable.");
  expect(screen.getByRole("button", { name: "Submit evidence" })).toBeEnabled();
});

test.each([ROLES.FOREST_OFFICER, ROLES.SUPER_ADMIN])(
  "%s does not see the Field Staff evidence upload control",
  async role => {
    setAuthenticatedRole(role);
    window.history.pushState({}, "", "/field-operations");
    api.get.mockImplementation(url => url === "/field-tasks"
      ? Promise.resolve({
        data: {
          success: true,
          data: [{
            _id: "assigned-task",
            title: "Inspect assigned ridge",
            status: "assigned",
            assignedTo: { _id: "0123456789abcdef01234567" },
            evidence: []
          }]
        }
      })
      : Promise.resolve({ data: { success: true, data: [] } }));

    render(<App />);

    expect(await screen.findByText("Inspect assigned ridge")).toBeInTheDocument();
    expect(screen.queryByRole("button", {
      name: "Upload photo evidence for Inspect assigned ridge"
    })).not.toBeInTheDocument();
  }
);

test("Field Staff dashboard ignores successful responses after unmount", async () => {
  setAuthenticatedRole(ROLES.FIELD_STAFF);
  const pendingRequests = {};
  const requestSignals = {};
  api.get.mockImplementation((url, config = {}) => {
    if (url === "/field-tasks" || url === "/notifications/history") {
      requestSignals[url] = config.signal;
      return new Promise(resolve => { pendingRequests[url] = resolve; });
    }
    return Promise.resolve({ data: { success: true, data: [] } });
  });

  const { unmount } = render(<App />);
  await waitFor(() => {
    expect(pendingRequests["/field-tasks"]).toBeDefined();
    expect(pendingRequests["/notifications/history"]).toBeDefined();
  });
  unmount();
  expect(requestSignals["/field-tasks"].aborted).toBe(true);
  expect(requestSignals["/notifications/history"].aborted).toBe(true);

  await act(async () => {
    pendingRequests["/field-tasks"]({
      data: {
        success: true,
        data: [{
          _id: "late-task",
          title: "Late response task",
          status: "assigned",
          assignedTo: "0123456789abcdef01234567"
        }]
      }
    });
    pendingRequests["/notifications/history"]({
      data: {
        success: true,
        data: [{
          _id: "late-notification",
          title: "Late response notification",
          recipient: "0123456789abcdef01234567"
        }]
      }
    });
  });
  expect(screen.queryByText("Late response task")).not.toBeInTheDocument();
  expect(screen.queryByText("Late response notification")).not.toBeInTheDocument();
});

test("Forest Officer dashboard loads assigned forests, operations and notifications", async () => {
  setAuthenticatedRole(ROLES.FOREST_OFFICER);
  const forestId = "111111111111111111111111";
  api.get.mockImplementation(url => {
    const responses = {
      "/field-tasks": {
        data: {
          success: true,
          data: [{
            _id: "task-1",
            title: "Inspect north boundary",
            status: "assigned",
            forestId: { _id: forestId }
          }]
        }
      },
      [`/gis/forests/${forestId}`]: {
        data: {
          success: true,
          data: {
            _id: forestId,
            name: "North Ridge",
            district: "North District",
            areaHectares: 240,
            healthStatus: "healthy"
          }
        }
      },
      "/gis/incidents": {
        data: {
          success: true,
          data: [{
            _id: "incident-1",
            category: "fire",
            locationName: "North Ridge",
            status: "investigating",
            severity: "high"
          }]
        }
      },
      "/ai/predictions": {
        data: {
          success: true,
          data: [{ _id: "prediction-1", detectionType: "wildlife" }]
        }
      },
      "/notifications/history": {
        data: {
          success: true,
          data: [{ _id: "notification-1", title: "Patrol update", message: "Review the north trail." }]
        }
      }
    };
    return Promise.resolve(responses[url] || { data: { success: true, data: [] } });
  });

  render(<App />);

  expect(await screen.findByRole("heading", { name: "Forest Officer dashboard", level: 1 })).toBeInTheDocument();
  expect(screen.getByText("North Ridge")).toBeInTheDocument();
  expect(screen.getByText("240 ha")).toBeInTheDocument();
  expect(screen.getByText("investigating")).toBeInTheDocument();
  expect(screen.getByText("wildlife")).toBeInTheDocument();
  expect(screen.getByText("Patrol update")).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith("/field-tasks", expect.objectContaining({
    params: expect.objectContaining({ assignedTo: "0123456789abcdef01234567" })
  }));
  expect(api.get).toHaveBeenCalledWith(`/gis/forests/${forestId}`, expect.any(Object));
  expect(api.get).toHaveBeenCalledWith("/gis/incidents", expect.any(Object));
  expect(api.get).toHaveBeenCalledWith("/ai/predictions", expect.any(Object));
  expect(api.get).toHaveBeenCalledWith("/notifications/history", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/gis/forests", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/audit-logs", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/admin/summary", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/admin/roles", expect.any(Object));
  ["/gis-map", "/forests", "/incidents", "/field-operations", "/legal"].forEach(path => {
    expect(screen.getAllByRole("link").some(link => link.getAttribute("href") === path)).toBe(true);
    expect(canAccessRoute(ROLES.FOREST_OFFICER, path)).toBe(true);
  });
  ["/users", "/admin", "/audit-logs"].forEach(path => {
    expect(screen.getAllByRole("link").some(link => link.getAttribute("href") === path)).toBe(false);
    expect(canAccessRoute(ROLES.FOREST_OFFICER, path)).toBe(false);
  });
});

test("Forest Officer dashboard shows loading and API error states", async () => {
  setAuthenticatedRole(ROLES.FOREST_OFFICER);
  let resolveTasks;
  api.get.mockImplementation(url => url === "/field-tasks"
    ? new Promise(resolve => { resolveTasks = resolve; })
    : Promise.resolve({ data: { success: true, data: [] } }));
  const view = render(<App />);

  expect(screen.getByRole("status")).toHaveTextContent("Loading Forest Officer dashboard");
  await act(async () => {
    resolveTasks({ data: { success: true, data: [] } });
  });
  expect(await screen.findByRole("heading", { name: "Forest Officer dashboard", level: 1 })).toBeInTheDocument();

  view.unmount();
  setAuthenticatedRole(ROLES.FOREST_OFFICER);
  api.get.mockImplementation(url => url === "/field-tasks"
    ? Promise.reject({ response: { data: { message: "Assigned tasks unavailable." } } })
    : Promise.resolve({ data: { success: true, data: [] } }));
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Assigned tasks unavailable.");
});

test("ignores stale successful dashboard responses after the role changes", async () => {
  setAuthenticatedRole(LEGACY_ROLES.ADMIN);
  const pendingResponses = {};
  const requestSignals = {};
  const requestCounts = {};
  const endpoints = ["/gis/forests", "/gis/incidents", "/ai/predictions", "/health/ai"];
  api.get.mockImplementation((url, config = {}) => {
    if (endpoints.includes(url)) {
      const requestNumber = requestCounts[url] || 0;
      requestCounts[url] = requestNumber + 1;
      const requestKey = `${url}-${requestNumber}`;
      requestSignals[requestKey] = config.signal;
      return new Promise(resolve => { pendingResponses[requestKey] = resolve; });
    }
    return Promise.resolve({ data: { data: [] } });
  });

  const { rerender } = render(<App />);
  await waitFor(() => {
    endpoints.forEach(endpoint => {
      expect(api.get.mock.calls.filter(([url]) => url === endpoint)).toHaveLength(1);
    });
  });

  setAuthenticatedRole(LEGACY_ROLES.ANALYST);
  rerender(<App />);
  await waitFor(() => {
    endpoints.forEach(endpoint => {
      expect(api.get.mock.calls.filter(([url]) => url === endpoint)).toHaveLength(2);
    });
  });
  expect(endpoints.every(endpoint => requestSignals[`${endpoint}-0`].aborted)).toBe(true);

  await act(async () => {
    pendingResponses["/gis/forests-1"]({ data: { data: [{ areaHectares: 10 }] } });
    pendingResponses["/gis/incidents-1"]({ data: { data: [{ category: "fresh incident" }] } });
    pendingResponses["/ai/predictions-1"]({ data: { data: [{ detectionType: "fresh prediction" }] } });
    pendingResponses["/health/ai-1"]({ data: { modelAvailable: true } });
  });

  expect(await screen.findByText("fresh incident")).toBeInTheDocument();
  await act(async () => {
    pendingResponses["/gis/forests-0"]({ data: { data: [{ areaHectares: 999 }] } });
    pendingResponses["/gis/incidents-0"]({ data: { data: [{ category: "stale incident" }] } });
    pendingResponses["/ai/predictions-0"]({ data: { data: [{ detectionType: "stale prediction" }] } });
    pendingResponses["/health/ai-0"]({ data: { modelAvailable: true } });
  });

  expect(screen.getByText("fresh incident")).toBeInTheDocument();
  expect(screen.queryByText("stale incident")).not.toBeInTheDocument();
  expect(screen.queryByText("stale prediction")).not.toBeInTheDocument();
});

test("shows Super Admin administration loading state while summary is pending", async () => {
  setAuthenticatedRole(ROLES.SUPER_ADMIN);
  let resolveSummary;
  api.get.mockImplementation(url => url === "/admin/summary"
    ? new Promise(resolve => { resolveSummary = resolve; })
    : Promise.resolve({ data: { data: [] } }));
  render(<App />);

  expect(screen.getAllByRole("status").some(status =>
    status.textContent.includes("Loading administration dashboard")
  )).toBe(true);
  await act(async () => {
    resolveSummary({ data: { data: { users: {}, recentActivity: [] } } });
  });
  expect(await screen.findByRole("heading", { name: "Administration", level: 1 })).toBeInTheDocument();
});

test.each([
  [ROLES.FIELD_STAFF, ["/ai-analysis", "/gis-map", "/incidents", "/predictions", "/ai-history", "/users", "/admin", "/audit-logs"]],
  [ROLES.PUBLIC_USER, ["/ai-analysis", "/gis-map", "/incidents", "/predictions", "/ai-history", "/users", "/admin", "/audit-logs"]]
])("%s dashboard hides links to routes it cannot open", async (role, deniedPaths) => {
  setAuthenticatedRole(role);
  render(<App />);
  const dashboardHeading = role === ROLES.FIELD_STAFF
    ? "Field Staff dashboard"
    : "Public User dashboard";
  await screen.findByRole("heading", { name: dashboardHeading, level: 1 });

  const hrefs = screen.getAllByRole("link").map(link => link.getAttribute("href"));
  deniedPaths.forEach(path => expect(hrefs).not.toContain(path));
});

test("legacy admin administration route does not request Super Admin summaries", async () => {
  window.history.pushState({}, "", "/admin");
  render(<App />);

  expect(await screen.findByRole("heading", { name: "Administration", level: 1 })).toBeInTheDocument();
  expect(api.get).not.toHaveBeenCalledWith("/admin/summary", expect.any(Object));
  expect(api.get).not.toHaveBeenCalledWith("/admin/roles", expect.any(Object));
});

test("shows a connection warning instead of displaying invented dashboard values", async () => {
  api.get.mockRejectedValueOnce(new Error("API unavailable"));

  render(<App />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Live data unavailable");
  expect(screen.queryByText("Forest areas")).not.toBeInTheDocument();
});

test("keeps forest metrics visible when administration data is unavailable", async () => {
  setAuthenticatedRole(ROLES.SUPER_ADMIN);
  api.get.mockImplementation(url => url === "/admin/summary"
    ? Promise.reject({ response: { data: { message: "Audit service unavailable." } } })
    : Promise.resolve({ data: { data: [] } }));
  render(<App />);
  expect(await screen.findByRole("heading", { name: "Forest intelligence", level: 1 })).toBeInTheDocument();
  expect(screen.getByText("Forest areas", { exact: true })).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Audit service unavailable.");
});

test.each([
  ["/dashboard", "Forest intelligence"],
  ["/forests", "Forest monitoring"],
  ["/gis-map", "Forest monitoring map"],
  ["/ai-analysis", "AI Intelligence"],
  ["/incidents", "Incident management"],
  ["/predictions", "AI predictions"],
  ["/analytics", "Forest analytics"],
  ["/reports", "Reports"],
  ["/ai-history", "AI analysis history"],
  ["/users", "User management"],
  ["/settings", "Settings"],
  ["/notifications", "Notifications"],
  ["/field-operations", "Field Operations"],
  ["/admin", "Administration"],
  ["/audit-logs", "Audit logs"]
])("renders the %s route", async (path, heading) => {
  window.history.pushState({}, "", path);
  render(<App />);
  expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeInTheDocument();
});

test("redirects protected pages to login when the session is missing", async () => {
  sessionStorage.clear();
  window.history.pushState({}, "", "/dashboard");
  render(<App />);
  expect(await screen.findByRole("heading", { name: "EcoTrack AI" })).toBeInTheDocument();
  expect(screen.getByLabelText("Email Address")).toBeRequired();
});

test("renders public Forest Officer registration", async () => {
  sessionStorage.clear();
  window.history.pushState({}, "", "/register");
  render(<App />);
  expect(await screen.findByRole("heading", { name: "Join EcoTrack AI" })).toBeInTheDocument();
  expect(screen.getByText("New accounts receive the least-privileged Forest Officer role.")).toBeInTheDocument();
});

test("registration submits to the backend and returns to sign in", async () => {
  sessionStorage.clear();
  window.history.pushState({}, "", "/register");
  api.post.mockResolvedValue({ data: { success: true } });
  render(<App />);
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Forest Officer" } });
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "officer@example.org" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "valid-password-123" } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "valid-password-123" } });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByRole("heading", { name: "EcoTrack AI" })).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith("/auth/register", {
    name: "Forest Officer",
    email: "officer@example.org",
    password: "valid-password-123"
  });
  expect(await screen.findByRole("status")).toHaveTextContent("Registration successful.");
});

test("prevents non-admin users from opening user management directly", async () => {
  sessionStorage.setItem("ecotrackUser", JSON.stringify({
    id: "0123456789abcdef01234567",
    name: "Forest Officer",
    email: "officer@example.org",
    role: "forest_officer",
    isActive: true
  }));
  window.history.pushState({}, "", "/users");
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Access restricted");
  expect(screen.queryByRole("heading", { name: "User management", level: 1 })).not.toBeInTheDocument();
});

test("user creation offers all primary roles and does not default to a legacy role", async () => {
  setAuthenticatedRole(ROLES.SUPER_ADMIN);
  api.get.mockResolvedValue({ data: { data: [] } });
  window.history.pushState({}, "", "/users");
  render(<App />);

  expect(await screen.findByRole("heading", { name: "User management", level: 1 })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Add user/ }));

  const roleSelect = screen.getByLabelText("Role");
  expect(roleSelect).toHaveValue("");
  expect(Array.from(roleSelect.options).map(option => [option.value, option.textContent])).toEqual([
    ["", "Select a role"],
    ["super_admin", "Super Admin"],
    ["forest_officer", "Forest Officer"],
    ["field_staff", "Field Staff / Forest Ranger"],
    ["public_user", "Public User"]
  ]);
});

test("legacy admin cannot choose the Super Admin role in user management", async () => {
  setAuthenticatedRole(LEGACY_ROLES.ADMIN);
  api.get.mockResolvedValue({ data: { data: [] } });
  window.history.pushState({}, "", "/users");
  render(<App />);

  expect(await screen.findByRole("heading", { name: "User management", level: 1 })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Add user/ }));

  const roleSelect = screen.getByLabelText("Role");
  expect(Array.from(roleSelect.options).map(option => option.value)).not.toContain("super_admin");
  expect(Array.from(roleSelect.options).map(option => option.value)).toEqual([
    "",
    "forest_officer",
    "field_staff",
    "public_user"
  ]);
});

test("editing a legacy user preserves its role unless explicitly changed", async () => {
  setAuthenticatedRole(ROLES.SUPER_ADMIN);
  api.get.mockResolvedValue({
    data: {
      data: [{
        id: "legacy-viewer",
        name: "Legacy Viewer",
        email: "legacy-viewer@example.org",
        role: "viewer",
        isActive: true
      }]
    }
  });
  window.history.pushState({}, "", "/users");
  render(<App />);

  fireEvent.click(await screen.findByRole("button", { name: "Edit Legacy Viewer" }));
  const roleSelect = screen.getByLabelText("Role");
  expect(roleSelect).toHaveValue("viewer");
  expect(screen.getByRole("option", { name: "Viewer (legacy; keep current)" })).toBeInTheDocument();

  api.patch.mockResolvedValue({ data: { data: { id: "legacy-viewer", role: "viewer" } } });
  fireEvent.click(screen.getByRole("button", { name: "Save user" }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/users/legacy-viewer", {
    name: "Legacy Viewer",
    email: "legacy-viewer@example.org",
    role: "viewer",
    isActive: true
  }));
});

test.each([
  [ROLES.SUPER_ADMIN, "/admin", "Administration"],
  [ROLES.FOREST_OFFICER, "/forests", "Forest monitoring"],
  [ROLES.FOREST_OFFICER, "/gis-map", "Forest monitoring map"],
  [ROLES.FOREST_OFFICER, "/incidents", "Incident management"],
  [ROLES.FOREST_OFFICER, "/reports", "Reports"],
  [ROLES.FOREST_OFFICER, "/analytics", "Forest analytics"],
  [ROLES.FOREST_OFFICER, "/field-operations", "Field Operations"],
  [ROLES.FIELD_STAFF, "/dashboard", "Field Staff dashboard"],
  [ROLES.FIELD_STAFF, "/field-operations", "Field Operations"],
  [ROLES.PUBLIC_USER, "/dashboard", "Public User dashboard"],
  [ROLES.PUBLIC_USER, "/complaints/new", "Report a complaint"]
])("%s can open its authorized route %s", async (role, path, heading) => {
  setAuthenticatedRole(role);
  window.history.pushState({}, "", path);

  render(<App />);

  expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeInTheDocument();
  expect(screen.queryByText("Your account does not have permission to open this page.")).not.toBeInTheDocument();
});

test.each([
  [ROLES.FIELD_STAFF, "/users"],
  [ROLES.FIELD_STAFF, "/forests"],
  [ROLES.FIELD_STAFF, "/incidents"],
  [ROLES.FIELD_STAFF, "/analytics"],
  [ROLES.FIELD_STAFF, "/reports"],
  [ROLES.FIELD_STAFF, "/admin"],
  [ROLES.SUPER_ADMIN, "/complaints/new"],
  [ROLES.FOREST_OFFICER, "/complaints/new"],
  [ROLES.FIELD_STAFF, "/complaints/new"],
  [LEGACY_ROLES.ADMIN, "/complaints/new"],
  [LEGACY_ROLES.ANALYST, "/complaints/new"],
  [LEGACY_ROLES.VIEWER, "/complaints/new"],
  [ROLES.PUBLIC_USER, "/forests"],
  [ROLES.PUBLIC_USER, "/gis-map"],
  [ROLES.PUBLIC_USER, "/incidents"],
  [ROLES.PUBLIC_USER, "/ai-analysis"],
  [ROLES.PUBLIC_USER, "/analytics"],
  [ROLES.PUBLIC_USER, "/reports"],
  [ROLES.PUBLIC_USER, "/users"],
  [ROLES.PUBLIC_USER, "/field-operations"],
  [ROLES.PUBLIC_USER, "/legal"],
  [ROLES.PUBLIC_USER, "/admin"],
  [ROLES.PUBLIC_USER, "/audit-logs"]
])("%s is denied access to %s", async (role, path) => {
  setAuthenticatedRole(role);
  window.history.pushState({}, "", path);

  render(<App />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Access restricted");
  expect(screen.getByRole("alert")).toHaveTextContent("backend APIs must enforce authorization independently");
});

test("denies authenticated users when a route has no role policy", () => {
  setAuthenticatedRole(ROLES.SUPER_ADMIN);
  const missingRoles = ROUTE_ROLES["/unmapped"];

  render(
    <MemoryRouter
      initialEntries={["/unmapped"]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route
          path="/unmapped"
          element={
            <ProtectedRoute roles={missingRoles}>
              <p>Unmapped protected content</p>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );

  expect(screen.getByRole("alert")).toHaveTextContent("Access restricted");
  expect(screen.queryByText("Unmapped protected content")).not.toBeInTheDocument();
});

test.each([
  ["/users", "User management"],
  ["/admin", "Administration"],
  ["/audit-logs", "Audit logs"],
  ["/forests", "Forest monitoring"],
  ["/field-operations", "Field Operations"],
  ["/incidents", "Incident management"],
  ["/ai-analysis", "AI Intelligence"],
  ["/analytics", "Forest analytics"],
  ["/reports", "Reports"]
])("super_admin can open the admin route %s", async (path, heading) => {
  setAuthenticatedRole(ROLES.SUPER_ADMIN);
  window.history.pushState({}, "", path);

  render(<App />);

  expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeInTheDocument();
});

test.each([
  [
    ROLES.SUPER_ADMIN,
    [
      "Overview",
      "Forest Monitoring",
      "GIS Map",
      "AI Image Analysis",
      "Incident Management",
      "AI Predictions",
      "Analytics",
      "Reports",
      "AI History",
      "User Management",
      "Settings",
      "Notifications",
      "Field Operations",
      "Legal & Compliance",
      "Administration",
      "Audit Logs"
    ],
    ["Report Complaint"]
  ],
  [
    ROLES.FOREST_OFFICER,
    [
      "Overview",
      "Forest Monitoring",
      "GIS Map",
      "AI Image Analysis",
      "Incident Management",
      "AI Predictions",
      "Analytics",
      "Reports",
      "AI History",
      "Settings",
      "Notifications",
      "Field Operations",
      "Legal & Compliance"
    ],
    ["User Management", "Administration", "Audit Logs", "Report Complaint"]
  ],
  [
    ROLES.FIELD_STAFF,
    ["Overview", "Notifications", "Field Operations"],
    [
      "Forest Monitoring",
      "GIS Map",
      "AI Image Analysis",
      "Incident Management",
      "AI Predictions",
      "Analytics",
      "Reports",
      "AI History",
      "User Management",
      "Settings",
      "Legal & Compliance",
      "Administration",
      "Audit Logs",
      "Report Complaint"
    ]
  ],
  [
    ROLES.PUBLIC_USER,
    ["Overview", "Notifications", "Report Complaint"],
    [
      "Forest Monitoring",
      "GIS Map",
      "AI Image Analysis",
      "Incident Management",
      "AI Predictions",
      "Analytics",
      "Reports",
      "AI History",
      "User Management",
      "Settings",
      "Field Operations",
      "Legal & Compliance",
      "Administration",
      "Audit Logs"
    ]
  ]
])("%s sees only menus allowed by its route permissions", (role, visibleMenus, hiddenMenus) => {
  setAuthenticatedRole(role);

  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Sidebar onNavigate={() => {}} />
    </MemoryRouter>
  );

  visibleMenus.forEach(name => {
    expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });
  hiddenMenus.forEach(name => {
    expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
  });
});

test("supports password visibility toggling", () => {
  sessionStorage.clear();
  window.history.pushState({}, "", "/login");
  render(<App />);
  const password = screen.getByLabelText("Password");
  expect(password).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");
});

test("logs in with API-provided session and redirects to dashboard", async () => {
  sessionStorage.clear();
  window.history.pushState({}, "", "/login");
  api.post.mockResolvedValue({
    data: {
      data: {
        token: "verified-test-token",
        user: { id: "0123456789abcdef01234567", name: "Admin", email: "admin@example.org", role: "admin" }
      }
    }
  });
  render(<App />);
  fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: "admin@example.org" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "safe-test-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
  expect(await screen.findByRole("heading", { name: "Forest intelligence", level: 1 })).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith("/auth/login", {
    email: "admin@example.org",
    password: "safe-test-password"
  });
});

test.each([
  [ROLES.SUPER_ADMIN, "Administration"],
  [ROLES.FOREST_OFFICER, "Forest Officer dashboard"],
  [ROLES.FIELD_STAFF, "Field Staff dashboard"],
  [ROLES.PUBLIC_USER, "Public User dashboard"]
])("%s login opens its role-specific dashboard", async (role, heading) => {
  sessionStorage.clear();
  window.history.pushState({}, "", "/login");
  api.post.mockResolvedValue({
    data: {
      data: {
        token: "verified-test-token",
        user: {
          id: "0123456789abcdef01234567",
          name: "Role Test User",
          email: "role@example.org",
          role,
          isActive: true
        }
      }
    }
  });
  api.get.mockImplementation(url => Promise.resolve({
    data: {
      data: url === "/auth/me"
        ? {
          id: "0123456789abcdef01234567",
          name: "Role Test User",
          email: "role@example.org",
          role,
          isActive: true
        }
        : []
    }
  }));

  render(<App />);
  fireEvent.change(screen.getByLabelText("Email Address"), {
    target: { value: "role@example.org" }
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "safe-test-password" }
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

  expect(await screen.findByRole("heading", { name: heading, level: 1 }))
    .toBeInTheDocument();
});

test("shows invalid credentials returned by the authentication API", async () => {
  sessionStorage.clear();
  window.history.pushState({}, "", "/login");
  api.post.mockRejectedValue({
    response: { data: { message: "Email or password is incorrect." } }
  });
  render(<App />);
  fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: "admin@example.org" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
});

test("keeps first-administrator setup credentials off the login page", () => {
  sessionStorage.clear();
  window.history.pushState({}, "", "/login");
  render(<App />);
  expect(screen.queryByRole("button", { name: /Set up the first administrator/ })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("One-Time Administrator Setup Key")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
});

test("logout clears the browser authentication session", async () => {
  api.post.mockResolvedValue({ data: { success: true } });
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("heading", { name: "EcoTrack AI" })).toBeInTheDocument();
  expect(sessionStorage.getItem("ecotrackToken")).toBeNull();
  expect(api.post).toHaveBeenCalledWith("/auth/logout");
});
