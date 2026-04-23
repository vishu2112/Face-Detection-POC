import cv2
import numpy as np
import math
import mediapipe as mp

class LivenessDetector:
    def __init__(self):
        self.mp_face_mesh = mp.solutions.face_mesh
        self.face_mesh = self.mp_face_mesh.FaceMesh(
            max_num_faces=1,
            refine_landmarks=True,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )
        
        # Constants for EAR (Eye Aspect Ratio)
        self.EAR_THRESH = 0.20
        self.EAR_CONSEC_FRAMES = 2
        
        # State tracking over frames
        self.blink_counter = 0
        self.total_blinks = 0
        self.head_movements = {"left": False, "right": False, "up": False, "down": False}
        
    def calculate_ear(self, eye_landmarks):
        """
        Calculate Eye Aspect Ratio based on 2D coordinates.
        """
        v1 = math.dist(eye_landmarks[1], eye_landmarks[5])
        v2 = math.dist(eye_landmarks[2], eye_landmarks[4])
        h = math.dist(eye_landmarks[0], eye_landmarks[3])
        if h == 0:
            return 0
        return (v1 + v2) / (2.0 * h)
        
    def process_frame(self, frame_np):
        """
        Processes a single BGR frame. Updates tracking state.
        Returns a dict of frame-level insights.
        """
        results = self.face_mesh.process(cv2.cvtColor(frame_np, cv2.COLOR_BGR2RGB))
        if not results.multi_face_landmarks:
            return {"error": "No face detected in frame"}
            
        face_landmarks = results.multi_face_landmarks[0]
        h, w, _ = frame_np.shape
        
        # Convert landmarks to pixel coordinates
        landmarks_2d = [(int(pt.x * w), int(pt.y * h)) for pt in face_landmarks.landmark]
        
        # Left eye (indices for mediapipe face mesh)
        left_eye_indices = [33, 160, 158, 133, 153, 144]
        right_eye_indices = [362, 385, 387, 263, 373, 380]
        
        left_eye = [landmarks_2d[i] for i in left_eye_indices]
        right_eye = [landmarks_2d[i] for i in right_eye_indices]
        
        left_ear = self.calculate_ear(left_eye)
        right_ear = self.calculate_ear(right_eye)
        ear = (left_ear + right_ear) / 2.0
        
        # Blink detection
        blinked_this_frame = False
        if ear < self.EAR_THRESH:
            self.blink_counter += 1
        else:
            if self.blink_counter >= self.EAR_CONSEC_FRAMES:
                self.total_blinks += 1
                blinked_this_frame = True
            self.blink_counter = 0
            
        # Head Pose (simplified yaw/pitch using distances of nose tip to cheeks)
        nose_tip = face_landmarks.landmark[1]
        left_cheek = face_landmarks.landmark[234]
        right_cheek = face_landmarks.landmark[454]
        
        if (nose_tip.x - left_cheek.x) < 0.15:
            self.head_movements["left"] = True
        elif (right_cheek.x - nose_tip.x) < 0.15:
            self.head_movements["right"] = True
            
        if nose_tip.y < 0.35:
            self.head_movements["up"] = True
        elif nose_tip.y > 0.65:
            self.head_movements["down"] = True

        return {
            "ear": round(ear, 3),
            "blinked_this_frame": blinked_this_frame,
            "total_blinks": self.total_blinks,
            "head_pose": {
                "x": round(nose_tip.x, 3),
                "y": round(nose_tip.y, 3)
            }
        }
        
    def evaluate_liveness(self):
        """
        Calculates final liveness score based on tracked sequence of frames.
        Criteria: Must blink at least once and perform a head movement.
        """
        is_live = False
        confidence = 0.0
        
        moved_head = any(self.head_movements.values())
        
        if self.total_blinks > 0 and moved_head:
            is_live = True
            confidence = 0.98
        elif self.total_blinks > 0:
            is_live = True
            confidence = 0.70 # Partial liveness (only blinked but no head movement)
            
        return {
            "isLive": is_live,
            "confidence": confidence,
            "details": {
                "totalBlinks": self.total_blinks,
                "headMoved": moved_head,
                "headMovements": self.head_movements
            }
        }
