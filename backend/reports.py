
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
from html import escape

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    PageBreak,
)

from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.database import get_db
from backend.auth import get_current_user
from backend.models import Report, Scan, Detection
from backend.dashboard import apply_scan_scope
from backend.audit_service import record_audit_event


router = APIRouter()

REPORTS_DIR = Path(__file__).resolve().parent / "generated_reports"
REPORTS_DIR.mkdir(parents=True, exist_ok=True)

MAX_PAGE_SIZE = 50


class ReportCreateRequest(BaseModel):
    scan_id: int = Field(gt=0)
    title: str | None = Field(default=None, max_length=200)


def get_accessible_scan(db: Session, scan_id: int, user):
    query = apply_scan_scope(db.query(Scan), user)
    scan = query.filter(Scan.id == scan_id).first()

    if not scan:
        raise HTTPException(
            status_code=404,
            detail="Scan not found or you do not have permission to access it.",
        )

    return scan


def safe_text(value, fallback="Not available"):
    if value is None or str(value).strip() == "":
        return fallback

    return escape(str(value))


def build_pdf(report_path: Path, scan: Scan, detections: list[Detection], title: str):
    styles = getSampleStyleSheet()

    styles.add(
        ParagraphStyle(
            name="ReportTitle",
            parent=styles["Title"],
            fontSize=21,
            leading=27,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#183B56"),
            spaceAfter=8,
        )
    )

    styles.add(
        ParagraphStyle(
            name="SectionHeading",
            parent=styles["Heading2"],
            fontSize=12,
            leading=16,
            textColor=colors.HexColor("#183B56"),
            spaceBefore=13,
            spaceAfter=7,
        )
    )

    styles.add(
        ParagraphStyle(
            name="SmallText",
            parent=styles["BodyText"],
            fontSize=8,
            leading=11,
        )
    )

    document = SimpleDocTemplate(
        str(report_path),
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=title,
        author="PRIVORA",
    )

    story = []

    story.append(Paragraph("PRIVORA", styles["ReportTitle"]))
    story.append(
        Paragraph(
            "Security Scan Assessment Report",
            styles["Heading2"],
        )
    )
    story.append(Spacer(1, 5 * mm))

    generated_at = datetime.now(timezone.utc).strftime(
        "%d %b %Y, %H:%M UTC"
    )

    summary_data = [
        ["Report title", safe_text(title)],
        ["Scan ID", str(scan.id)],
        ["Generated", generated_at],
        ["Scan date", str(scan.created_at or "Not available")],
        ["Scan status", safe_text(scan.status)],
        ["Files scanned", str(scan.total_files or 0)],
        ["Risk score", str(scan.risk_score if scan.risk_score is not None else 0)],
        ["Overall risk", safe_text(scan.risk_level)],
        ["Total recorded findings", str(len(detections))],
    ]

    summary_table = Table(
        summary_data,
        colWidths=[48 * mm, 112 * mm],
    )

    summary_table.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#EAF0F5")),
            ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#243746")),
            ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#D5DEE7")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 7),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ])
    )

    story.append(Paragraph("1. Scan Summary", styles["SectionHeading"]))
    story.append(summary_table)

    correlation_records = [
        item
        for item in detections
        if item.detection_type == "CROSS_ARTIFACT_CORRELATION"
    ]

    finding_records = [
        item
        for item in detections
        if item.detection_type != "CROSS_ARTIFACT_CORRELATION"
    ]

    story.append(
        Paragraph(
            "2. Sensitive Data Findings",
            styles["SectionHeading"],
        )
    )

    if not finding_records:
        story.append(
            Paragraph(
                "No individual sensitive-data findings were recorded for this scan.",
                styles["BodyText"],
            )
        )
    else:
        finding_rows = [
            ["Artifact", "Finding type", "Masked value", "Severity"]
        ]

        for item in finding_records:
            finding_rows.append([
                Paragraph(safe_text(item.file_name), styles["SmallText"]),
                Paragraph(safe_text(item.detection_type), styles["SmallText"]),
                Paragraph(safe_text(item.masked_value), styles["SmallText"]),
                safe_text(item.severity),
            ])

        findings_table = Table(
            finding_rows,
            repeatRows=1,
            colWidths=[43 * mm, 37 * mm, 48 * mm, 28 * mm],
        )

        findings_table.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#183B56")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#D5DEE7")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [
                    colors.white,
                    colors.HexColor("#F4F7FA"),
                ]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ])
        )

        story.append(findings_table)

    story.append(
        Paragraph(
            "3. Cross-Artifact Correlations",
            styles["SectionHeading"],
        )
    )

    if not correlation_records:
        story.append(
            Paragraph(
                "No cross-artifact correlations were recorded for this scan.",
                styles["BodyText"],
            )
        )
    else:
        for index, item in enumerate(correlation_records, start=1):
            evidence = item.evidence_json or {}

            related_files = evidence.get("related_files", [])
            evidence_types = evidence.get("evidence_types", [])

            story.append(
                Paragraph(
                    f"<b>Correlation {index}</b>",
                    styles["BodyText"],
                )
            )

            correlation_data = [
                ["Matched identity", safe_text(item.masked_value)],
                ["Risk level", safe_text(item.severity)],
                ["Match method", safe_text(item.description)],
                [
                    "Related artifacts",
                    safe_text(", ".join(map(str, related_files)), "Not available"),
                ],
                [
                    "Evidence types",
                    safe_text(", ".join(map(str, evidence_types)), "Not available"),
                ],
                [
                    "Confidence",
                    (
                        f"{float(item.confidence) * 100:.1f}%"
                        if item.confidence is not None
                        else "Not available"
                    ),
                ],
            ]

            correlation_table = Table(
                correlation_data,
                colWidths=[43 * mm, 117 * mm],
            )

            correlation_table.setStyle(
                TableStyle([
                    ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#EAF0F5")),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#D5DEE7")),
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 7),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ])
            )

            story.append(correlation_table)
            story.append(Spacer(1, 4 * mm))

    story.append(
        Paragraph(
            "4. Data Protection Note",
            styles["SectionHeading"],
        )
    )

    story.append(
        Paragraph(
            "This report is generated from the persisted scan records "
            "available to the authenticated PRIVORA user. "
            "Sensitive values are represented using masked data. "
            "Original uploaded file contents and unmasked sensitive "
            "values are not intentionally included in this report.",
            styles["BodyText"],
        )
    )

    story.append(Spacer(1, 5 * mm))
    story.append(
        Paragraph(
            "Generated by PRIVORA",
            styles["SmallText"],
        )
    )

    document.build(story)


