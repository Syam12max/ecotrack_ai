from pathlib import Path

from app.core.config import CONFIDENCE_THRESHOLD, MODEL_PATH, MODEL_PROFILE
from app.models.detector import get_model
from app.utils.image_utils import validate_image

def analyze_forest_image(image_path):
    validate_image(image_path)

    model = get_model()

    results = model.predict(
        source=image_path,
        conf=CONFIDENCE_THRESHOLD,
        verbose=False
    )

    detected_objects = []

    for result in results:
        names = result.names

        if result.boxes is None:
            continue

        for box in result.boxes:
            class_id = int(box.cls[0].item())
            confidence = float(box.conf[0].item())

            xyxy = [
                float(value)
                for value in box.xyxy[0].tolist()
            ]

            detected_objects.append({
                "label": names[class_id],
                "confidence": confidence,
                "coordinates": xyxy
            })

    categories = {
        "fire": ["fire", "flame", "smoke"],
        "wildlife": ["animal", "elephant", "tiger", "deer"],
        "deforestation": ["tree_cutting", "deforestation", "stump"]
    }

    found_labels = [
        item["label"].lower()
        for item in detected_objects
    ]

    detection_type = "no_detection"
    if MODEL_PROFILE == "forest":
        for category, labels in categories.items():
            if any(label in labels for label in found_labels):
                detection_type = category
                break
        if detected_objects and detection_type == "no_detection":
            detection_type = "unknown"
    elif detected_objects:
        detection_type = max(
            detected_objects,
            key=lambda item: item["confidence"]
        )["label"]

    confidence = (
        max(item["confidence"] for item in detected_objects)
        if detected_objects else None
    )

    return {
        "detectionType": detection_type,
        "detectedObjects": detected_objects,
        "confidence": confidence,
        "modelName": Path(MODEL_PATH).name,
        "modelProfile": MODEL_PROFILE,
        "analysisStatus": "completed"
    }