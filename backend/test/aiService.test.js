const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeWithAI } = require("../src/services/aiService");

test("builds a native multipart request with image and optional metadata", async () => {
  const originalAiServiceUrl = process.env.AI_SERVICE_URL;
  const originalFetch = global.fetch;
  const originalConsoleError = console.error;
  delete process.env.AI_SERVICE_URL;
  console.error = () => {};

  const request = {
    file: {
      buffer: Buffer.from("image bytes"),
      originalname: "8.jpg",
      mimetype: "image/jpeg"
    },
    body: {
      incident_id: "incident-1",
      forest_id: "forest-1",
      latitude: 12.5,
      longitude: 78.25
    }
  };
  const prediction = {
    detectionType: "fire",
    detectedObjects: [],
    confidence: null,
    modelName: "forest.pt",
    modelProfile: "forest",
    analysisStatus: "completed"
  };
  let fetchUrl;
  let fetchOptions;

  global.fetch = async (url, options) => {
    fetchUrl = url;
    fetchOptions = options;
    return {
      ok: true,
      status: 200,
      json: async () => prediction
    };
  };

  try {
    assert.deepEqual(await analyzeWithAI(request), prediction);
    assert.equal(fetchUrl, "http://127.0.0.1:8000/api/analyze");
    assert.equal(fetchOptions.method, "POST");
    assert.ok(fetchOptions.body instanceof FormData);
    assert.equal(fetchOptions.headers, undefined);
    assert.equal(fetchOptions.body.get("image").name, "8.jpg");
    assert.equal(fetchOptions.body.get("image").type, "image/jpeg");
    assert.equal(fetchOptions.body.get("incident_id"), "incident-1");
    assert.equal(fetchOptions.body.get("forest_id"), "forest-1");
    assert.equal(fetchOptions.body.get("latitude"), "12.5");
    assert.equal(fetchOptions.body.get("longitude"), "78.25");

    global.fetch = async () => {
      const cause = new Error("connect ECONNREFUSED");
      cause.code = "ECONNREFUSED";
      throw Object.assign(new TypeError("fetch failed"), { cause });
    };
    await assert.rejects(analyzeWithAI(request), error => {
      assert.equal(error.status, 503);
      assert.match(error.message, /Cannot connect to the Python AI service/);
      return true;
    });

    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ invalid: true })
    });
    await assert.rejects(analyzeWithAI(request), error => {
      assert.equal(error.status, 502);
      assert.match(error.message, /invalid analysis response/);
      return true;
    });
  } finally {
    global.fetch = originalFetch;
    console.error = originalConsoleError;
    if (originalAiServiceUrl === undefined) delete process.env.AI_SERVICE_URL;
    else process.env.AI_SERVICE_URL = originalAiServiceUrl;
  }
});
