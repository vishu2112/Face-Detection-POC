# KYC Liveness Detection - QA Test Suite

This document defines the comprehensive test cases and validation scenarios for the KYC Liveness Detection system, covering functional requirements, spoofing resistance, and environmental robustness.

## 1. Functional Validation
Verify that the system accurately identifies live human actions and progresses through the workflow.

| Test ID | Scenario Description | Steps to Execute | Input Type | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FN-01** | **Face Alignment** | Align face within the provided oval frame. | Live Camera | Progresses to 'Blink' step once face is centered. | [ ] |
| **FN-02** | **Blink Detection** | Perform a clear blink when prompted. | Live Camera | Detects eye closure and progresses to next step. | [ ] |
| **FN-03** | **Turn Head Left** | Rotate head ~30 degrees to the left. | Live Camera | Detects nose horizontal shift and progresses. | [ ] |
| **FN-04** | **Turn Head Right** | Rotate head ~30 degrees to the right. | Live Camera | Detects nose horizontal shift and progresses. | [ ] |
| **FN-05** | **Smile Detection** | Give a clear smile when prompted. | Live Camera | Detects happy expression and captures final selfie. | [ ] |
| **FN-06** | **Real-time Feedback** | Observe status bar during actions. | Live Camera | Updates instructions (e.g., "No face detected" to "Blink eyes") within <500ms. | [ ] |

## 2. Spoof Detection (Security Validation)
Validate the system's ability to reject non-live or falsified inputs.

| Test ID | Scenario Description | Input Type | Validation Criteria | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SP-01** | **Printed Photo Attack** | High-quality printed color photo. | Lack of micro-movements, no blink detected. | **REJECT (SPOOF)** | [ ] |
| **SP-02** | **Mobile Replay Attack** | Video recording of a face played on a phone. | Screen glare detection, fixed depth, refresh rate artifacts. | **REJECT (SPOOF)** | [ ] |
| **SP-03** | **Laptop Video Attack** | Full-screen video replay on high-res monitor. | Lack of real-time response to random prompts (Blink/Turn). | **REJECT (SPOOF)** | [ ] |
| **SP-04** | **Static Image Presentation** | Digital photo displayed on tablet. | Impossible EAR stability (exactly 0 change). | **REJECT (SPOOF)** | [ ] |
| **SP-05** | **Attempt with No Movement** | Real person remaining perfectly still. | Timeout after 10-15 seconds for failing to complete action. | **FAIL / TIMEOUT** | [ ] |
| **SP-06** | **Partial Mask / Cutout** | Photo with eye-holes or mouth cutout. | Anomaly in facial landmark geometry/depth. | **REJECT (SPOOF)** | [ ] |

## 3. Environment & Edge Cases
Ensure robustness across varying physical conditions.

| Test ID | Scenario Description | Input Scenario | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **EC-01** | **Low Light Conditions** | Room with <10 lux lighting. | System warns "Bad lighting" or maintains detection if gain is sufficient. | [ ] |
| **EC-02** | **Bright Backlight** | Subject sits in front of a bright window. | Face remains detectable despite silhouetting. | [ ] |
| **EC-03** | **Multiple Faces** | Two people in the camera frame. | System focuses only on primary (closest) face or rejects frame. | [ ] |
| **EC-04** | **Occlusion (Glasses)** | Subject wearing non-reflective glasses. | Blink and rotation detection should remain functional. | [ ] |
| **EC-05** | **Moving Background** | Subject in a busy office or street. | Background movement does not trigger false liveness. | [ ] |

## 4. Workflow & Integration
Validate the end-to-end application logic.

| Test ID | Scenario Description | Steps to Execute | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **WF-01** | **Permission Denied** | Deny camera access in browser popup. | Displays "Camera access denied" with instructions on how to enable. | [ ] |
| **WF-02** | **Full Journey Cleanup** | Complete process and reach result screen. | Camera light turns off instantly on the result screen. | [ ] |
| **WF-03** | **Network Interruption** | Disconnect internet during processing. | Displays graceful error message: "Could not verify (Network Error)". | [ ] |
| **WF-04** | **Page Refresh Robustness** | Refresh browser during "Turn Left" step. | Camera is released and flow restarts cleanly from intro. | [ ] |

## 5. Performance & Resource Constraints

*   **Detection Latency**: Action verification should occur within **300ms - 500ms** of user completion.
*   **Frame Rate**: UI must maintain at least **15-24 FPS** during face tracking to ensure a smooth user experience.
*   **Memory Usage**: Front-end heap should not grow linearly (leaks) during long liveness sessions.
*   **Response Time**: API response after final capture should be delivered within **2.5 seconds** (including DeepFace matching).

---

> [!IMPORTANT]
> **QA GUIDELINE**: For all "SPOOF" test cases, ensure the system does not just "fail to detect a face," but identifies the input as a potential attack where possible, or terminates the session after multiple failed attempts.
