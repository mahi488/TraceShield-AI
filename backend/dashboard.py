
from math import ceil

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from backend.auth import get_current_user
from backend.database import get_db
from backend.models import Scan, Detection


router = APIRouter()

SECURITY_ROLES = {
    "security analyst",
    "security manager",
}

RISK_LEVELS = {
    "CRITICAL",
    "HIGH",
    "MEDIUM",
    "LOW",
}

CORRELATION_TYPE = "CROSS_ARTIFACT_CORRELATION"


# ==========================================================
# ACCESS CONTROL
# ==========================================================

def can_view_company_scans(current_user) -> bool:
    """Check whether the user has company-level dashboard access."""

    role = (current_user.role or "").strip().lower()

    return current_user.is_admin or role in SECURITY_ROLES


def apply_scan_scope(query, current_user):
    """
    Administrators and security roles can view scans belonging
    to their company. Other users can view only their own scans.
    """

    if (
        can_view_company_scans(current_user)
        and current_user.company_id is not None
    ):
        return query.filter(
            Scan.company_id == current_user.company_id
        )

    return query.filter(
        Scan.user_id == current_user.id
    )


def apply_detection_scope(query, current_user):
    """Apply the same access boundary to detection records."""

    query = query.join(
        Scan,
        Detection.scan_id == Scan.id,
    )

    if (
        can_view_company_scans(current_user)
        and current_user.company_id is not None
    ):
        return query.filter(
            Scan.company_id == current_user.company_id
        )

    return query.filter(
        Scan.user_id == current_user.id
    )


# ==========================================================
# SERIALIZATION
# ==========================================================

def serialize_scan(scan, detections_count=0):
    """Convert a Scan database record into API response data."""

    return {
        "scan_id": scan.id,
        "created_at": (
            scan.created_at.isoformat()
            if scan.created_at
            else None
        ),
        "total_files": scan.total_files,
        "risk_score": scan.risk_score,
        "risk_level": (scan.risk_level or "LOW").upper(),
        "detections_count": detections_count,
        "status": scan.status,
    }


def serialize_detection(detection):
    """Return safe detection details without exposing raw evidence."""

    return {
        "id": detection.id,
        "file_name": detection.file_name,
        "detection_type": detection.detection_type,
        "masked_value": detection.masked_value,
        "severity": detection.severity,
        "confidence": detection.confidence,
        "description": detection.description,
        "created_at": (
            detection.created_at.isoformat()
            if detection.created_at
            else None
        ),
    }


# ==========================================================
# 1. DASHBOARD OVERVIEW
# ==========================================================

