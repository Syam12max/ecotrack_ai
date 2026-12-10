
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router
from app.core.config import MODEL_PATH, MODEL_PROFILE
from app.models.detector import get_model, load_model

@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.model_load_error = None
    if Path(MODEL_PATH).is_file():
        try:
            load_model()
            print(f"YOLO model loaded successfully: {Path(MODEL_PATH).name}")
        except Exception as error:
            app.state.model_load_error = str(error)
            print(f"Failed to load YOLO model at {MODEL_PATH}: {error}")
    else:
        print(
            "Development mode: trained YOLO weights were not found at "
            f"{MODEL_PATH}. Analysis is disabled."
        )

    yield

app = FastAPI(
    title="EcoTrack AI Service",
    description="Forest image intelligence API",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

app.include_router(
    router,
    prefix="/api"
)

@app.get("/")
def home():
    return {
        "success": True,
        "message": "EcoTrack AI Python Service Running"
    }

@app.get("/health")
def health():
    model_available = Path(MODEL_PATH).is_file()
    try:
        get_model()
        model_loaded = True
    except RuntimeError:
        model_loaded = False

    if model_loaded and MODEL_PROFILE == "generic":
        message = (
            f"Generic model {Path(MODEL_PATH).name} is loaded. It reports its "
            "trained object classes and is not a custom forest-fire or "
            "deforestation detector."
        )
    elif model_loaded:
        message = f"Forest model {Path(MODEL_PATH).name} is loaded."
    elif not model_available:
        message = f"YOLO model checkpoint was not found at {MODEL_PATH}."
    else:
        message = "YOLO model checkpoint exists but could not be loaded. Check service logs."

    return JSONResponse(
        status_code=200 if model_loaded else 503,
        content={
            "success": model_loaded,
            "model_available": model_available,
            "model_loaded": model_loaded,
            "model_name": Path(MODEL_PATH).name,
            "model_profile": MODEL_PROFILE,
            "mode": "inference" if model_loaded else "development",
            "message": message
        }
    )
