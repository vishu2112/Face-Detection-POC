import cv2
import numpy as np

# Try direct import which often works even if mp.solutions isn't auto-populated
try:
    import mediapipe.solutions.face_mesh as mp_face_mesh
except ImportError:
    # Fallback for newer mediapipe tasks API if needed
    import mediapipe as mp
    try:
        mp_face_mesh = mp.solutions.face_mesh
    except AttributeError:
        # If both fail, we might need to handle it differently
        mp_face_mesh = None

class LivenessDetector:
    def __init__(self):
        if mp_face_mesh is None:
            raise RuntimeError("Mediapipe face_mesh solutions not found. Please check your mediapipe installation.")
        self.face_mesh = mp_face_mesh.FaceMesh(
            max_num_faces=1,
            refine_landmarks=True,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )

    def process_frame(self, image_bytes: bytes) -> dict:
        # Convert bytes to numpy array
        nparr = np.frombuffer(image_bytes, np.uint8)
        frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if frame is None:
            return {"error": "Invalid frame data"}

        # Convert the BGR image to RGB
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        results = self.face_mesh.process(rgb_frame)

        blink_detected = False
        head_turn_detected = False

        if results.multi_face_landmarks:
            landmarks = results.multi_face_landmarks[0].landmark
            
            # 1. Blink Detection (Eye Aspect Ratio logic can go here)
            # Simplified heuristic for POC: check distance between upper and lower eyelids
            left_eye_top = landmarks[159]
            left_eye_bottom = landmarks[145]
            eye_dist = abs(left_eye_top.y - left_eye_bottom.y)
            if eye_dist < 0.015: # Threshold for blink
                blink_detected = True

            # 2. Head Turn Detection
            # Compare x coordinate of nose tip (1) and left/right cheek (234, 454)
            nose = landmarks[1]
            left_cheek = landmarks[234]
            right_cheek = landmarks[454]
            
            dist_left = abs(nose.x - left_cheek.x)
            dist_right = abs(nose.x - right_cheek.x)
            
            # If the ratio is skewed, head is turned
            if dist_left / (dist_right + 1e-6) > 2.0 or dist_right / (dist_left + 1e-6) > 2.0:
                head_turn_detected = True

        return {
            "blinkDetected": blink_detected,
            "headTurnDetected": head_turn_detected,
            "faceDetected": results.multi_face_landmarks is not None
        }
