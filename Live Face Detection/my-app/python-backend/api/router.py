import os
import shutil
import cv2
import numpy as np
from fastapi import APIRouter, File, UploadFile, HTTPException, WebSocket, WebSocketDisconnect
from services.face_service import verify_faces, check_liveness
from services.ocr_service import extract_text
from services.liveness_service import LivenessDetector
from models.schemas import KycResult

router = APIRouter()

TEMP_DIR = "temp"
os.makedirs(TEMP_DIR, exist_ok=True)

@router.post("/process-kyc", response_model=KycResult)
async def process_kyc_endpoint(
    selfie: UploadFile = File(...),
    idDocument: UploadFile = File(...),
    headLeftPassed: str = "false",
    headRightPassed: str = "false",
    headUpPassed: str = "false",
    headDownPassed: str = "false"
):
    is_head_left = headLeftPassed.lower() == "true"
    is_head_right = headRightPassed.lower() == "true"
    is_head_up = headUpPassed.lower() == "true"
    is_head_down = headDownPassed.lower() == "true"
    
    try:
        # Save files temporarily
        selfie_path = os.path.join(TEMP_DIR, f"selfie_{selfie.filename}")
        id_path = os.path.join(TEMP_DIR, f"id_{idDocument.filename}")
        
        with open(selfie_path, "wb") as buffer:
            shutil.copyfileobj(selfie.file, buffer)
        with open(id_path, "wb") as buffer:
            shutil.copyfileobj(idDocument.file, buffer)

        # 1. OCR Extraction
        ocr_data = extract_text(id_path)
        
        # 2. Face Matching
        face_match_result = verify_faces(selfie_path, id_path)
        
        # 3. Liveness Check
        liveness_result = check_liveness(selfie_path)

        # 4. Final Decision
        final_decision = "PASS"
        reason = None
        
        if not face_match_result["isMatch"]:
            final_decision = "FAIL"
            reason = "Face match failed."
        elif liveness_result["liveness"] != "PASS":
            final_decision = "FAIL"
            reason = "Liveness check failed."

        return KycResult(
            faceMatchScore=1.0 - face_match_result["distance"],
            livenessResult=liveness_result["liveness"],
            livenessScore=liveness_result["score"],
            headLeftResult=is_head_left,
            headRightResult=is_head_right,
            headUpResult=is_head_up,
            headDownResult=is_head_down,
            ocrData=ocr_data,
            finalDecision=final_decision,
            reason=reason
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        # Cleanup
        if 'selfie_path' in locals() and os.path.exists(selfie_path):
            os.remove(selfie_path)
        if 'id_path' in locals() and os.path.exists(id_path):
            os.remove(id_path)

@router.websocket("/liveness-stream")
async def liveness_websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    liveness_detector = LivenessDetector()
    
    try:
        while True:
            # Expecting raw bytes of an image frame from frontend
            data = await websocket.receive_bytes()
            
            # Decode image
            nparr = np.frombuffer(data, np.uint8)
            frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            
            if frame is None:
                await websocket.send_json({"error": "Invalid frame"})
                continue
                
            # Process frame for liveness
            insights = liveness_detector.process_frame(frame)
            
            if "error" in insights:
                await websocket.send_json(insights)
                continue
                
            # Stream partial results back to the client
            await websocket.send_json(insights)
            
            evaluation = liveness_detector.evaluate_liveness()
            if evaluation["isLive"]:
                await websocket.send_json({
                    "liveness_passed": True,
                    "evaluation": evaluation
                })
                
    except WebSocketDisconnect:
        print("Liveness websocket disconnected")
    except Exception as e:
        import traceback
        traceback.print_exc()
        try:
            await websocket.close()
        except:
            pass
