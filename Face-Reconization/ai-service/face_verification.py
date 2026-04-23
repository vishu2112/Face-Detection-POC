from deepface import DeepFace
import cv2
import pytesseract
import numpy as np

def verify_faces(selfie_path: str, id_card_path: str) -> dict:
    try:
        # Compare faces using DeepFace
        result = DeepFace.verify(
            img1_path=selfie_path,
            img2_path=id_card_path,
            model_name="VGG-Face",
            detector_backend="opencv",
            enforce_detection=False # Set to false to avoid crash if no face is found in ID card perfectly
        )

        # Basic OCR on ID Card to extract text (Optional/POC level)
        ocr_text = ""
        try:
            # Check if tesseract is available in PATH
            import shutil
            if shutil.which("tesseract"):
                id_image = cv2.imread(id_card_path)
                if id_image is not None:
                    gray = cv2.cvtColor(id_image, cv2.COLOR_BGR2GRAY)
                    ocr_text = pytesseract.image_to_string(gray)
            else:
                # If not in PATH, maybe check common Windows location
                tess_path = r'C:\Program Files\Tesseract-OCR\tesseract.exe'
                if os.path.exists(tess_path):
                    pytesseract.pytesseract.tesseract_cmd = tess_path
                    id_image = cv2.imread(id_card_path)
                    if id_image is not None:
                        gray = cv2.cvtColor(id_image, cv2.COLOR_BGR2GRAY)
                        ocr_text = pytesseract.image_to_string(gray)
        except Exception:
            # Fail silently for OCR in POC
            pass

        return {
            "match": bool(result.get("verified", False)),
            "distance": float(result.get("distance", 1.0)),
            "ocr_text": ocr_text.strip(),
            "success": True
        }
    except Exception as e:
        # Safely print the error even if it contains non-ASCII characters
        safe_error = str(e).encode('ascii', 'ignore').decode('ascii')
        print(f"Error in face verification: {safe_error}")
        return {
            "success": False,
            "error": str(e)
        }
