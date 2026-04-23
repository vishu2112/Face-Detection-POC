# KycVerificationSkill

You are an expert AI agent architect. This skill enables an autonomous agent to perform identity verification using facial biometrics and OCR.

## Skill Details
- Name: KycVerificationSkill
- Category: ai
- Description: Processes selfie and ID document for KYC verification including liveness and OCR.

## Requirements
- Input parameters: selfieBase64, idDocumentBase64, headLeftPassed, headRightPassed
- Expected output: success status, finalDecision, faceMatchScore, livenessResult, ocrData
- Dependencies: axios, form-data, deepface, easyocr
- Constraints: Image size limit 10MB, Timeout 60s

## 1. METADATA BLOCK
- name: KycVerificationSkill
- version: 1.0.0
- author: Antigravity AI
- description: Comprehensive identity verification workflow.
- category: ai
- tags: [kyc, identity, biometrics, ocr]
- dependencies: [axios, form-data, fs-extra]

## 2. INPUT SCHEMA
- `selfieBase64` (string): Required. Base64 encoded selfie.
- `idDocumentBase64` (string): Required. Base64 encoded ID image.
- `headLeftPassed` (boolean): Optional (default: false).
- `headRightPassed` (boolean): Optional (default: false).

## 3. CORE LOGIC
1. Decode and store base64 images to a temporary directory.
2. Call the AI service endpoint (FastAPI) with the images.
3. Perform face matching between selfie and ID.
4. Perform liveness detection on the selfie.
5. Extract text from the ID using EasyOCR.
6. Aggregate results and make a "PASS/FAIL" decision based on confidence thresholds.

## 4. ERROR HANDLING
- **Failure modes**: Invalid image format, connection timeout, AI service crash.
- **Retry logic**: 3 retries for transient network errors.
- **Fallback behavior**: If AI service fails, mark as "PENDING" for manual review.

## 5. OUTPUT SCHEMA
- `success` (boolean): Overall execution status.
- `finalDecision` (string): "PASS" or "FAIL".
- `faceMatchScore` (number): 0 to 1.
- `livenessResult` (string): "PASS" or "FAIL".
- `ocrData` (object): Extracted fields.
- `reason` (string): Explanation if FAIL.

## 6. EXAMPLE
**Sample Input**:
```json
{
  "selfieBase64": "data:image/jpeg;base64,...",
  "idDocumentBase64": "data:image/jpeg;base64,...",
  "headLeftPassed": true,
  "headRightPassed": true
}
```

**Expected Output**:
```json
{
  "success": true,
  "finalDecision": "PASS",
  "faceMatchScore": 0.96,
  "livenessResult": "PASS",
  "ocrData": { "name": "JOHN DOE" }
}
```
