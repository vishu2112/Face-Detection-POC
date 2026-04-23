from fastapi import FastAPI
from api.router import router

app = FastAPI(title="KYC AI processing Service")

app.include_router(router, prefix="/internal")

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "kyc-ai-service"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
