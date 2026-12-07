
import os
import tempfile
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from app.services.image_analyzer import analyze_forest_image

router = APIRouter()

MAX_IMAGE_SIZE = 10 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png"
}

@router.post("/analyze")
def analyze_image(
    image: UploadFile = File(...),
    incident_id: Optional[str] = Form(None),
    forest_id: Optional[str] = Form(None),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None)
):
    if image.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Upload a JPG, JPEG or PNG image."
        )

    if (latitude is None) != (longitude is None):
        raise HTTPException(
            status_code=400,
            detail="Provide both latitude and longitude, or omit both."
        )
    if latitude is not None and (abs(latitude) > 90 or abs(longitude) > 180):
        raise HTTPException(
            status_code=400,
            detail="Coordinates must be valid latitude/longitude values."
        )

    image_bytes = image.file.read(MAX_IMAGE_SIZE + 1)

    if len(image_bytes) > MAX_IMAGE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image exceeds the 10 MB upload limit."
        )

    temporary_path = None

    try:
        with tempfile.NamedTemporaryFile(
            suffix=ALLOWED_IMAGE_TYPES[image.content_type],
            delete=False
        ) as temporary_file:
            temporary_file.write(image_bytes)
            temporary_path = temporary_file.name

        result = analyze_forest_image(temporary_path)

        if incident_id:
            result["incidentId"] = incident_id
        if forest_id:
            result["forestId"] = forest_id

        if latitude is not None and longitude is not None:
            result["location"] = {
                "latitude": latitude,
                "longitude": longitude
            }

        return result

    except RuntimeError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error)
        ) from error
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        ) from error
    finally:
        if temporary_path and os.path.exists(temporary_path):
            os.remove(temporary_path)
        image.file.close()
