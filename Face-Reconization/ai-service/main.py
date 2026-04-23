import os
os.environ['PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION'] = 'python'

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File
import uvicorn
from liveness import LivenessDetector
from face_verification import verify_faces
import sys
import io

# Fix for Windows console encoding issues
if sys.stdout.encoding != 'utf-8':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

import os
import shutil

from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

liveness_detector = LivenessDetector()

# Ensure temp directory exists
os.makedirs("temp", exist_ok=True)

@app.get("/")
async def root():
    return {"status": "ai-service running", "version": "1.0.0"}

@app.websocket("/ws/liveness")
async def websocket_endpoint(websocket: WebSocket):
    print("Client connected to liveness WebSocket")
    await websocket.accept()
    try:
        while True:
            # Receive frame as bytes
            data = await websocket.receive_bytes()
            
            # Process liveness
            result = liveness_detector.process_frame(data)
            
            # Send result back
            await websocket.send_json(result)
            
    except WebSocketDisconnect:
        print("Client disconnected")

@app.post("/analyze")
async def analyze_faces(selfie: UploadFile = File(...), idCard: UploadFile = File(...)):
    selfie_path = f"temp/{selfie.filename}"
    id_card_path = f"temp/{idCard.filename}"
    
    # Save uploaded files temporarily
    with open(selfie_path, "wb") as buffer:
        shutil.copyfileobj(selfie.file, buffer)
    with open(id_card_path, "wb") as buffer:
        shutil.copyfileobj(idCard.file, buffer)
        
    # Run verification
    result = verify_faces(selfie_path, id_card_path)
    
    # Cleanup
    if os.path.exists(selfie_path):
        os.remove(selfie_path)
    if os.path.exists(id_card_path):
        os.remove(id_card_path)
        
    return result

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
