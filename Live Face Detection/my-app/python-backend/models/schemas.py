from pydantic import BaseModel
from typing import Optional, Dict, Any

class KycResult(BaseModel):
    faceMatchScore: float
    livenessResult: str
    livenessScore: float
    headLeftResult: bool = False
    headRightResult: bool = False
    headUpResult: bool = False
    headDownResult: bool = False
    ocrData: Dict[str, Any]
    finalDecision: str
    reason: Optional[str] = None
