const REQUEST_TIMEOUT_MS = 120000;

function serviceError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function analyzeWithAI(request) {
  const serviceUrl = (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000")
    .replace(/\/+$/, "");
  const image = request.file;

  if (!image || !Buffer.isBuffer(image.buffer)) {
    throw serviceError("Please upload an image in the 'image' field.", 400);
  }

  const form = new FormData();
  form.append(
    "image",
    new Blob([image.buffer], { type: image.mimetype }),
    image.originalname || "image"
  );

  for (const [field, value] of Object.entries({
    incident_id: request.body?.incident_id,
    forest_id: request.body?.forest_id,
    latitude: request.body?.latitude,
    longitude: request.body?.longitude
  })) {
    if (value !== undefined && value !== null && value !== "") {
      form.append(field, String(value));
    }
  }

  let response;
  try {
    response = await fetch(`${serviceUrl}/api/analyze`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (cause) {
    const code = cause?.cause?.code || cause?.code;
    const timedOut = cause?.name === "TimeoutError" || cause?.name === "AbortError";
    const message = timedOut
      ? "The Python AI service request timed out."
      : code === "ECONNREFUSED"
        ? "Cannot connect to the Python AI service. Check AI_SERVICE_URL and confirm FastAPI is running."
        : code === "ERR_INVALID_URL"
          ? "AI_SERVICE_URL is invalid. Use a URL such as http://127.0.0.1:8000."
          : `The Python AI service request failed: ${cause.message}`;

    console.error("Python AI service connection error:", {
      name: cause?.name,
      code,
      message: cause?.message
    });
    throw serviceError(message, 503);
  }

  let result;
  try {
    result = await response.json();
  } catch (cause) {
    console.error("Python AI service returned invalid JSON:", {
      status: response.status,
      message: cause.message
    });
    throw serviceError("Python AI service returned an invalid JSON response.", 502);
  }

  if (!response.ok) {
    const message = typeof result?.detail === "string"
      ? result.detail
      : typeof result?.message === "string"
        ? result.message
        : `Python AI service returned HTTP ${response.status}.`;

    console.error("Python AI service rejected analysis:", {
      status: response.status,
      message
    });
    throw serviceError(message, response.status);
  }

  const validConfidence = result?.confidence === null ||
    (typeof result?.confidence === "number" &&
      Number.isFinite(result.confidence) &&
      result.confidence >= 0 &&
      result.confidence <= 1);
  const validProfile = ["generic", "forest"].includes(result?.modelProfile);

  if (
    !result ||
    typeof result !== "object" ||
    Array.isArray(result) ||
    typeof result.detectionType !== "string" ||
    !Array.isArray(result.detectedObjects) ||
    !validConfidence ||
    typeof result.modelName !== "string" ||
    !validProfile ||
    typeof result.analysisStatus !== "string"
  ) {
    console.error("Python AI service returned an invalid analysis payload.");
    throw serviceError("Python AI service returned an invalid analysis response.", 502);
  }

  return result;
}

module.exports = { analyzeWithAI };
