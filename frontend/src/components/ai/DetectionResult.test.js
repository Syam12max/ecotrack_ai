import React from "react";
import { render, screen } from "@testing-library/react";
import DetectionResult from "./DetectionResult";

test("displays model predictions, confidence, and image metadata", () => {
  const result = {
    _id: "prediction-1",
    detectionType: "fire",
    detectedObjects: [{
      label: "flame",
      confidence: 0.9125,
      coordinates: [3, 5, 20, 40]
    }],
    confidence: 0.9125,
    modelName: "yolo26n.pt",
    modelProfile: "generic",
    analysisStatus: "completed",
    imageName: "0.jpg",
    imageType: "image/jpeg",
    imageSize: 456356
  };

  render(<DetectionResult result={result} />);

  expect(screen.getByText("AI detection results")).toBeInTheDocument();
  expect(screen.getByText("flame · box 3, 5, 20, 40")).toBeInTheDocument();
  expect(screen.getAllByText("91.25%")).toHaveLength(2);
  expect(screen.getByText("yolo26n.pt")).toBeInTheDocument();
  expect(screen.getByText("generic")).toBeInTheDocument();
  expect(screen.getByText("completed")).toBeInTheDocument();
  expect(screen.getByText("0.jpg")).toBeInTheDocument();
  expect(screen.getByText("image/jpeg")).toBeInTheDocument();
});
