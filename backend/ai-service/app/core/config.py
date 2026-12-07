import os
from pathlib import Path

from dotenv import load_dotenv

SERVICE_ROOT = Path(__file__).resolve().parents[2]
PROJECT_ROOT = SERVICE_ROOT.parents[1]
load_dotenv(SERVICE_ROOT / ".env")

forest_model_path = SERVICE_ROOT / "weights" / "best.pt"
generic_model_path = PROJECT_ROOT / "yolo26n.pt"
default_model_path = (
    forest_model_path
    if forest_model_path.is_file()
    else generic_model_path
    if generic_model_path.is_file()
    else forest_model_path
)
configured_model_path = Path(
    os.getenv("YOLO_MODEL_PATH") or default_model_path
).expanduser()
MODEL_PATH = str(
    (
        configured_model_path
        if configured_model_path.is_absolute()
        else SERVICE_ROOT / configured_model_path
    ).resolve()
)

default_model_profile = (
    "forest"
    if Path(MODEL_PATH) == forest_model_path.resolve()
    else "generic"
)
MODEL_PROFILE = os.getenv(
    "MODEL_PROFILE",
    default_model_profile
).strip().lower()
if MODEL_PROFILE not in {"generic", "forest"}:
    raise ValueError("MODEL_PROFILE must be either 'generic' or 'forest'.")

CONFIDENCE_THRESHOLD = float(
    os.getenv("CONFIDENCE_THRESHOLD", "0.35")
)