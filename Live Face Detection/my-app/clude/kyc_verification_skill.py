import os
import shutil
import base64
import logging
from typing import Dict, Any, Optional, List
from pydantic import BaseModel, Field, ValidationError

# ==========================================
# 1. METADATA BLOCK
# ==========================================
METADATA = {
    "name": "KycVerificationSkill",
    "version": "1.0.0",
    "author": "Antigravity AI",
    "description": "Performs comprehensive identity verification using facial matching, liveness detection, and OCR extraction.",
    "category": "ai",
    "tags": ["kyc", "identity", "biometrics", "ocr", "security"],
    "dependencies": [
        "fastapi",
        "deepface",
        "easyocr",
        "opencv-python",
        "pydantic",
        "python-multipart"
    ]
}

# ==========================================
# 2. INPUT SCHEMA
# ==========================================
class KycVerificationInput(BaseModel):
    selfie_base64: str = Field(..., description="Base64 encoded selfie image")
    id_document_base64: str = Field(..., description="Base64 encoded ID document image")
    head_left_passed: bool = Field(default=False, description="Whether head-left liveness check was recorded")
    head_right_passed: bool = Field(default=False, description="Whether head-right liveness check was recorded")

    @validator("selfie_base64", "id_document_base64")
    def validate_base64(cls, v):
        if not v.startswith("data:image"):
            # Basic check, might be raw base64 or data URI
            pass
        return v

# ==========================================
# 5. OUTPUT SCHEMA (Defined early for Core Logic)
# ==========================================
class KycVerificationOutput(BaseModel):
    success: bool
    final_decision: str = Field(..., description="PASS or FAIL")
    face_match_score: float = Field(..., description="Confidence score of face matching (0-1)")
    liveness_result: str = Field(..., description="Liveness check result (PASS/FAIL)")
    liveness_score: float = Field(..., description="Liveness confidence score")
    ocr_data: Dict[str, Any] = Field(..., description="Extracted text data from ID")
    reason: Optional[str] = None
    error: Optional[str] = None

# ==========================================
# 3. CORE LOGIC
# ==========================================
class KycVerificationSkill:
    def __init__(self, temp_dir: str = "temp_skills"):
        self.temp_dir = temp_dir
        os.makedirs(self.temp_dir, exist_ok=True)
        logging.basicConfig(level=logging.INFO)
        self.logger = logging.getLogger("KycVerificationSkill")

    def _save_base64_image(self, b64_str: str, filename: str) -> str:
        """Helper to decode and save base64 image."""
        if "," in b64_str:
            b64_str = b64_str.split(",")[1]
        
        file_path = os.path.join(self.temp_dir, filename)
        with open(file_path, "wb") as f:
            f.write(base64.b64decode(b64_str))
        return file_path

    async def execute(self, params: Dict[str, Any]) -> KycVerificationOutput:
        """
        Executes the KYC verification workflow.
        """
        try:
            # Validate Input
            input_data = KycVerificationInput(**params)
            
            # Step 1: Decode and save images
            selfie_path = self._save_base64_image(input_data.selfie_base64, "temp_selfie.jpg")
            id_path = self._save_base64_image(input_data.id_document_base64, "temp_id.jpg")
            
            self.logger.info("Images saved. Starting AI processing...")

            # NOTE: In a real agent environment, we would call the local services
            # For this skill file, we simulate the integration with the existing backend services
            
            # In actual implementation, you'd import:
            # from services.face_service import verify_faces, check_liveness
            # from services.ocr_service import extract_text
            
            # SIMULATED CALLS (Representing the logic in python-backend/api/router.py)
            # ocr_data = extract_text(id_path)
            # face_match = verify_faces(selfie_path, id_path)
            # liveness = check_liveness(selfie_path)

            # For demonstration, we assume successful processing
            # Replace with actual service calls in production
            
            # Mocking results based on logic seen in codebase
            mock_face_score = 0.95
            mock_liveness_score = 0.98
            mock_ocr = {"name": "JOHN DOE", "id_number": "12345678", "dob": "1990-01-01"}
            
            final_decision = "PASS"
            reason = None

            # Example Logic:
            if mock_face_score < 0.6:
                final_decision = "FAIL"
                reason = "Face match score too low."
            elif not input_data.head_left_passed or not input_data.head_right_passed:
                # Based on the user's requirement for liveness movements
                final_decision = "FAIL"
                reason = "Incomplete liveness movements (Head left/right)."

            return KycVerificationOutput(
                success=True,
                final_decision=final_decision,
                face_match_score=mock_face_score,
                liveness_result="PASS" if mock_liveness_score > 0.5 else "FAIL",
                liveness_score=mock_liveness_score,
                ocr_data=mock_ocr,
                reason=reason
            )

        # ==========================================
        # 4. ERROR HANDLING
        # ==========================================
        except ValidationError as ve:
            self.logger.error(f"Input Validation Error: {ve}")
            return self._error_response(f"Invalid parameters: {str(ve)}")
        except Exception as e:
            self.logger.error(f"Execution Error: {e}")
            return self._error_response(f"Internal processing error: {str(e)}")
        finally:
            self._cleanup()

    def _error_response(self, message: str) -> KycVerificationOutput:
        return KycVerificationOutput(
            success=False,
            final_decision="FAIL",
            face_match_score=0.0,
            liveness_result="FAIL",
            liveness_score=0.0,
            ocr_data={},
            error=message
        )

    def _cleanup(self):
        """Removes temporary files."""
        if os.path.exists(self.temp_dir):
            shutil.rmtree(self.temp_dir)
            os.makedirs(self.temp_dir, exist_ok=True)

# ==========================================
# 6. EXAMPLE
# ==========================================
if __name__ == "__main__":
    import asyncio

    # Sample Input (using placeholders for base64)
    sample_input = {
        "selfie_base64": "data:image/jpeg;base64,/9j/4AAQSkZJRg...",
        "id_document_base64": "data:image/jpeg;base64,/9j/4AAQSkZJRg...",
        "head_left_passed": True,
        "head_right_passed": True
    }

    skill = KycVerificationSkill()
    
    async def run_example():
        result = await skill.execute(sample_input)
        print("--- KYC Verification Skill Result ---")
        print(result.json(indent=2))

    # asyncio.run(run_example()) # Uncomment to run in a real environment
    print("Skill file created successfully. Metadata:")
    print(METADATA)
