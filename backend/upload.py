
from pathlib import Path
from typing import Annotated
import re

from fastapi import (
    APIRouter,
    UploadFile as FastAPIUploadFile,
    File,
    HTTPException,
    Depends,
)
from fastapi.responses import FileResponse
from pydantic import WithJsonSchema
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import Scan, Detection, Notification, RedactedFile
from backend.auth import get_current_user
from backend.audit_service import record_audit_event

from detection_engine.extractor import extract_text
from detection_engine.detector import detect_sensitive_data
from correlation_engine.correlator import correlate_artifacts
from ai_engine.risk_classifier import classify_risk
from prevention_engine.redactor import redact_sensitive_data
from prevention_engine.file_manager import (
    save_redacted_file,
    get_redacted_file,
)


UploadFile = Annotated[
    FastAPIUploadFile,
    WithJsonSchema({"type": "string", "format": "binary"}),
]

router = APIRouter()

ALLOWED_EXTENSIONS = {
    ".pdf", ".txt", ".csv", ".json",
    ".py", ".js", ".java", ".log",
}

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_FILES_PER_REQUEST = 10


def sanitize_filename(filename: str) -> str:
    """Remove directory components and unsafe control characters."""

    filename = filename.replace("\\", "/")
    filename = filename.rsplit("/", 1)[-1]
    filename = re.sub(r"[\x00-\x1f\x7f]", "", filename)
    filename = filename.strip(" .")

    if not filename:
        raise ValueError("Invalid filename")

    return filename[:255]


def mask_value(value: str) -> str:
    """Mask sensitive values before returning or storing them."""

    if "@" in value:
        local, domain = value.split("@", 1)
        return local[:1] + "***@" + domain

    if len(value) <= 4:
        return "*" * len(value)

    return value[:2] + "*" * (len(value) - 2)


def get_detection_severity(detection_type: str) -> str:
    """Use the existing risk classifier for a single detection."""

    assessment = classify_risk(
        evidence_types=[detection_type],
        related_file_count=1,
    )

    return assessment["risk_level"]


def persist_scan(
    db: Session,
    user,
    results: list,
    correlations: list,
) -> tuple[int, dict]:
    """
    Save a completed scan, its masked findings,
    correlations, notification, and audit event.

    Raw extracted file contents and unmasked sensitive
    values are never written to the database.
    """

    all_detection_types = []
    related_file_names = set()

    for result in results:
        related_file_names.add(result["filename"])

        for finding in result["findings"]:
            all_detection_types.append(finding["type"])

    for correlation in correlations:
        all_detection_types.extend(correlation["evidence_types"])
        related_file_names.update(correlation["related_files"])

    risk_assessment = classify_risk(
        evidence_types=all_detection_types,
        related_file_count=len(related_file_names),
    )

    scan = Scan(
        user_id=user.id,
        company_id=user.company_id,
        status="completed",
        total_files=len(results),
        risk_score=float(risk_assessment["risk_score"]),
        risk_level=risk_assessment["risk_level"],
    )

    try:
        db.add(scan)
        db.flush()

        redacted_file_records = [
            RedactedFile(
                file_id=result["redacted_file_id"],
                scan_id=scan.id,
                user_id=user.id,
                company_id=user.company_id,
            )
            for result in results
        ]
        if redacted_file_records:
            db.add_all(redacted_file_records)

        detection_records = []

        # Save individual sensitive-data findings.
        for result in results:
            for finding in result["findings"]:
                detection_records.append(
                    Detection(
                        scan_id=scan.id,
                        file_name=result["filename"],
                        detection_type=finding["type"],
                        masked_value=finding["masked_value"],
                        severity=get_detection_severity(
                            finding["type"]
                        ),
                        description=(
                            f"{finding['type']} detected in "
                            f"{result['filename']}"
                        ),
                        evidence_json={
                            "start": finding["start"],
                            "end": finding["end"],
                        },
                    )
                )

        # Save cross-artifact correlations.
        for correlation in correlations:
            detection_records.append(
                Detection(
                    scan_id=scan.id,
                    file_name=", ".join(
                        correlation["related_files"]
                    )[:255],
                    detection_type="CROSS_ARTIFACT_CORRELATION",
                    masked_value=correlation["matched_identity"],
                    severity=correlation["risk_level"],
                    confidence=correlation.get(
                        "identity_match_confidence"
                    ),
                    description=correlation["match_method"],
                    evidence_json={
                        "related_files": correlation["related_files"],
                        "evidence_types": correlation["evidence_types"],
                        "evidence_sources": correlation["evidence_sources"],
                        "confidence_label": correlation.get(
                            "confidence_label"
                        ),
                    },
                )
            )

        if detection_records:
            db.add_all(detection_records)

        # --------------------------------------------------
        # CREATE AUTOMATIC SCAN NOTIFICATION
        # --------------------------------------------------

        finding_count = sum(
            len(result["findings"])
            for result in results
        )

        correlation_count = len(correlations)

        risk_level = str(
            risk_assessment["risk_level"]
        ).upper()

        if risk_level in {"CRITICAL", "HIGH"}:
            notification_type = "ALERT"
            title = f"{risk_level} risk detected in your scan"

        elif finding_count or correlation_count:
            notification_type = "INFO"
            title = "Security scan completed"

        else:
            notification_type = "SUCCESS"
            title = "No sensitive exposures detected"

        message = (
            f"Scanned {len(results)} file(s). "
            f"Found {finding_count} sensitive finding(s) "
            f"and {correlation_count} cross-artifact "
            f"correlation(s). Overall risk: {risk_level}."
        )

        db.add(
            Notification(
                user_id=user.id,
                title=title,
                message=message,
                notification_type=notification_type,
                is_read=False,
            )
        )

        # --------------------------------------------------
        # RECORD SECURITY AUDIT EVENT
        # --------------------------------------------------

        record_audit_event(
            db=db,
            actor=user,
            action="SCAN_COMPLETED",
            target_type="SCAN",
            target_id=scan.id,
            details={
                "file_count": len(results),
                "finding_count": finding_count,
                "correlation_count": correlation_count,
                "risk_score": float(risk_assessment["risk_score"]),
                "risk_level": risk_level,
            },
        )

        # Commit scan, detections, notification, and audit event together.
        db.commit()
        db.refresh(scan)

        return scan.id, risk_assessment

    except Exception:
        db.rollback()
        raise


