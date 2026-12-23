import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.auth import get_current_user
from backend.database import Base, get_db
from backend.main import app
from backend.models import Company, RedactedFile, Scan, User
import backend.upload as upload_module


FILE_ID = "12345678901234567890123456789012"


@pytest.fixture
def download_context():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    company = Company(name="Example Organization")
    other_company = Company(name="Another Organization")
    db.add_all([company, other_company])
    db.flush()

    owner = User(
        email="owner@example.com",
        password_hash="test-hash",
        role="Employee",
        is_admin=False,
        is_active=True,
        company_id=company.id,
    )
    analyst = User(
        email="analyst@example.com",
        password_hash="test-hash",
        role="Security Analyst",
        is_admin=False,
        is_active=True,
        company_id=company.id,
    )
    manager = User(
        email="manager@example.com",
        password_hash="test-hash",
        role="Security Manager",
        is_admin=False,
        is_active=True,
        company_id=company.id,
    )
    admin = User(
        email="admin@example.com",
        password_hash="test-hash",
        role="Employee",
        is_admin=True,
        is_active=True,
        company_id=company.id,
    )
    employee = User(
        email="employee@example.com",
        password_hash="test-hash",
        role="Employee",
        is_admin=False,
        is_active=True,
        company_id=company.id,
    )
    outsider = User(
        email="outsider@example.com",
        password_hash="test-hash",
        role="Security Analyst",
        is_admin=False,
        is_active=True,
        company_id=other_company.id,
    )
    db.add_all([owner, analyst, manager, admin, employee, outsider])
    db.flush()

    scan = Scan(
        user_id=owner.id,
        company_id=company.id,
        status="completed",
        total_files=1,
        risk_score=0.0,
        risk_level="LOW",
    )
    db.add(scan)
    db.flush()

    db.add(
        RedactedFile(
            file_id=FILE_ID,
            scan_id=scan.id,
            user_id=owner.id,
            company_id=company.id,
        )
    )
    db.commit()

    active_user = {"value": owner}

    def override_get_db():
        try:
            yield db
        finally:
            pass

    def override_get_current_user():
        return active_user["value"]

    original_overrides = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user

    client = TestClient(app)

    yield {
        "client": client,
        "db": db,
        "users": {
            "owner": owner,
            "analyst": analyst,
            "manager": manager,
            "admin": admin,
            "employee": employee,
            "outsider": outsider,
        },
        "set_user": lambda user: active_user.update(value=user),
    }

    app.dependency_overrides.clear()
    app.dependency_overrides.update(original_overrides)
    db.close()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_download_redacted_file_success(
    download_context, tmp_path, monkeypatch
):
    file_path = tmp_path / "redacted_test.txt"
    file_path.write_text(
        "Email: [REDACTED:EMAIL]",
        encoding="utf-8",
    )
    monkeypatch.setattr(
        upload_module,
        "get_redacted_file",
        lambda file_id: file_path,
    )

    response = download_context["client"].get(
        f"/api/redacted/{FILE_ID}"
    )

    assert response.status_code == 200
    assert response.text == "Email: [REDACTED:EMAIL]"
    assert "attachment" in response.headers["content-disposition"]


@pytest.mark.parametrize("role", ["analyst", "manager", "admin"])
def test_authorized_company_security_staff_can_download(
    download_context, tmp_path, monkeypatch, role
):
    file_path = tmp_path / "redacted_test.txt"
    file_path.write_text("Redacted content", encoding="utf-8")
    monkeypatch.setattr(
        upload_module,
        "get_redacted_file",
        lambda file_id: file_path,
    )
    download_context["set_user"](download_context["users"][role])

    response = download_context["client"].get(
        f"/api/redacted/{FILE_ID}"
    )

    assert response.status_code == 200
    assert response.text == "Redacted content"


def test_same_company_employee_cannot_download_another_users_file(
    download_context,
):
    download_context["set_user"](
        download_context["users"]["employee"]
    )

    response = download_context["client"].get(
        f"/api/redacted/{FILE_ID}"
    )

    assert response.status_code == 404


def test_user_from_another_company_cannot_download_file(
    download_context,
):
    download_context["set_user"](
        download_context["users"]["outsider"]
    )

    response = download_context["client"].get(
        f"/api/redacted/{FILE_ID}"
    )

    assert response.status_code == 404


def test_download_requires_authentication(download_context):
    download_context["client"].app.dependency_overrides.pop(
        get_current_user,
        None,
    )

    response = download_context["client"].get(
        f"/api/redacted/{FILE_ID}"
    )

    assert response.status_code == 401


def test_download_invalid_file_id(download_context):
    response = download_context["client"].get(
        "/api/redacted/invalid-id"
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid redacted file ID"


def test_download_unknown_file_id_returns_404(download_context):
    response = download_context["client"].get(
        "/api/redacted/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Redacted file not found"


def test_download_missing_physical_file_returns_404(
    download_context, monkeypatch
):
    def missing_file(file_id):
        raise FileNotFoundError("Redacted file not found")

    monkeypatch.setattr(
        upload_module,
        "get_redacted_file",
        missing_file,
    )

    response = download_context["client"].get(
        f"/api/redacted/{FILE_ID}"
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Redacted file not found"
