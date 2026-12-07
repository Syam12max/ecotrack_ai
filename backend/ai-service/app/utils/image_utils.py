import cv2

def validate_image(image_path):
    image = cv2.imread(image_path)

    if image is None:
        raise ValueError("Invalid or unreadable image")

    height, width = image.shape[:2]

    return {
        "image": image,
        "width": width,
        "height": height
    }