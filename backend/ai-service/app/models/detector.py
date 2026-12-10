from ultralytics import YOLO
from app.core.config import MODEL_PATH

model = None

def load_model():
    global model

    model = YOLO(MODEL_PATH)

    return model

def get_model():
    if model is None:
        raise RuntimeError("YOLO model is not loaded")

    return model