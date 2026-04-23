import re
import easyocr

# Initialize reader once
try:
    # use gpu=False if you don't have CUDA
    reader = easyocr.Reader(['en'], gpu=False)
except Exception as e:
    print(f"Warning: EasyOCR failed to initialize: {e}")
    reader = None

# Regex patterns for Indian IDs
REGEX_PAN = r'[A-Z]{5}[0-9]{4}[A-Z]{1}'
REGEX_AADHAAR = r'\b\d{4}\s?\d{4}\s?\d{4}\b'
REGEX_DOB = r'\b\d{2}[/-]\d{2}[/-]\d{4}\b'
# Simplifying name regex for capitalized words / usual name formats (heuristic fallback)
REGEX_NAME_HEURISTIC = r'^[A-Z][a-z]+(\s[A-Z][a-z]+)+$' 

def clean_text(text: str) -> str:
    # Clean up accidental noise
    return text.strip()

def extract_text(img_path: str):
    """
    Extracts text from an ID document using EasyOCR.
    Validates and structures data for Indian ID cards (PAN/Aadhaar).
    """
    if reader is None:
        return {"error": "OCR model not loaded."}
        
    try:
        results = reader.readtext(img_path)
        
        extracted_data = {
            "idType": "UNKNOWN",
            "idNumber": None,
            "idNumberConfidence": 0.0,
            "dob": None,
            "dobConfidence": 0.0,
            "name": None,
            "nameConfidence": 0.0,
            "rawText": []
        }
        
        raw_lines = []
        for (bbox, text, prob) in results:
            clean = clean_text(text)
            raw_lines.append({"text": clean, "confidence": prob})
            
            # --- Extract ID Number (PAN or Aadhaar) ---
            if not extracted_data["idNumber"]:
                pan_match = re.search(REGEX_PAN, clean, re.IGNORECASE)
                if pan_match:
                    extracted_data["idType"] = "PAN"
                    extracted_data["idNumber"] = pan_match.group(0).upper()
                    extracted_data["idNumberConfidence"] = prob
                    
                aadhaar_match = re.search(REGEX_AADHAAR, clean)
                if aadhaar_match:
                    extracted_data["idType"] = "AADHAAR"
                    extracted_data["idNumber"] = aadhaar_match.group(0).replace(" ", "")
                    extracted_data["idNumberConfidence"] = prob
            
            # --- Extract DOB ---
            if not extracted_data["dob"]:
                dob_match = re.search(REGEX_DOB, clean)
                if dob_match:
                    extracted_data["dob"] = dob_match.group(0)
                    extracted_data["dobConfidence"] = prob

            # --- Name Extraction Heuristic ---
            # Often the name is immediately before or after specific keywords 
            # Or formatted in Title Case / ALL CAPS spanning a line.
            # This is a basic generic heuristic checking for capitalized phrases.
            if not extracted_data["name"] and len(clean.split()) >= 2:
                if re.match(r'^[A-Z\s]+$', clean) and clean != "INCOME TAX DEPARTMENT" and "GOVT" not in clean: # fully capitalized, typical in PAN
                    extracted_data["name"] = clean
                    extracted_data["nameConfidence"] = prob
                    
        extracted_data["rawText"] = raw_lines
        return extracted_data
        
    except Exception as e:
        print(f"OCR error: {e}")
        return {"error": str(e)}
