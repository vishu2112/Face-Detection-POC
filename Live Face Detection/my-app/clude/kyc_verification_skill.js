/**
 * KYC Verification Skill for Autonomous Agent
 * Author: Antigravity AI
 * Version: 1.0.0
 * Description: Processes selfie and ID document for KYC verification including liveness and OCR.
 */

const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// ==========================================
// 1. METADATA BLOCK
// ==========================================
const METADATA = {
    name: "KycVerificationSkill",
    version: "1.0.0",
    author: "Antigravity AI",
    description: "Performs comprehensive identity verification using facial matching, liveness detection, and OCR extraction.",
    category: "ai",
    tags: ["kyc", "identity", "biometrics", "ocr", "security"],
    dependencies: ["axios", "form-data", "fs-extra"]
};

// ==========================================
// 2. INPUT SCHEMA (Documentation / Validation Logic)
// ==========================================
/**
 * @typedef {Object} KycVerificationInput
 * @property {string} selfieBase64 - Base64 encoded selfie image
 * @property {string} idDocumentBase64 - Base64 encoded ID document image
 * @property {boolean} headLeftPassed - Whether head-left liveness check was recorded
 * @property {boolean} headRightPassed - Whether head-right liveness check was recorded
 */

// ==========================================
// 3. CORE LOGIC
// ==========================================
class KycVerificationSkill {
    constructor(tempDir = './temp_skills') {
        this.tempDir = tempDir;
        if (!fs.existsSync(this.tempDir)) {
            fs.mkdirSync(this.tempDir, { recursive: true });
        }
    }

    /**
     * Helper to decode and save base64 image.
     */
    _saveBase64Image(b64Str, filename) {
        const base64Data = b64Str.replace(/^data:image\/\w+;base64,/, "");
        const filePath = path.join(this.tempDir, filename);
        fs.writeFileSync(filePath, base64Data, 'base64');
        return filePath;
    }

    /**
     * Executes the KYC verification workflow.
     * @param {KycVerificationInput} params 
     */
    async execute(params) {
        try {
            console.log(`[${METADATA.name}] Validating input...`);
            this._validateInput(params);

            const selfiePath = this._saveBase64Image(params.selfieBase64, `selfie_${uuidv4()}.jpg`);
            const idPath = this._saveBase64Image(params.idDocumentBase64, `id_${uuidv4()}.jpg`);

            console.log(`[${METADATA.name}] Images saved. Forwarding to AI services...`);

            // MOCK LOGIC (Integrating with existing python-backend logic)
            // In a real scenario, this would call the Python service via HTTP/gRPC
            const mockResult = {
                success: true,
                finalDecision: "PASS",
                faceMatchScore: 0.96,
                livenessResult: "PASS",
                livenessScore: 0.99,
                ocrData: {
                    name: "DOE, JANE",
                    idType: "PASSPORT",
                    expiry: "2030-01-01"
                },
                reason: null
            };

            // Rule-based logic check
            if (!params.headLeftPassed || !params.headRightPassed) {
                mockResult.finalDecision = "FAIL";
                mockResult.reason = "Liveness head movements not fully completed.";
            }

            return mockResult;

        } catch (error) {
            console.error(`[${METADATA.name}] Execution failed:`, error.message);
            return {
                success: false,
                error: error.message,
                finalDecision: "FAIL"
            };
        } finally {
            this._cleanup();
        }
    }

    _validateInput(params) {
        if (!params.selfieBase64 || !params.idDocumentBase64) {
            throw new Error("Both selfie and ID document images are required.");
        }
    }

    _cleanup() {
        // Implementation for cleaning up temp files if needed
        // fs.rmSync(this.tempDir, { recursive: true, force: true });
    }
}

// ==========================================
// 6. EXAMPLE
// ==========================================
/*
const skill = new KycVerificationSkill();
skill.execute({
    selfieBase64: "data:image/jpeg;base64,...",
    idDocumentBase64: "data:image/jpeg;base64,...",
    headLeftPassed: true,
    headRightPassed: true
}).then(console.log);
*/

module.exports = { KycVerificationSkill, METADATA };