@router.post("/upload")
async def upload_files(
    files: Annotated[list[UploadFile], File(...)],
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if len(files) > MAX_FILES_PER_REQUEST:
        raise HTTPException(
            status_code=413,
            detail="A maximum of 10 files can be uploaded at once",
        )

    results = []
    correlation_artifacts = []

    for file in files:
        try:
            filename = sanitize_filename(file.filename or "")

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            )

        extension = Path(filename).suffix.lower()

        if extension not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail="Unsupported file type",
            )

        content = await file.read(MAX_FILE_SIZE + 1)

        if not content:
            raise HTTPException(
                status_code=400,
                detail="Uploaded file is empty",
            )

        if len(content) > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=413,
                detail="File exceeds 10 MB limit",
            )

        try:
            extracted_text = extract_text(content, filename)

            findings = detect_sensitive_data(extracted_text)

            redacted_content = redact_sensitive_data(
                extracted_text,
                findings,
            )

            file_id, saved_path = save_redacted_file(
                redacted_content
            )

            correlation_artifacts.append({
                "filename": filename,
                "text": extracted_text,
            })

        except ValueError as error:
            raise HTTPException(
                status_code=400,
                detail=str(error),
            )

        safe_findings = [
            {
                "type": item["type"],
                "masked_value": mask_value(item["value"]),
                "start": item["start"],
                "end": item["end"],
            }
            for item in findings
        ]

        results.append({
            "filename": filename,
            "size_bytes": len(content),
            "extracted_characters": len(extracted_text),
            "sensitive_findings_count": len(findings),
            "findings": safe_findings,
            "redacted_content": redacted_content,
            "redacted_file_id": file_id,
            "download_url": f"/api/redacted/{file_id}",
            "status": "scanned, redacted and saved successfully",
        })

    correlations = correlate_artifacts(correlation_artifacts)

    for correlation in correlations:
        risk_assessment = classify_risk(
            correlation["evidence_types"],
            len(correlation["related_files"]),
        )

        correlation.update(risk_assessment)

    try:
        scan_id, overall_risk = persist_scan(
            db=db,
            user=current_user,
            results=results,
            correlations=correlations,
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=(
                "The scan was processed, but its database "
                "record could not be saved."
            ),
        ) from error

    return {
        "scan_id": scan_id,
        "total_files": len(results),
        "files": results,
        "cross_artifact_correlations": correlations,
        "total_correlations": len(correlations),
        "risk_score": overall_risk["risk_score"],
        "risk_level": overall_risk["risk_level"],
        "risk_explanations": overall_risk.get(
            "explanations", []
        ),
        "recommended_actions": overall_risk.get(
            "recommended_actions", []
        ),
    }


@router.get("/redacted/{file_id}")
def download_redacted_file(
    file_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Download a redacted file only when the requester is authorized."""

    if not re.fullmatch(r"[a-f0-9]{32}", file_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid redacted file ID",
        )

    redacted_file = (
        db.query(RedactedFile)
        .filter(RedactedFile.file_id == file_id)
        .first()
    )

    # Do not reveal whether a file exists to unauthorized users.
    if redacted_file is None:
        raise HTTPException(
            status_code=404,
            detail="Redacted file not found",
        )

    is_owner = redacted_file.user_id == current_user.id
    can_view_company_file = (
        redacted_file.company_id is not None
        and current_user.company_id == redacted_file.company_id
        and (
            bool(current_user.is_admin)
            or current_user.role in {
                "Security Analyst",
                "Security Manager",
            }
        )
    )

    if not (is_owner or can_view_company_file):
        raise HTTPException(
            status_code=404,
            detail="Redacted file not found",
        )

    try:
        file_path = get_redacted_file(file_id)
    except FileNotFoundError:
        raise HTTPException(
            status_code=404,
            detail="Redacted file not found",
        )

    return FileResponse(
        path=file_path,
        media_type="text/plain",
        filename=f"redacted_{file_id}.txt",
    )

