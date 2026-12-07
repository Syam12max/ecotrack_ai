const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const { Readable, Writable } = require("node:stream");
const mongoose = require("mongoose");

const USER_ID = new mongoose.Types.ObjectId().toString();
const OTHER_USER_ID = new mongoose.Types.ObjectId().toString();
const TASK_ID = new mongoose.Types.ObjectId().toString();
const INCIDENT_ID = new mongoose.Types.ObjectId().toString();
const EVIDENCE_FILE_ID = new mongoose.Types.ObjectId();
let task;
let taskListFilter;
let assigneeListFilter;
let assigneeQuery;
let activeAssigneeFound;
let createdTask;
let server;
let baseUrl;
let storedImage;

const authPath = require.resolve("../src/middleware/auth");
const originalAuth = require(authPath);
require.cache[authPath].exports = {
  ...originalAuth,
  requireAuth: (req, res, next) => {
    const role = req.get("x-test-role");
    if (!role) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }
    req.authUser = {
      _id: req.get("x-test-user") || USER_ID,
      role
    };
    return next();
  }
};

function queryResult(value) {
  return {
    populate() { return this; },
    sort() { return this; },
    limit() { return this; },
    lean: async () => value,
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    }
  };
}

const fieldTaskPath = require.resolve("../src/models/FieldTask");
require(fieldTaskPath);
require.cache[fieldTaskPath].exports = {
  find: filter => {
    taskListFilter = filter;
    return queryResult([]);
  },
  findOne: filter => {
    const accessible = task &&
      String(filter._id) === TASK_ID &&
      (!filter.assignedTo || String(filter.assignedTo) === String(task.assignedTo));
    return queryResult(accessible ? task : null);
  },
  findById: async () => task,
  create: async value => {
    createdTask = { ...value, _id: TASK_ID };
    return createdTask;
  }
};

const incidentPath = require.resolve("../src/models/Incident");
require(incidentPath);
require.cache[incidentPath].exports = {
  find: () => queryResult([]),
  findById: () => ({
    select: async () => ({ _id: INCIDENT_ID, forestId: null })
  })
};

const forestPath = require.resolve("../src/models/Forest");
require(forestPath);
require.cache[forestPath].exports = { exists: async () => true };

const userPath = require.resolve("../src/models/User");
require(userPath);
require.cache[userPath].exports = {
  find: filter => {
    assigneeListFilter = filter;
    return {
      select() { return this; },
      sort() { return this; },
      lean: async () => []
    };
  },
  findOne: filter => {
    assigneeQuery = filter;
    return {
      select: async () => activeAssigneeFound ? { _id: filter._id } : null
    };
  }
};

const notificationPath = require.resolve("../src/models/Notification");
require(notificationPath);
require.cache[notificationPath].exports = { create: async () => ({}) };

const auditModelPath = require.resolve("../src/models/AuditLog");
require(auditModelPath);
require.cache[auditModelPath].exports = {
  find: () => ({
    sort() { return this; },
    limit() { return this; },
    lean: async () => []
  })
};

const auditServicePath = require.resolve("../src/services/auditLogService");
require(auditServicePath);
require.cache[auditServicePath].exports = { recordAuditLog: async () => null };

class MockGridFSBucket {
  constructor() {}

  openUploadStream(filename, options) {
    const chunks = [];
    const stream = new Writable({
      write(chunk, encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      }
    });
    stream.id = EVIDENCE_FILE_ID;
    stream.once("finish", () => {
      storedImage = {
        filename,
        metadata: options.metadata,
        buffer: Buffer.concat(chunks)
      };
    });
    return stream;
  }

  find() {
    return { next: async () => storedImage ? { _id: EVIDENCE_FILE_ID } : null };
  }

  openDownloadStream() {
    return Readable.from([storedImage.buffer]);
  }

  async delete() {
    storedImage = null;
  }
}

const gridFSDriver = mongoose.mongo;
const originalGridFSBucketDescriptor = Object.getOwnPropertyDescriptor(
  gridFSDriver,
  "GridFSBucket"
);
const originalReadyState = mongoose.connection.readyState;
const originalConnectionDb = mongoose.connection.db;
Object.defineProperty(gridFSDriver, "GridFSBucket", {
  configurable: true,
  writable: true,
  value: MockGridFSBucket
});

const fieldTaskRoutes = require("../src/routes/fieldTasks");