@router.get("/dashboard/overview")
def get_dashboard_overview(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Return real dashboard metrics for the authenticated user."""

    scans_query = apply_scan_scope(
        db.query(Scan),
        current_user,
    )

    completed_scans_query = scans_query.filter(
        Scan.status == "completed"
    )

    total_scans = completed_scans_query.count()

    files_scanned = (
        completed_scans_query
        .with_entities(
            func.coalesce(func.sum(Scan.total_files), 0)
        )
        .scalar()
        or 0
    )

    detections_query = apply_detection_scope(
        db.query(Detection),
        current_user,
    )

    findings_detected = (
        detections_query
        .filter(
            Detection.detection_type != CORRELATION_TYPE
        )
        .count()
    )

    correlations_identified = (
        detections_query
        .filter(
            Detection.detection_type == CORRELATION_TYPE
        )
        .count()
    )

    risk_rows = (
        completed_scans_query
        .with_entities(
            Scan.risk_level,
            func.count(Scan.id),
        )
        .group_by(Scan.risk_level)
        .all()
    )

    risk_distribution = {
        "CRITICAL": 0,
        "HIGH": 0,
        "MEDIUM": 0,
        "LOW": 0,
    }

    for risk_level, count in risk_rows:
        normalized_level = (risk_level or "LOW").upper()

        if normalized_level in risk_distribution:
            risk_distribution[normalized_level] = count

    recent_scan_records = (
        completed_scans_query
        .order_by(
            Scan.created_at.desc(),
            Scan.id.desc(),
        )
        .limit(8)
        .all()
    )

    recent_scan_ids = [
        scan.id for scan in recent_scan_records
    ]

    detection_counts = {}

    if recent_scan_ids:
        detection_count_rows = (
            apply_detection_scope(
                db.query(
                    Detection.scan_id,
                    func.count(Detection.id),
                ),
                current_user,
            )
            .filter(
                Detection.scan_id.in_(recent_scan_ids),
                Detection.detection_type != CORRELATION_TYPE,
            )
            .group_by(Detection.scan_id)
            .all()
        )

        detection_counts = {
            scan_id: count
            for scan_id, count in detection_count_rows
        }

    recent_scans = [
        serialize_scan(
            scan,
            detection_counts.get(scan.id, 0),
        )
        for scan in recent_scan_records
    ]

    return {
        "summary": {
            "total_scans": total_scans,
            "files_scanned": int(files_scanned),
            "findings_detected": findings_detected,
            "correlations_identified": correlations_identified,
        },
        "risk_distribution": risk_distribution,
        "recent_scans": recent_scans,
    }


# ==========================================================
# 2. SCAN HISTORY
# ==========================================================

@router.get("/dashboard/scans")
def get_scan_history(
    search: str | None = Query(default=None, max_length=255),
    risk_level: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Return paginated scan history for the authenticated user."""

    scans_query = apply_scan_scope(
        db.query(Scan),
        current_user,
    ).filter(
        Scan.status == "completed"
    )

    if risk_level:
        normalized_risk = risk_level.strip().upper()

        if normalized_risk not in RISK_LEVELS:
            raise HTTPException(
                status_code=400,
                detail="Invalid risk level.",
            )

        scans_query = scans_query.filter(
            func.upper(Scan.risk_level) == normalized_risk
        )

    if search and search.strip():
        search_text = search.strip()
        search_conditions = []

        if search_text.isdigit():
            search_conditions.append(
                Scan.id == int(search_text)
            )

        matching_scan_ids = (
            apply_detection_scope(
                db.query(Detection.scan_id),
                current_user,
            )
            .filter(
                Detection.file_name.ilike(
                    f"%{search_text}%"
                )
            )
            .distinct()
        )

        search_conditions.append(
            Scan.id.in_(matching_scan_ids)
        )

        scans_query = scans_query.filter(
            or_(*search_conditions)
        )

    total_items = scans_query.count()

    total_pages = max(
        1,
        ceil(total_items / page_size),
    )

    scan_records = (
        scans_query
        .order_by(
            Scan.created_at.desc(),
            Scan.id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    scan_ids = [scan.id for scan in scan_records]
    detection_counts = {}

    if scan_ids:
        detection_rows = (
            apply_detection_scope(
                db.query(
                    Detection.scan_id,
                    func.count(Detection.id),
                ),
                current_user,
            )
            .filter(
                Detection.scan_id.in_(scan_ids),
                Detection.detection_type != CORRELATION_TYPE,
            )
            .group_by(Detection.scan_id)
            .all()
        )

        detection_counts = {
            scan_id: count
            for scan_id, count in detection_rows
        }

    items = [
        serialize_scan(
            scan,
            detection_counts.get(scan.id, 0),
        )
        for scan in scan_records
    ]

    return {
        "items": items,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_next": page < total_pages,
            "has_previous": page > 1,
        },
    }


# ==========================================================
# 3. INDIVIDUAL SCAN DETAILS
# ==========================================================

@router.get("/dashboard/scans/{scan_id}")
def get_scan_details(
    scan_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Return findings and correlations for one authorized scan."""

    scan = apply_scan_scope(
        db.query(Scan),
        current_user,
    ).filter(
        Scan.id == scan_id
    ).first()

    if not scan:
        raise HTTPException(
            status_code=404,
            detail="Scan not found.",
        )

    detections = (
        db.query(Detection)
        .filter(
            Detection.scan_id == scan.id
        )
        .order_by(
            Detection.created_at.asc(),
            Detection.id.asc(),
        )
        .all()
    )

    findings = []
    correlations = []

    for detection in detections:
        serialized = serialize_detection(detection)

        if detection.detection_type == CORRELATION_TYPE:
            correlations.append(serialized)
        else:
            findings.append(serialized)

    return {
        "scan": serialize_scan(
            scan,
            len(findings),
        ),
        "findings": findings,
        "correlations": correlations,
    }


# ==========================================================
# 4. CROSS-ARTIFACT CORRELATIONS
# ==========================================================

@router.get("/dashboard/correlations")
def get_correlations(
    search: str | None = Query(default=None, max_length=255),
    risk_level: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Return saved cross-artifact relationships for authorized scans."""

    query = apply_detection_scope(
        db.query(Detection),
        current_user,
    ).filter(
        Detection.detection_type == CORRELATION_TYPE
    )

    if risk_level:
        normalized_risk = risk_level.strip().upper()

        if normalized_risk not in RISK_LEVELS:
            raise HTTPException(
                status_code=400,
                detail="Invalid risk level.",
            )

        query = query.filter(
            func.upper(Detection.severity) == normalized_risk
        )

    if search and search.strip():
        search_text = search.strip()

        query = query.filter(
            or_(
                Detection.masked_value.ilike(f"%{search_text}%"),
                Detection.file_name.ilike(f"%{search_text}%"),
                Detection.description.ilike(f"%{search_text}%"),
            )
        )

    total_items = query.count()

    risk_rows = (
        apply_detection_scope(
            db.query(
                Detection.severity,
                func.count(Detection.id),
            ),
            current_user,
        )
        .filter(
            Detection.detection_type == CORRELATION_TYPE
        )
        .group_by(Detection.severity)
        .all()
    )

    risk_distribution = {
        "CRITICAL": 0,
        "HIGH": 0,
        "MEDIUM": 0,
        "LOW": 0,
    }

    for severity, count in risk_rows:
        level = (severity or "LOW").upper()

        if level in risk_distribution:
            risk_distribution[level] += count

    records = (
        query
        .order_by(
            Detection.created_at.desc(),
            Detection.id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    items = []

    for detection in records:
        evidence = detection.evidence_json or {}

        if not isinstance(evidence, dict):
            evidence = {}

        related_files = evidence.get("related_files") or []
        if not isinstance(related_files, list):
            related_files = []

        evidence_types = evidence.get("evidence_types") or []
        if not isinstance(evidence_types, list):
            evidence_types = []

        evidence_sources = evidence.get("evidence_sources") or {}
        if not isinstance(evidence_sources, dict):
            evidence_sources = {}

        items.append({
            "id": detection.id,
            "scan_id": detection.scan_id,
            "identity": detection.masked_value,
            "related_files": related_files,
            "evidence_types": evidence_types,
            "evidence_sources": evidence_sources,
            "match_method": detection.description,
            "confidence": detection.confidence,
            "confidence_label": evidence.get("confidence_label"),
            "risk_level": (detection.severity or "LOW").upper(),
            "created_at": (
                detection.created_at.isoformat()
                if detection.created_at
                else None
            ),
        })

    total_pages = max(
        1,
        ceil(total_items / page_size),
    )

    return {
        "summary": {
            "total_correlations": sum(risk_distribution.values()),
            "risk_distribution": risk_distribution,
        },
        "items": items,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
            "has_next": page < total_pages,
            "has_previous": page > 1,
        },
    }
