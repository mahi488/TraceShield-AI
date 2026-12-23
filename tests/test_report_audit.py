
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, func, create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend import reports as reports_module
from backend.auth import get_current_user
from backend.database import Base, get_db
from backend.main import app
from backend.models import (
    AuditLog,
    Company,
    Detection,
    Report,
    Scan,
    User,
)


@pytest.fixture
def report_api(tmp_path, monkeypatch):
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    Base.metadata.create_all(bind=engine)

    testing_session = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    db = testing_session()

    company_a = Company(name="Report Test Organization A")
    company_b = Company(name="Report Test Organization B")

    db.add_all([company_a, company_b])
    db.flush()

    admin = User(
        email="report-admin@test.com",
        password_hash="test-hash",
        full_name="Report Administrator",
        role="Administrator",
        is_admin=True,
        is_active=True,
        company_id=company_a.id,
    )

    outside_user = User(
        email="outside-report@test.com",
        password_hash="test-hash",
        full_name="Outside User",
        role="Employee",
        is_admin=False,
        is_active=True,
        company_id=company_b.id,
    )

    db.add_all([admin, outside_user])
    db.flush()

    scan = Scan(
        user_id=admin.id,
        company_id=company_a.id,
        status="completed",
        total_files=1,
        risk_score=25.0,
        risk_level="MEDIUM",
    )

    outside_scan = Scan(
        user_id=outside_user.id,
        company_id=company_b.id,
        status="completed",
        total_files=1,
        risk_score=10.0,
        risk_level="LOW",
    )

    db.add_all([scan, outside_scan])
    db.flush()

    detection = Detection(
        scan_id=scan.id,
        file_name="employee.txt",
        detection_type="EMAIL",
        masked_value="m***@example.com",
        severity="LOW",
        confidence=0.95,
        description="Email address detected",
        evidence_json={},
    )

    db.add(detection)
    db.commit()

    report_directory = tmp_path / "generated_reports"
    report_directory.mkdir()

    monkeypatch.setattr(
        reports_module,
        "REPORTS_DIR",
        report_directory,
    )

    actor = {"user_id": admin.id}

    def override_get_db():
        yield db

    def override_current_user():
        return db.get(User, actor["user_id"])

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_current_user

    try:
        with TestClient(app) as client:
            yield {
                "client": client,
                "db": db,
                "actor": actor,
                "admin": admin,
                "outside_user": outside_user,
                "scan": scan,
                "outside_scan": outside_scan,
                "report_directory": report_directory,
            }
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_db, None)
        db.close()
        engine.dispose()


def test_report_creation_records_audit_event(report_api):
    client = report_api["client"]
    db = report_api["db"]
    scan = report_api["scan"]

    response = client.post(
        "/api/reports",
        json={
            "scan_id": scan.id,
            "title": "Privacy Assessment",
        },
    )

    assert response.status_code == 201

    report_data = response.json()["report"]

    report = db.get(Report, report_data["id"])
    assert report is not None
    assert Path(report.file_path).is_file()

    event = db.scalar(
        select(AuditLog).where(
            AuditLog.action == "REPORT_CREATED",
            AuditLog.target_id == str(report.id),
        )
    )

    assert event is not None
    assert event.company_id == report_api["admin"].company_id
    assert event.actor_user_id == report_api["admin"].id
    assert event.target_type == "report"
    assert event.outcome == "SUCCESS"
    assert event.details == {
        "scan_id": scan.id,
        "format": "PDF",
    }


def test_report_download_records_audit_event(report_api):
    client = report_api["client"]
    db = report_api["db"]
    scan = report_api["scan"]

    create_response = client.post(
        "/api/reports",
        json={"scan_id": scan.id},
    )

    assert create_response.status_code == 201

    report_id = create_response.json()["report"]["id"]

    response = client.get(
        f"/api/reports/{report_id}/download"
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")

    event = db.scalar(
        select(AuditLog).where(
            AuditLog.action == "REPORT_DOWNLOADED",
            AuditLog.target_id == str(report_id),
        )
    )

    assert event is not None
    assert event.actor_user_id == report_api["admin"].id
    assert event.details == {
        "scan_id": scan.id,
        "format": "PDF",
    }


def test_report_creation_rejects_another_company_scan(report_api):
    response = report_api["client"].post(
        "/api/reports",
        json={
            "scan_id": report_api["outside_scan"].id,
        },
    )

    assert response.status_code == 404

    assert report_api["db"].scalar(
        select(func.count()).select_from(Report)
    ) == 0

    assert report_api["db"].scalar(
        select(func.count()).select_from(AuditLog)
    ) == 0


def test_report_creation_rolls_back_when_audit_write_fails(
    report_api,
    monkeypatch,
):
    def fail_audit_write(*args, **kwargs):
        raise RuntimeError("Simulated audit failure")

    monkeypatch.setattr(
        reports_module,
        "record_audit_event",
        fail_audit_write,
    )

    response = report_api["client"].post(
        "/api/reports",
        json={
            "scan_id": report_api["scan"].id,
        },
    )

    assert response.status_code == 500

    assert report_api["db"].scalar(
        select(func.count()).select_from(Report)
    ) == 0

    assert report_api["db"].scalar(
        select(func.count()).select_from(AuditLog)
    ) == 0

    assert list(report_api["report_directory"].iterdir()) == []


def test_report_download_rejects_file_outside_report_directory(
    report_api,
    tmp_path,
):
    external_file = tmp_path / "outside.pdf"
    external_file.write_bytes(b"%PDF-test")

    report = Report(
        user_id=report_api["admin"].id,
        company_id=report_api["admin"].company_id,
        scan_id=report_api["scan"].id,
        title="External File Test",
        report_format="PDF",
        file_path=str(external_file),
    )

    report_api["db"].add(report)
    report_api["db"].commit()
    report_api["db"].refresh(report)

    response = report_api["client"].get(
        f"/api/reports/{report.id}/download"
    )

    assert response.status_code == 404

    assert report_api["db"].scalar(
        select(func.count()).select_from(AuditLog)
    ) == 0
