const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const AIAnalysis = require("../src/models/AIAnalysis");
const AuditLog = require("../src/models/AuditLog");
const Prediction = require("../src/models/Prediction");
const Notification = require("../src/models/Notification");
const Report = require("../src/models/Report");
const FieldTask = require("../src/models/FieldTask");
const User = require("../src/models/User");
const { migrateLegacyPredictions } = require("../src/services/legacyPredictionMigration");

const userId = new mongoose.Types.ObjectId();

test("AI analysis schema requires model provenance and validates confidence", async () => {
  const forestId = new mongoose.Types.ObjectId();
  const incidentId = new mongoose.Types.ObjectId();
  const valid = new AIAnalysis({
    detectionType: "person",
    detectedObjects: [{ name: "person", confidence: 0.87 }],
    modelName: "yolo26n.pt",
    modelProfile: "generic",
    analysisStatus: "completed",
    submittedBy: userId,
    forestId,
    incidentId,
    imageName: "8.jpg",
    imageType: "image/jpeg",
    imageSize: 72044,
    latitude: 47.6,
    longitude: -122.3
  });
  await valid.validate();
  assert.equal(valid.modelProfile, "generic");
  assert.equal(valid.imageName, "8.jpg");
  assert.equal(valid.imageSize, 72044);
  assert.equal(String(valid.forestId), String(forestId));
  assert.equal(String(valid.incidentId), String(incidentId));

  const invalid = new AIAnalysis({
    detectionType: "fire",
    modelName: "YOLO",
    analysisStatus: "completed",
    confidence: 1.1,
    submittedBy: userId
  });
  await assert.rejects(invalid.validate(), error => {
    assert.ok(error.errors.confidence);
    return true;
  });
});

test("reports reject unsupported types and keep database export metadata", async () => {
  const report = new Report({
    title: "Forest report",
    reportType: "forests",
    format: "csv",
    recordCount: 0,
    createdBy: userId
  });
  await report.validate();
  assert.equal(report.status, "prepared");

  const invalid = new Report({
    title: "Unsupported",
    reportType: "users",
    format: "csv",
    recordCount: 0,
    createdBy: userId
  });
  await assert.rejects(invalid.validate(), error => {
    assert.ok(error.errors.reportType);
    return true;
  });
});

test("notifications validate recipient, type, and severity", async () => {
  const notification = new Notification({
    recipient: userId,
    type: "incident.high_risk",
    title: "High-risk alert",
    message: "A forest incident was reported.",
    severity: "critical"
  });
  await notification.validate();
  assert.equal(notification.isRead, false);

  const invalid = new Notification({
    recipient: userId,
    type: "unknown",
    title: "Alert",
    message: "Message",
    severity: "extreme"
  });
  await assert.rejects(invalid.validate(), error => {
    assert.ok(error.errors.type);
    assert.ok(error.errors.severity);
    return true;
  });
});

test("persistent models declare timestamped schemas and lookup indexes", () => {
  for (const model of [AIAnalysis, AuditLog, Prediction, Notification, Report]) {
    assert.equal(model.schema.options.timestamps, true);
    assert.ok(model.schema.indexes().length > 0);
  }
});

test("field task evidence stores bounded image metadata and GPS coordinates", async () => {
  const task = new FieldTask({
    title: "Inspect north ridge",
    description: "Check reported fire damage.",
    incidentId: new mongoose.Types.ObjectId(),
    assignedBy: userId,
    evidence: [{
      fileId: new mongoose.Types.ObjectId(),
      filename: "site-photo.jpg",
      contentType: "image/jpeg",
      size: 1024,
      notes: "Fresh tracks",
      latitude: 12.5,
      longitude: 77.6,
      uploadedBy: userId
    }]
  });
  await task.validate();
  assert.equal(task.evidence[0].filename, "site-photo.jpg");
  assert.equal(task.evidence[0].latitude, 12.5);

  task.evidence[0].contentType = "text/html";
  await assert.rejects(task.validate(), error => {
    assert.ok(error.errors["evidence.0.contentType"]);
    return true;
  });
});

test("all four target roles are accepted by the User model", async () => {
  for (const role of [
    "super_admin",
    "forest_officer",
    "field_staff",
    "public_user"
  ]) {
    const user = new User({
      name: "Role Test User",
      email: `${role}@example.org`,
      passwordHash: "bcrypt-sha256:$2b$12$hash",
      role
    });
    await user.validate();
    assert.equal(user.role, role);
  }
});

test("User role is required and does not default to legacy viewer", async () => {
  const user = new User({
    name: "Role Required User",
    email: "role-required@example.org",
    passwordHash: "bcrypt-sha256:$2b$12$hash"
  });

  await assert.rejects(user.validate(), error => {
    assert.ok(error.errors.role);
    return true;
  });
  assert.equal(user.role, undefined);
});

test("legacy roles remain accepted during the compatibility period", async () => {
  for (const role of ["admin", "analyst", "viewer"]) {
    const user = new User({
      name: "Legacy Role Test User",
      email: `${role}@example.org`,
      passwordHash: "bcrypt-sha256:$2b$12$hash",
      role
    });
    await user.validate();
    assert.equal(user.role, role);
  }
});

test("AI predictions use the requested collection and validate coordinates", async () => {
  assert.equal(Prediction.collection.collectionName, "ai_predictions");
  const analysisId = new mongoose.Types.ObjectId();
  const validPrediction = new Prediction({
    detectionType: "person",
    detectedObjects: [{ name: "person", confidence: 0.87 }],
    modelName: "yolo26n.pt",
    modelProfile: "generic",
    analysisStatus: "completed",
    submittedBy: userId,
    analysisId,
    imageName: "8.jpg",
    imageType: "image/jpeg",
    imageSize: 72044,
    latitude: 47.6,
    longitude: -122.3
  });
  await validPrediction.validate();
  assert.equal(validPrediction.modelProfile, "generic");
  assert.equal(validPrediction.imageName, "8.jpg");
  assert.equal(validPrediction.imageSize, 72044);
  assert.equal(String(validPrediction.analysisId), String(analysisId));

  const invalidPrediction = new Prediction({
    detectionType: "fire",
    modelName: "YOLO",
    analysisStatus: "completed",
    submittedBy: userId,
    latitude: 91,
    longitude: 25
  });
  await assert.rejects(invalidPrediction.validate(), error => {
    assert.ok(error.errors.latitude);
    return true;
  });
});

test("legacy prediction migration copies records without replacing existing destination documents", async () => {
  const documents = [
    { _id: new mongoose.Types.ObjectId(), detectionType: "fire" },
    { _id: new mongoose.Types.ObjectId(), detectionType: "wildlife" }
  ];
  let operations = [];
  const source = {
    find: () => ({
      batchSize() { return this; },
      async *[Symbol.asyncIterator]() {
        yield* documents;
      }
    })
  };
  const destination = {
    bulkWrite: async writes => {
      operations = operations.concat(writes);
      return { upsertedCount: writes.length };
    }
  };
  const db = {
    listCollections: () => ({ toArray: async () => [{ name: "predictions" }] }),
    collection: name => name === "predictions" ? source : destination
  };

  const migrated = await migrateLegacyPredictions(db);
  assert.equal(migrated, 2);
  assert.equal(operations.length, 2);
  assert.ok(operations.every(operation => operation.updateOne.update.$setOnInsert));
});
