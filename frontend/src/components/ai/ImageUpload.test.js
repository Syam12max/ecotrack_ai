import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { analyzeImage } from "../../services/aiService";
import { getForests, getIncidents } from "../../services/gisService";
import ImageUpload from "./ImageUpload";

jest.mock("../../services/aiService", () => ({
  analyzeImage: jest.fn()
}));

jest.mock("../../services/gisService", () => ({
  getForests: jest.fn(),
  getIncidents: jest.fn()
}));

test("loads existing forests and incidents as selectable related records", async () => {
  getForests.mockResolvedValue({
    success: true,
    data: [{ _id: "forest-1", name: "North Forest", district: "North" }]
  });
  getIncidents.mockResolvedValue({
    success: true,
    data: [{
      _id: "incident-1",
      category: "fire",
      locationName: "Ridge"
    }]
  });

  render(<ImageUpload onResult={jest.fn()} />);

  const forestSelect = await screen.findByLabelText("Related forest (optional)");
  const incidentSelect = await screen.findByLabelText("Related incident (optional)");
  expect(await screen.findByRole("option", { name: "North Forest · North" })).toBeInTheDocument();
  expect(await screen.findByRole("option", { name: "fire · Ridge" })).toBeInTheDocument();

  fireEvent.change(forestSelect, { target: { value: "forest-1" } });
  fireEvent.change(incidentSelect, { target: { value: "incident-1" } });
  expect(forestSelect).toHaveValue("forest-1");
  expect(incidentSelect).toHaveValue("incident-1");
});

test("passes the actual analysis response to the results view after upload", async () => {
  getForests.mockResolvedValue({ success: true, data: [] });
  getIncidents.mockResolvedValue({ success: true, data: [] });
  const prediction = {
    _id: "prediction-1",
    detectionType: "fire",
    detectedObjects: [{ label: "fire", confidence: 0.91 }],
    confidence: 0.91,
    modelName: "yolo26n.pt",
    modelProfile: "generic",
    analysisStatus: "completed"
  };
  analyzeImage.mockResolvedValue(prediction);

  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => "blob:analysis-preview");
  URL.revokeObjectURL = jest.fn();

  const onResult = jest.fn();
  const { container, unmount } = render(<ImageUpload onResult={onResult} />);

  try {
    await screen.findByLabelText("Related forest (optional)");
    const image = new File(["forest image"], "0.jpg", { type: "image/jpeg" });
    fireEvent.change(container.querySelector('input[type="file"]'), {
      target: { files: [image] }
    });
    fireEvent.click(screen.getByRole("button", { name: "Analyze image" }));

    expect(
      await screen.findByText("Analysis completed and saved to AI history.")
    ).toBeInTheDocument();
    expect(analyzeImage).toHaveBeenCalledWith(
      image,
      "",
      "",
      "",
      expect.any(Function),
      ""
    );
    expect(onResult).toHaveBeenLastCalledWith(
      prediction,
      "blob:analysis-preview"
    );
  } finally {
    unmount();
    if (originalCreateObjectURL) {
      URL.createObjectURL = originalCreateObjectURL;
    } else {
      delete URL.createObjectURL;
    }
    if (originalRevokeObjectURL) {
      URL.revokeObjectURL = originalRevokeObjectURL;
    } else {
      delete URL.revokeObjectURL;
    }
  }
});
