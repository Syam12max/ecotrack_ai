import api from "./api";
import { analyzeImage } from "./aiService";

jest.mock("./api", () => ({
  __esModule: true,
  default: {
    post: jest.fn()
  }
}));

test("submits image analysis as multipart form data", async () => {
  const image = new File(["forest image"], "forest.png", { type: "image/png" });
  const prediction = {
    _id: "prediction-1",
    detectionType: "fire",
    detectedObjects: [{ label: "fire", confidence: 0.91 }],
    confidence: 0.91,
    modelName: "yolo26n.pt",
    modelProfile: "generic",
    analysisStatus: "completed"
  };
  api.post.mockResolvedValue({
    data: { success: true, data: prediction }
  });

  await expect(
    analyzeImage(image, "incident-1", "12.5", "78.25", undefined, "forest-1")
  ).resolves.toEqual(prediction);

  expect(api.post).toHaveBeenCalledWith(
    "/ai/analyze",
    expect.any(FormData),
    expect.objectContaining({
      timeout: 120000,
      headers: {
        "Content-Type": null
      }
    })
  );

  const formData = api.post.mock.calls[0][1];
  expect(formData.get("image").name).toBe("forest.png");
  expect(formData.get("image").type).toBe("image/png");
  expect(formData.get("incident_id")).toBe("incident-1");
  expect(formData.get("forest_id")).toBe("forest-1");
  expect(formData.get("latitude")).toBe("12.5");
  expect(formData.get("longitude")).toBe("78.25");
});