@router.get("/reports")
def get_reports(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=MAX_PAGE_SIZE),
    search: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    query = (
        db.query(Report)
        .join(Scan, Report.scan_id == Scan.id)
    )

    query = apply_scan_scope(query, current_user)

    if search:
        query = query.filter(Report.title.ilike(f"%{search.strip()}%"))

    total = query.count()

    reports = (
        query.order_by(desc(Report.created_at), desc(Report.id))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    items = []

    for report in reports:
        scan = db.get(Scan, report.scan_id)

        items.append({
            "id": report.id,
            "title": report.title,
            "report_format": report.report_format,
            "scan_id": report.scan_id,
            "scan_risk_level": scan.risk_level if scan else None,
            "scan_risk_score": scan.risk_score if scan else None,
            "created_at": (
                report.created_at.isoformat()
                if report.created_at
                else None
            ),
        })

    return {
        "items": items,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total,
            "total_pages": max(1, (total + page_size - 1) // page_size),
            "has_next": page * page_size < total,
            "has_previous": page > 1,
        },
    }


@router.post("/reports", status_code=201)
def create_report(
    payload: ReportCreateRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    scan = get_accessible_scan(db, payload.scan_id, current_user)

    detections = (
        db.query(Detection)
        .filter(Detection.scan_id == scan.id)
        .order_by(Detection.created_at.asc(), Detection.id.asc())
        .all()
    )

    title = (
        payload.title.strip()
        if payload.title and payload.title.strip()
        else f"Security Assessment - Scan #{scan.id}"
    )

    report_id = uuid4().hex
    report_path = REPORTS_DIR / f"{report_id}.pdf"

    try:
        build_pdf(report_path, scan, detections, title)

        if not report_path.is_file() or report_path.stat().st_size == 0:
            raise RuntimeError("PDF generation did not produce a valid file.")

        report = Report(
            user_id=current_user.id,
            company_id=scan.company_id,
            scan_id=scan.id,
            title=title,
            report_format="PDF",
            file_path=str(report_path),
        )

        db.add(report)
        db.flush()

        record_audit_event(
            db=db,
            actor=current_user,
            action="REPORT_CREATED",
            target_type="report",
            target_id=report.id,
            details={
                "scan_id": scan.id,
                "format": "PDF",
            },
        )

        db.commit()
        db.refresh(report)

    except Exception as error:
        db.rollback()

        if report_path.exists():
            report_path.unlink()

        raise HTTPException(
            status_code=500,
            detail="Unable to generate and save the report.",
        ) from error

    return {
        "message": "PDF report generated successfully.",
        "report": {
            "id": report.id,
            "title": report.title,
            "report_format": report.report_format,
            "scan_id": report.scan_id,
            "created_at": (
                report.created_at.isoformat()
                if report.created_at
                else None
            ),
        },
    }


@router.get("/reports/{report_id}/download")
def download_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    query = (
        db.query(Report)
        .join(Scan, Report.scan_id == Scan.id)
    )

    query = apply_scan_scope(query, current_user)

    report = query.filter(Report.id == report_id).first()

    if not report:
        raise HTTPException(
            status_code=404,
            detail="Report not found or you do not have permission to access it.",
        )

    if not report.file_path:
        raise HTTPException(
            status_code=404,
            detail="Report file is unavailable.",
        )

    report_path = Path(report.file_path).resolve()

    if report_path.parent != REPORTS_DIR.resolve():
        raise HTTPException(
            status_code=404,
            detail="Report file is unavailable.",
        )

    if not report_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Report file is missing.",
        )

    filename = f"PRIVORA_Report_{report.id}.pdf"

    try:
        record_audit_event(
            db=db,
            actor=current_user,
            action="REPORT_DOWNLOADED",
            target_type="report",
            target_id=report.id,
            details={
                "scan_id": report.scan_id,
                "format": "PDF",
            },
        )

        db.commit()

    except Exception as error:
        db.rollback()

        raise HTTPException(
            status_code=500,
            detail="Unable to record the report download.",
        ) from error

    return FileResponse(
        path=str(report_path),
        media_type="application/pdf",
        filename=filename,
    )