test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/field-tasks", fieldTaskRoutes);
  app.use((error, req, res, next) => {
    res.status(500).json({ success: false, message: error.message });
  });
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/field-tasks`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  mongoose.connection.readyState = originalReadyState;
  mongoose.connection.db = originalConnectionDb;
  Object.defineProperty(gridFSDriver, "GridFSBucket", originalGridFSBucketDescriptor);
});

test.beforeEach(() => {
  taskListFilter = null;
  assigneeListFilter = null;
  assigneeQuery = null;
  activeAssigneeFound = true;
  createdTask = null;
  storedImage = null;
});

async function request(path, role, options = {}, userId = USER_ID) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body && !options.headers?.["Content-Type"]
        ? { "Content-Type": "application/json" }
        : {}),
      "x-test-role": role,
      "x-test-user": userId,
      ...options.headers
    }
  });
}

function multipartEvidence(imageBytes, contentType = "image/jpeg") {
  const boundary = "EcoTrackFieldEvidenceBoundary";
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="site-photo.jpg"\r\nContent-Type: ${contentType}\r\n\r\n`
    ),
    imageBytes,
    Buffer.from(
      `\r\n--${boundary}\r\nContent-Disposition: form-data; name="notes"\r\n\r\nFresh tracks\r\n--${boundary}\r\nContent-Disposition: form-data; name="latitude"\r\n\r\n12.5\r\n--${boundary}\r\nContent-Disposition: form-data; name="longitude"\r\n\r\n77.6\r\n--${boundary}--\r\n`
    )
  ]);
  return {
    body,
    headers: {
      "Content-Type": `multipart/form-data; boundary=${boundary}`
    }
  };
}

test("field staff task list is scoped to the authenticated assignee", async () => {
  const response = await request("/", "field_staff");

  assert.equal(response.status, 200);
  assert.equal(String(taskListFilter.assignedTo), USER_ID);
});

test("field staff cannot override their task-list scope with an assignee query", async () => {
  const response = await request(`/?assignedTo=${OTHER_USER_ID}`, "field_staff");

  assert.equal(response.status, 200);
  assert.equal(String(taskListFilter.assignedTo), USER_ID);
});

test("field staff cannot access the assignee directory", async () => {
  const response = await request("/assignees", "field_staff");

  assert.equal(response.status, 403);
  assert.equal(assigneeListFilter, null);
});

test("Forest Officers can list tasks across the system", async () => {
  const response = await request("/", "forest_officer");

  assert.equal(response.status, 200);
  assert.deepEqual(taskListFilter, {});
});

test("Super Admin retains manager access to field tasks", async () => {
  const response = await request("/", "super_admin");

  assert.equal(response.status, 200);
  assert.deepEqual(taskListFilter, {});
});

test("field staff cannot access another user's task through direct endpoints", async () => {
  task = { _id: TASK_ID, assignedTo: OTHER_USER_ID, evidence: [] };
  const responses = await Promise.all([
    request(`/${TASK_ID}`, "field_staff"),
    request(`/${TASK_ID}/history`, "field_staff"),
    request(`/${TASK_ID}/status`, "field_staff", {
      method: "PATCH",
      body: JSON.stringify({ status: "in_progress" })
    }),
    request(`/${TASK_ID}/complete`, "field_staff", { method: "POST" }),
    request(`/${TASK_ID}/evidence/${EVIDENCE_FILE_ID}`, "field_staff"),
    request(`/${TASK_ID}`, "field_staff", {
      method: "PATCH",
      body: JSON.stringify({ title: "Unauthorized edit" })
    })
  ]);

  assert.deepEqual(responses.map(response => response.status), [404, 404, 404, 404, 404, 403]);
});

test("assigned field staff can update and complete their own task", async () => {
  task = {
    _id: TASK_ID,
    assignedTo: USER_ID,
    status: "assigned",
    save: async function () { return this; }
  };
  const progressResponse = await request(`/${TASK_ID}/status`, "field_staff", {
    method: "PATCH",
    body: JSON.stringify({ status: "in_progress" })
  });
  assert.equal(progressResponse.status, 200);
  assert.equal(task.status, "in_progress");

  const completeResponse = await request(`/${TASK_ID}/complete`, "field_staff", {
    method: "POST"
  });
  assert.equal(completeResponse.status, 200);
  assert.equal(task.status, "completed");
});

