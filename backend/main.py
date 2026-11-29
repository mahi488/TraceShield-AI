
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.upload import router as upload_router
from backend.auth import router as auth_router


app = FastAPI(
    title="TraceShield AI",
    description="AI-powered Cross-Artifact Privacy Leak Detection and Prevention System",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        "https://trace-shield-ai-sand.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["*"],
)

app.include_router(upload_router, prefix="/api", tags=["File Upload"])
app.include_router(auth_router, prefix="/api")


@app.get("/")
def home():
    return {
        "project": "TraceShield AI",
        "message": "Backend is running successfully!",
        "status": "active"
    }


@app.get("/health")
def health_check():
    return {"status": "healthy"}
