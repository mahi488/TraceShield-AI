from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.upload import router as upload_router
from backend.auth import router as auth_router
from backend.dashboard import router as dashboard_router
from backend.reports import router as reports_router
from backend.notifications import router as notifications_router
from backend.admin import router as admin_router
from backend.audit import router as audit_router


app = FastAPI(
    title="TraceShield AI",
    description="AI-powered Cross-Artifact Privacy Leak Detection and Prevention System",
    version="1.0.0",
)


# --------------------------------------------------
# CORS CONFIGURATION
# --------------------------------------------------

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
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH"],
    allow_headers=["*"],
)


# --------------------------------------------------
# API ROUTERS
# --------------------------------------------------

app.include_router(
    upload_router,
    prefix="/api",
    tags=["File Upload"],
)

app.include_router(
    auth_router,
    prefix="/api",
)

app.include_router(
    dashboard_router,
    prefix="/api",
    tags=["Dashboard"],
)

app.include_router(
    reports_router,
    prefix="/api",
    tags=["Reports"],
)

app.include_router(
    notifications_router,
    prefix="/api",
    tags=["Notifications"],
)

app.include_router(
    admin_router,
    prefix="/api",
)

app.include_router(
    audit_router,
    prefix="/api",
)


# --------------------------------------------------
# ROOT ENDPOINT
# --------------------------------------------------

@app.get("/")
def home():
    return {
        "project": "TraceShield AI",
        "message": "Backend is running successfully!",
        "status": "active",
    }


# --------------------------------------------------
# HEALTH CHECK
# --------------------------------------------------

@app.get("/health")
def health_check():
    return {"status": "healthy"}