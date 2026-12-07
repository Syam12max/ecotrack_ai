const test = require("node:test");
const assert = require("node:assert/strict");
const { app } = require("../server");

test("AI health proxy reports model metadata and rejects malformed payloads", async t => {
  const originalFetch = global.fetch;
  const originalServiceUrl = process.env.AI_SERVICE_URL;
  const originalConsoleError = console.error;
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const healthyPayload = {
    model_loaded: true,
    model_name: "yolo26n.pt",
    model_profile: "generic",
    mode: "inference",
    message: "Generic model; actual object classes only."
  };
  let responseIndex = 0;
  process.env.AI_SERVICE_URL = "http://127.0.0.1:8000/";
  console.error = () => {};
  global.fetch = async (url, options) => {
    assert.equal(url, "http://127.0.0.1:8000/health");
    assert.ok(options.signal);
    responseIndex += 1;
    return responseIndex === 1
      ? {
          ok: true,
          status: 200,
          json: async () => healthyPayload
        }
      : {
          ok: true,
          status: 200,
          json: async () => { throw new SyntaxError("invalid JSON"); }
        };
  };

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const healthyResponse = await originalFetch(`${baseUrl}/api/health/ai`);
    assert.equal(healthyResponse.status, 200);
    assert.deepEqual(await healthyResponse.json(), {
      success: true,
      service: "available",
      modelAvailable: true,
      modelName: "yolo26n.pt",
      modelProfile: "generic",
      mode: "inference",
      message: healthyPayload.message
    });

    const invalidResponse = await originalFetch(`${baseUrl}/api/health/ai`);
    assert.equal(invalidResponse.status, 502);
    assert.match((await invalidResponse.json()).message, /invalid health response/);
  } finally {
    global.fetch = originalFetch;
    console.error = originalConsoleError;
    if (originalServiceUrl === undefined) delete process.env.AI_SERVICE_URL;
    else process.env.AI_SERVICE_URL = originalServiceUrl;
  }
});
