
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

// ===============================
// ROUTES
// ===============================

const gisRoutes = require("./src/routes/gis");
const aiRoutes = require("./src/routes/ai");
const authRoutes = require("./src/routes/auth");
const usersRoutes = require("./src/routes/users");
const reportsRoutes = require("./src/routes/reports");
const notificationsRoutes = require("./src/routes/notifications");
const auditLogsRoutes = require("./src/routes/auditLogs");
const fieldTasksRoutes = require("./src/routes/fieldTasks");
const analyticsRoutes = require("./src/routes/analytics");
const adminRoutes = require("./src/routes/admin");

// Team Member 3 - Legal & Compliance
const legalRoutes = require("./src/routes/legal");

const {
  migrateLegacyPredictions
} = require("./src/services/legacyPredictionMigration");
const {
  initializeUserManagementLock
} = require("./src/services/userManagementTransaction");

// ===============================
// MIDDLEWARE
// ===============================

const {
  requireAuth,
  requireRole
} = require("./src/middleware/auth");

const errorHandler = require("./src/middleware/errorHandler");

const app = express();

app.disable("x-powered-by");

const PORT = Number(process.env.PORT) || 5000;

// ===============================
// BASIC CONFIGURATION
// ===============================

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// ===============================
// CORS CONFIGURATION
// ===============================

const allowedOrigins = new Set(
  (process.env.CLIENT_URL || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean)
);

if (process.env.NODE_ENV !== "production") {
  [
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:3050",
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:5175"
  ].forEach(origin => allowedOrigins.add(origin));
}

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }

    return callback(new Error("Origin is not allowed by CORS."));
  },
  credentials: true,
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "X-Bootstrap-Key"
  ],
  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS"
  ]
}));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// ===============================
// DATABASE CHECK MIDDLEWARE
// ===============================

function requireDatabase(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: "MongoDB is not connected. Please check database connection."
    });
  }

  return next();
}

// ===============================
// API ROUTES
// ===============================

app.use("/api/auth", requireDatabase, authRoutes);
app.use("/api/users", requireDatabase, usersRoutes);

app.use("/api/gis", requireDatabase, gisRoutes);
app.use("/api/ai", requireDatabase, aiRoutes);

app.use("/api/reports", requireDatabase, reportsRoutes);
app.use("/api/notifications", requireDatabase, notificationsRoutes);
app.use("/api/audit-logs", requireDatabase, auditLogsRoutes);

app.use("/api/field-tasks", requireDatabase, fieldTasksRoutes);
app.use("/api/analytics", requireDatabase, analyticsRoutes);
app.use("/api/admin", requireDatabase, adminRoutes);

// Team Member 3 - Legal & Compliance API
app.use("/api/legal", requireDatabase, legalRoutes);

// ===============================
// BACKEND HEALTH CHECK
// ===============================

app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;

  return res.status(connected ? 200 : 503).json({
    success: connected,
    server: "running",
    database: connected ? "connected" : "disconnected",
    databaseName: connected ? mongoose.connection.name : null
  });
});

// ===============================
// PYTHON AI SERVICE HEALTH
// ===============================

app.get("/api/health/ai", async (req, res) => {
  const serviceUrl = (
    process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"
  ).replace(/\/+$/, "");

  let response;

  try {
    response = await fetch(`${serviceUrl}/health`, {
      signal: AbortSignal.timeout(5000)
    });
  } catch (error) {
    const code = error?.cause?.code || error?.code;

    const timedOut =
      error?.name === "TimeoutError" ||
      error?.name === "AbortError";

    const message = timedOut
      ? "Python AI service health check timed out."
      : code === "ECONNREFUSED"
        ? "Cannot connect to Python AI service. Confirm it is running on port 8000."
        : "Python AI service health check failed.";

    console.error("Python AI health check failed:", {
      name: error?.name,
      code,
      message: error?.message
    });

    return res.status(503).json({
      success: false,
      service: "unavailable",
      modelAvailable: false,
      mode: "unavailable",
      message
    });
  }

  let data;

  try {
    data = await response.json();
  } catch (error) {
    console.error("Python AI health endpoint returned invalid JSON:", {
      status: response.status,
      message: error.message
    });

    return res.status(502).json({
      success: false,
      service: "unavailable",
      modelAvailable: false,
      mode: "unavailable",
      message: "Python AI service returned an invalid health response."
    });
  }

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    typeof data.model_loaded !== "boolean"
  ) {
    console.error("Python AI health endpoint returned an invalid payload:", {
      status: response.status
    });

    return res.status(502).json({
      success: false,
      service: "unavailable",
      modelAvailable: false,
      mode: "unavailable",
      message: "Python AI service returned an invalid health response."
    });
  }

  const available =
    response.ok && data.model_loaded === true;

  const mode =
    data.mode || (available ? "inference" : "development");

  return res.json({
    success: available,
    service: available ? "available" : "unavailable",
    modelAvailable: available,
    modelName: data.model_name || null,
    modelProfile: data.model_profile || null,
    mode,
    message: data.message || (
      available
        ? "AI service is ready."
        : "Development mode: trained YOLO model weights are unavailable."
    )
  });
});

// ===============================
// ROOT ROUTE
// ===============================

app.get("/", (req, res) => {
  return res.json({
    success: true,
    message: "EcoTrack AI Backend Running",
    version: "1.0.0"
  });
});

// ===============================
// MONGODB ADMIN TEST
// ===============================

app.get(
  "/api/db-test",
  requireDatabase,
  requireAuth,
  requireRole("admin"),
  async (req, res, next) => {
    try {
      const result = await mongoose.connection.db.admin().ping();

      return res.json({
        success: true,
        message: "MongoDB Connected Successfully",
        databaseName: mongoose.connection.name,
        ping: result.ok === 1
      });
    } catch (error) {
      return next(error);
    }
  }
);

// ===============================
// 404 HANDLER
// ===============================

app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: "API route not found.",
    path: req.originalUrl
  });
});

// ===============================
// GLOBAL ERROR HANDLER
// ===============================

app.use(errorHandler);

// ===============================
// START SERVER
// ===============================

async function startServer() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error("MONGODB_URI is missing in backend/.env");
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000
  });

  await initializeUserManagementLock(mongoose.connection.db);

  console.log("MongoDB Connected Successfully!");
  console.log("Database:", mongoose.connection.name);

  const migratedPredictions =
    await migrateLegacyPredictions(mongoose.connection.db);

  if (migratedPredictions) {
    console.log(
      `Migrated ${migratedPredictions} legacy prediction record(s) to ai_predictions.`
    );
  }

  // Initialize indexes for registered models
  const models = Object.values(mongoose.models);

  await Promise.all(
    models.map(model => model.createIndexes())
  );

  console.log("MongoDB indexes initialized.");

  const server = app.listen(PORT, () => {
    console.log(`Backend running on port ${PORT}`);
    console.log(`API: http://localhost:${PORT}`);
    console.log(`Health: http://localhost:${PORT}/api/health`);
    console.log(`Legal API: http://localhost:${PORT}/api/legal`);
  });

  return server;
}

// ===============================
// APPLICATION START
// ===============================

if (require.main === module) {
  startServer().catch(error => {
    console.error("Backend startup failed:", error.message);
    process.exit(1);
  });
}

module.exports = {
  app,
  startServer
};
