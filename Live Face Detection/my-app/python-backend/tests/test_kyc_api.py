"""
Python FastAPI Endpoint Tests (pytest + httpx)
Tests: missing files, head rotation flags, response schema, liveness logic
Run: pytest tests/test_kyc_api.py -v
"""

import io
import pytest
from unittest.mock import patch, AsyncMock
from httpx import AsyncClient, ASGITransport
from main import app

# ─────────────────────────────────────────────────────
# Shared mock return values
# ─────────────────────────────────────────────────────
MOCK_OCR = {"name": "Test User", "dob": "01/01/1990", "id_number": "AB1234567"}
MOCK_FACE_PASS = {"isMatch": True, "distance": 0.1}
MOCK_FACE_FAIL = {"isMatch": False, "distance": 0.8}
MOCK_LIVENESS_PASS = {"liveness": "PASS", "score": 0.95}

# A minimal valid JPEG for upload fields
TINY_JPEG = (
    b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    b"\xff\xdb\x00C\x00\x08\x06\x06\x07\x06\x05\x08\x07\x07\x07\t\t\x08"
    b"\n\x0c\x14\r\x0c\x0b\x0b\x0c\x19\x12\x13\x0f\x14\x1d\x1a\x1f\x1e"
    b"\xff\xc0\x00\x0b\x08\x00\x01\x00\x01\x01\x01\x11\x00\xff\xc4\x00\x1f"
    b"\x00\x00\x01\x05\x01\x01\x01\x01\x01\x01\x00\x00\x00\x00\x00\x00\x00"
    b"\x00\x01\x02\x03\x04\x05\x06\x07\x08\t\n\x0b\xff\xda\x00\x08\x01\x01"
    b"\x00\x00?\x00\xfb\xff\xd9"
)


def make_image_file():
    return ("selfie.jpg", io.BytesIO(TINY_JPEG), "image/jpeg")


# ─────────────────────────────────────────────────────
# Health Check
# ─────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_health_returns_ok():
    """API is reachable and returns ok status"""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


# ─────────────────────────────────────────────────────
# [WF-01] Missing required upload fields
# ─────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_missing_selfie_returns_422():
    """Request without selfie should be rejected with 422"""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post(
            "/internal/process-kyc",
            files={"idDocument": make_image_file()}
        )
    assert res.status_code == 422


@pytest.mark.asyncio
async def test_missing_id_returns_422():
    """Request without ID document should be rejected with 422"""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post(
            "/internal/process-kyc",
            files={"selfie": make_image_file()}
        )
    assert res.status_code == 422


# ─────────────────────────────────────────────────────
# [FN-05] Happy path — face match + liveness passed
# ─────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_full_pass_with_head_rotation():
    """All checks pass → finalDecision = PASS with head rotation results"""
    # NOTE: @patch stacks are bottom-to-top in argument order
    # Use context managers for clarity
    with patch("api.router.extract_text", return_value=MOCK_OCR), \
         patch("api.router.verify_faces", return_value=MOCK_FACE_PASS), \
         patch("api.router.check_liveness", return_value=MOCK_LIVENESS_PASS):

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post(
                "/internal/process-kyc",
                files={
                    "selfie": make_image_file(),
                    "idDocument": make_image_file()
                },
                data={"headLeftPassed": "true", "headRightPassed": "true"}
            )

    assert res.status_code == 200
    body = res.json()
    assert body["finalDecision"] == "PASS"
    assert body["headLeftResult"] is True
    assert body["headRightResult"] is True
    assert body["faceMatchScore"] == pytest.approx(0.9, abs=0.2)


# ─────────────────────────────────────────────────────
# [SP-01] Face mismatch → FAIL
# ─────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_face_mismatch_returns_fail():
    """Face mismatch should result in FAIL decision"""
    with patch("api.router.extract_text", return_value=MOCK_OCR), \
         patch("api.router.verify_faces", return_value=MOCK_FACE_FAIL), \
         patch("api.router.check_liveness", return_value=MOCK_LIVENESS_PASS):

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post(
                "/internal/process-kyc",
                files={
                    "selfie": make_image_file(),
                    "idDocument": make_image_file()
                }
            )

    assert res.status_code == 200
    body = res.json()
    assert body["finalDecision"] == "FAIL"
    assert "face" in body["reason"].lower()


# ─────────────────────────────────────────────────────
# [FN-03/04] Head rotation metadata
# ─────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_head_rotation_false_when_not_passed():
    """headLeftResult/headRightResult should be False when flags not sent"""
    with patch("api.router.extract_text", return_value=MOCK_OCR), \
         patch("api.router.verify_faces", return_value=MOCK_FACE_PASS), \
         patch("api.router.check_liveness", return_value=MOCK_LIVENESS_PASS):

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post(
                "/internal/process-kyc",
                files={
                    "selfie": make_image_file(),
                    "idDocument": make_image_file()
                },
                data={"headLeftPassed": "false", "headRightPassed": "false"}
            )

    body = res.json()
    assert body["headLeftResult"] is False
    assert body["headRightResult"] is False