test("forest officers can assign tasks to active field staff", async () => {
  task = {
    _id: TASK_ID,
    assignedTo: null,
    status: "unassigned",
    title: "Inspect north ridge",
    save: async function () { return this; }
  };
  const response = await request(`/${TASK_ID}/assign`, "forest_officer", {
    method: "PATCH",
    body: JSON.stringify({ assignedTo: USER_ID })
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(String(task.assignedTo), USER_ID);
  assert.deepEqual(assigneeQuery, {
    _id: USER_ID,
    role: { $in: ["field_staff", "forest_officer"] },
    isActive: true
  });
});

test("Forest Officers can create and update operational tasks", async () => {
  const createResponse = await request("/", "forest_officer", {
    method: "POST",
    body: JSON.stringify({
      title: "Inspect north ridge",
      description: "Check the northern boundary.",
      incidentId: INCIDENT_ID,
      assignedTo: USER_ID
    })
  });
  const createdBody = await createResponse.json();

  assert.equal(createResponse.status, 201);
  assert.equal(createdBody.data.status, "assigned");
  assert.equal(String(createdBody.data.assignedTo), USER_ID);

  task = {
    _id: TASK_ID,
    title: "Inspect north ridge",
    status: "assigned",
    save: async function () { return this; }
  };
  const updateResponse = await request(`/${TASK_ID}`, "forest_officer", {
    method: "PATCH",
    body: JSON.stringify({ title: "Inspect south ridge" })
  });

  assert.equal(updateResponse.status, 200);
  assert.equal(task.title, "Inspect south ridge");
});

test("task creation rejects an inactive or ineligible assignee", async () => {
  activeAssigneeFound = false;
  const response = await request("/", "forest_officer", {
    method: "POST",
    body: JSON.stringify({
      title: "Inspect north ridge",
      description: "Check the northern boundary.",
      incidentId: INCIDENT_ID,
      assignedTo: USER_ID
    })
  });

  assert.equal(response.status, 400);
  assert.equal(createdTask, null);
  assert.deepEqual(assigneeQuery, {
    _id: USER_ID,
    role: { $in: ["field_staff", "forest_officer"] },
    isActive: true
  });
});

test("task reassignment rejects an inactive or ineligible assignee", async () => {
  activeAssigneeFound = false;
  task = {
    _id: TASK_ID,
    assignedTo: null,
    status: "unassigned",
    save: async function () { return this; }
  };
  const response = await request(`/${TASK_ID}/assign`, "forest_officer", {
    method: "PATCH",
    body: JSON.stringify({ assignedTo: USER_ID })
  });

  assert.equal(response.status, 400);
  assert.equal(task.assignedTo, null);
  assert.deepEqual(assigneeQuery, {
    _id: USER_ID,
    role: { $in: ["field_staff", "forest_officer"] },
    isActive: true
  });
});

test("public users cannot access the field task API", async () => {
  const response = await request("/", "public_user");
  assert.equal(response.status, 403);
});

test("assigned field staff can save photo, notes, and GPS evidence in GridFS", async () => {
  task = {
    _id: TASK_ID,
    assignedTo: USER_ID,
    title: "Inspect north ridge",
    evidence: [],
    save: async function () { return this; }
  };
  storedImage = null;
  mongoose.connection.readyState = 1;
  mongoose.connection.db = {};
  const image = Buffer.from([0xff, 0xd8, 0xff, 0x01, 0x02]);
  const response = await request(
    `/${TASK_ID}/evidence`,
    "field_staff",
    {
      method: "POST",
      ...multipartEvidence(image)
    }
  );
  const body = await response.json();

  assert.equal(response.status, 201, JSON.stringify(body));
  assert.equal(body.success, true);
  assert.equal(body.data.notes, "Fresh tracks");
  assert.equal(body.data.latitude, 12.5);
  assert.equal(body.data.longitude, 77.6);
  assert.equal(String(task.evidence[0].uploadedBy), USER_ID);
  assert.deepEqual(storedImage.buffer, image);
  assert.equal(storedImage.metadata.taskId, TASK_ID);
});

test("field evidence rejects an image whose bytes do not match its MIME type", async () => {
  task = {
    _id: TASK_ID,
    assignedTo: USER_ID,
    title: "Inspect north ridge",
    evidence: [],
    save: async function () { return this; }
  };
  const response = await request(
    `/${TASK_ID}/evidence`,
    "field_staff",
    {
      method: "POST",
      ...multipartEvidence(Buffer.from("not an image"))
    }
  );

  assert.equal(response.status, 400);
});

test("field staff cannot submit evidence for an unassigned task", async () => {
  task = {
    _id: TASK_ID,
    assignedTo: OTHER_USER_ID,
    title: "Inspect north ridge",
    evidence: [],
    save: async function () { return this; }
  };
  const response = await request(
    `/${TASK_ID}/evidence`,
    "field_staff",
    {
      method: "POST",
      ...multipartEvidence(Buffer.from([0xff, 0xd8, 0xff]))
    }
  );

  assert.equal(response.status, 404);
});
