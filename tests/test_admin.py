import pytest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.main import app
from backend.database import Base, get_db
from backend.auth import get_current_user
from backend.models import ApprovedEmail, Company, User


@pytest.fixture
def admin_api():
    # Create a temporary in-memory SQLite database.
    # This does not connect to the project's PostgreSQL database.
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

    # Create two separate organizations.
    company_a = Company(name="Test Organization A")
    company_b = Company(name="Test Organization B")

    db.add_all([company_a, company_b])
    db.flush()

    # Administrator for Organization A.
    admin = User(
        email="admin@test-a.com",
        password_hash="test-hash",
        full_name="Test Administrator",
        role="Administrator",
        is_admin=True,
        is_active=True,
        company_id=company_a.id,
    )

    # Ordinary employee in Organization A.
    employee = User(
        email="employee@test-a.com",
        password_hash="test-hash",
        full_name="Test Employee",
        role="Employee",
        is_admin=False,
        is_active=True,
        company_id=company_a.id,
    )

    # Security Manager in Organization A.
    security_manager = User(
        email="manager@test-a.com",
        password_hash="test-hash",
        full_name="Test Security Manager",
        role="Security Manager",
        is_admin=False,
        is_active=True,
        company_id=company_a.id,
    )

    # User belonging to a different organization.
    outside_user = User(
        email="employee@test-b.com",
        password_hash="test-hash",
        full_name="Outside Employee",
        role="Employee",
        is_admin=False,
        is_active=True,
        company_id=company_b.id,
    )

    # Second administrator for role-protection tests.
    second_admin = User(
        email="admin2@test-a.com",
        password_hash="test-hash",
        full_name="Second Administrator",
        role="Administrator",
        is_admin=True,
        is_active=True,
        company_id=company_a.id,
    )

    db.add_all([
        admin,
        employee,
        security_manager,
        outside_user,
        second_admin,
    ])
    db.commit()

    # Select which test user acts as the authenticated user.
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
                "employee": employee,
                "security_manager": security_manager,
                "outside_user": outside_user,
                "second_admin": second_admin,
            }
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_db, None)
        db.close()
        engine.dispose()


def test_admin_endpoint_requires_authentication(admin_api):
    client = admin_api["client"]

    # Restore real authentication for this request.
    app.dependency_overrides.pop(get_current_user, None)

    response = client.get("/api/admin/users")

    assert response.status_code == 401


def test_non_admin_cannot_access_admin_endpoints(admin_api):
    client = admin_api["client"]
    actor = admin_api["actor"]
    security_manager = admin_api["security_manager"]

    actor["user_id"] = security_manager.id

    response = client.get("/api/admin/users")

    assert response.status_code == 403


def test_admin_user_list_is_limited_to_own_company(admin_api):
    client = admin_api["client"]

    response = client.get("/api/admin/users")

    assert response.status_code == 200

    emails = {
        item["email"]
        for item in response.json()["items"]
    }

    assert "admin@test-a.com" in emails
    assert "employee@test-a.com" in emails
    assert "employee@test-b.com" not in emails


def test_admin_cannot_update_user_in_another_company(admin_api):
    client = admin_api["client"]
    outside_user = admin_api["outside_user"]

    response = client.patch(
        f"/api/admin/users/{outside_user.id}",
        json={"is_active": False},
    )

    assert response.status_code == 404


def test_invalid_role_is_rejected(admin_api):
    client = admin_api["client"]
    employee = admin_api["employee"]

    response = client.patch(
        f"/api/admin/users/{employee.id}",
        json={"role": "Administrator"},
    )

    assert response.status_code == 400


def test_administrator_role_cannot_be_changed(admin_api):
    client = admin_api["client"]
    second_admin = admin_api["second_admin"]

    response = client.patch(
        f"/api/admin/users/{second_admin.id}",
        json={"role": "Employee"},
    )

    assert response.status_code == 403


def test_admin_cannot_deactivate_own_account(admin_api):
    client = admin_api["client"]
    admin = admin_api["admin"]

    response = client.patch(
        f"/api/admin/users/{admin.id}",
        json={"is_active": False},
    )

    assert response.status_code == 400


def test_admin_can_assign_an_allowed_security_role(admin_api):
    client = admin_api["client"]
    employee = admin_api["employee"]

    response = client.patch(
        f"/api/admin/users/{employee.id}",
        json={"role": "Security Analyst"},
    )

    assert response.status_code == 200
    assert response.json()["user"]["role"] == "Security Analyst"


def test_admin_can_add_and_revoke_approved_email(admin_api):
    client = admin_api["client"]

    create_response = client.post(
        "/api/admin/approved-emails",
        json={"email": "new.employee@test-a.com"},
    )

    assert create_response.status_code == 201

    approval_id = create_response.json()["approved_email"]["id"]

    assert (
        create_response.json()["approved_email"]["is_active"]
        is True
    )

    revoke_response = client.delete(
        f"/api/admin/approved-emails/{approval_id}"
    )

    assert revoke_response.status_code == 200
    assert (
        revoke_response.json()["approved_email"]["is_active"]
        is False
    )


def test_non_admin_cannot_add_approved_email(admin_api):
    client = admin_api["client"]
    actor = admin_api["actor"]
    security_manager = admin_api["security_manager"]

    actor["user_id"] = security_manager.id

    response = client.post(
        "/api/admin/approved-emails",
        json={"email": "unauthorized@test-a.com"},
    )

    assert response.status_code == 403
def test_last_active_admin_cannot_be_deactivated(admin_api):
    client = admin_api["client"]
    admin = admin_api["admin"]
    second_admin = admin_api["second_admin"]
    db = admin_api["db"]

    admin.is_active = False
    db.commit()

    response = client.patch(
        f"/api/admin/users/{second_admin.id}",
        json={"is_active": False},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == (
        "The last active administrator cannot be deactivated"
    )
    assert second_admin.is_active is True

def test_admin_cannot_approve_email_assigned_to_another_company(admin_api):
    client = admin_api["client"]
    db = admin_api["db"]
    outside_user = admin_api["outside_user"]

    approval = ApprovedEmail(
        email="external@test-b.com",
        company_id=outside_user.company_id,
        is_active=True,
    )
    db.add(approval)
    db.commit()

    response = client.post(
        "/api/admin/approved-emails",
        json={"email": "external@test-b.com"},
    )

    assert response.status_code == 409


def test_admin_cannot_grant_administrator_privileges(admin_api):
    client = admin_api["client"]
    employee = admin_api["employee"]

    response = client.patch(
        f"/api/admin/users/{employee.id}",
        json={"is_admin": True},
    )

    assert response.status_code == 422
    assert employee.is_admin is False


def test_admin_cannot_submit_empty_user_update(admin_api):
    client = admin_api["client"]
    employee = admin_api["employee"]

    response = client.patch(
        f"/api/admin/users/{employee.id}",
        json={},
    )

    assert response.status_code == 400


def test_admin_cannot_set_account_status_to_null(admin_api):
    client = admin_api["client"]
    employee = admin_api["employee"]

    response = client.patch(
        f"/api/admin/users/{employee.id}",
        json={"is_active": None},
    )

    assert response.status_code == 400
    assert employee.is_active is True


