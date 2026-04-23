import cv2
import numpy as np
from deepface import DeepFace

def verify_faces(img1_path: str, img2_path: str):
    """
    Verifies if two faces are the same person.
    """
    try:
        result = DeepFace.verify(
            img1_path=img1_path,
            img2_path=img2_path,
            enforce_detection=False,
            model_name='Facenet'
        )
        return {
            "isMatch": result.get("verified", False),
            "distance": result.get("distance", 1.0)
        }
    except Exception as e:
        print(f"Face verification error: {e}")
        return {"isMatch": False, "distance": 1.0}

def check_liveness(img_path: str):
    """
    Dummy passive liveness detection.
    In a real scenario, this would use a robust model to check for spoofing.
    """
    # For demonstration, we simply return true.
    return {
        "liveness": "PASS",
        "score": 0.95
    }
