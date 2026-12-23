import pytest

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.main import app
from backend.database import Base, get_db
from backend.auth import get_current_user
from backend.models import AuditLog, Company, User


@pytest.fixture
def audit_api():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    Base.metadata.create_all(bind=engine)

    TestingSessionLocal = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    db = TestingSessionLocal()

    company_a = Company(name="Audit Organization A")
    company_b = Company(name="Audit Organization B")

    db.add_all([company_a, company_b])
    db.flush()

    admin = User(
        email="audit-admin@test-a.com",
        password_hash="test-hash",
        full_name="Audit Administrator",
        role="Administrator",
        is_admin=True,
        is_active=True,
        company_id=company_a.id,
    )

    analyst = User(
        email="audit-analyst@test-a.com",
        password_hash="test-hash",
        full_name="Audit Analyst",
        role="Security Analyst",
        is_admin=False,
        is_active=True,
        company_id=company_a.id,
    )

    manager = User(
        email="audit-manager@test-a.com",
        password_hash="test-hash",
        full_name="Audit Manager",
        role="Security Manager",
        is_admin=False,
        is_active=True,
        company_id=company_a.id,
    )

    employee = User(
        email="audit-employee@test-a.com",
        password_hash="test-hash",
        full_name="Audit Employee",
        role="Employee",
        is_admin=False,
        is_active=True,
        company_id=company_a.id,
    )

    outside_admin = User(
        email="outside-admin@test-b.com",
        password_hash="test-hash",
        full_name="Outside Administrator",
        role="Administrator",
        is_admin=True,
        is_active=True,
        company_id=company_b.id,
    )

    db.add_all([
        admin,
        analyst,
        manager,
        employee,
        outside_admin,
    ])
    db.flush()

    now = datetime.now(timezone.utc)

    events = [
        AuditLog(
            company_id=company_a.id,
            actor_user_id=admin.id,
            action="USER_ROLE_UPDATED",
            target_type="user",
            target_id="15",
            outcome="SUCCESS",
            details={"old_role": "Employee", "new_role": "Security Analyst"},
            created_at=now,
        ),
        AuditLog(
            company_id=company_a.id,
            actor_user_id=analyst.id,
            action="SCAN_COMPLETED",
            target_type="scan",
            target_id="22",
            outcome="SUCCESS",
            details={"risk_level": "LOW"},
            created_at=now - timedelta(hours=1),
        ),
        AuditLog(
            company_id=company_a.id,
            actor_user_id=manager.id,
            action="REPORT_CREATED",
            target_type="report",
            target_id="8",
            outcome="SUCCESS",
            details={"format": "PDF"},
            created_at=now - timedelta(days=2),
        ),
        AuditLog(
            company_id=company_b.id,
            actor_user_id=outside_admin.id,
            action="USER_ROLE_UPDATED",
            target_type="user",
            target_id="99",
            outcome="SUCCESS",
            details={"new_role": "Security Manager"},
            created_at=now,
        ),
    ]

    db.add_all(events)
    db.commit()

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
                "analyst": analyst,
                "manager": manager,
                "employee": employee,
                "outside_admin": outside_admin,
                "company_a": company_a,
                "company_b": company_b,
            }
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_db, None)
        db.close()
        engine.dispose()


def test_audit_endpoint_requires_authentication(audit_api):
    client = audit_api["client"]

    app.dependency_overrides.pop(get_current_user, None)

    response = client.get("/api/audit/logs")

    assert response.status_code == 401


def test_employee_cannot_view_audit_trail(audit_api):
    client = audit_api["client"]
    actor = audit_api["actor"]

    actor["user_id"] = audit_api["employee"].id

    response = client.get("/api/audit/logs")

    assert response.status_code == 403


@pytest.mark.parametrize("role_name", ["analyst", "manager", "admin"])
def test_authorized_security_roles_can_view_audit_trail(
    audit_api, role_name
):
    actor = audit_api["actor"]
    client = audit_api["client"]

    actor["user_id"] = audit_api[role_name].id

    response = client.get("/api/audit/logs")

    assert response.status_code == 200
    assert response.json()["pagination"]["total"] == 3


def test_audit_trail_is_limited_to_current_company(audit_api):
    response = audit_api["client"].get("/api/audit/logs")

    assert response.status_code == 200

    items = response.json()["items"]

    assert len(items) == 3
    assert all(
        item["actor_name"] != "Outside Administrator"
        for item in items
    )


def test_audit_filters_and_pagination(audit_api):
    client = audit_api["client"]

    response = client.get(
        "/api/audit/logs",
        params={
            "action": "SCAN",
            "outcome": "SUCCESS",
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["pagination"]["total"] == 1
    assert data["items"][0]["action"] == "SCAN_COMPLETED"

    response = client.get(
        "/api/audit/logs",
        params={"page": 1, "page_size": 1},
    )

    data = response.json()

    assert len(data["items"]) == 1
    assert data["pagination"]["total"] == 3
    assert data["pagination"]["has_next"] is True


def test_audit_actor_filter(audit_api):
    response = audit_api["client"].get(
        "/api/audit/logs",
        params={"actor": "Audit Analyst"},
    )

    assert response.status_code == 200

    items = response.json()["items"]

    assert len(items) == 1
    assert items[0]["actor_name"] == "Audit Analyst"


def test_audit_rejects_invalid_date_range(audit_api):
    response = audit_api["client"].get(
        "/api/audit/logs",
        params={
            "start_date": "2026-12-20",
            "end_date": "2026-12-10",
        },
    )

    assert response.status_code == 422


def test_audit_endpoint_has_no_mutation_routes():
    from backend.audit import router

    methods = {
        method
        for route in router.routes
        for method in route.methods
    }

    assert methods == {"GET"}
