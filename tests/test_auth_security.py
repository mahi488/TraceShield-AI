
import pytest

from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend import auth
from backend.auth_schemas import ProfileSetupRequest, RegisterRequest
from backend.database import Base
from backend.models import ApprovedEmail, Company, User


@pytest.fixture
def registration_db():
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
    company = Company(name="Registration Test Organization")

    db.add(company)
    db.commit()
    db.refresh(company)

    try:
        yield db, company
    finally:
        db.close()
        engine.dispose()


def prepare_registration(db, company, email, is_active=True):
    approval = ApprovedEmail(
        email=email,
        company_id=company.id,
        is_active=is_active,
    )

    db.add(approval)
    db.commit()
    db.refresh(approval)

    return approval


def test_profile_setup_does_not_expose_role_field():
    assert "role" not in ProfileSetupRequest.model_fields


def test_profile_setup_ignores_injected_role():
    profile = ProfileSetupRequest(
        full_name="Test Employee",
        age=25,
        phone=None,
        role="Security Manager",
    )

    assert profile.full_name == "Test Employee"
    assert "role" not in profile.model_dump()
    assert not hasattr(profile, "role")


def test_registration_rejects_revoked_approval(registration_db):
    db, company = registration_db
    email = "revoked@test.com"

    prepare_registration(
        db,
        company,
        email,
        is_active=False,
    )

    request = RegisterRequest(
        email=email,
        password="TestPassword123!",
    )

    with pytest.raises(HTTPException) as error:
        auth.register(request, db)

    assert error.value.status_code == 403
    assert error.value.detail == (
        "This email has not been approved for registration"
    )

    user = db.scalar(
        select(User).where(User.email == email)
    )
    assert user is None


def test_successful_registration_consumes_approval(
    registration_db,
    monkeypatch,
):
    db, company = registration_db
    email = "approved@test.com"

    approval = prepare_registration(db, company, email)

    monkeypatch.setattr(
        auth,
        "hash_password",
        lambda password: "test-password-hash",
    )
    monkeypatch.setattr(
        auth,
        "create_access_token",
        lambda user_id, expires: "test-access-token",
    )

    response = auth.register(
        RegisterRequest(
            email=email,
            password="TestPassword123!",
        ),
        db,
    )

    user = db.scalar(
        select(User).where(User.email == email)
    )

    assert response.access_token == "test-access-token"
    assert user is not None
    assert user.role == "Employee"
    assert user.is_admin is False
    assert user.company_id == company.id
    assert approval.is_active is False


def test_registration_rejects_duplicate_account(
    registration_db,
    monkeypatch,
):
    db, company = registration_db
    email = "duplicate@test.com"

    prepare_registration(db, company, email)

    monkeypatch.setattr(
        auth,
        "hash_password",
        lambda password: "test-password-hash",
    )
    monkeypatch.setattr(
        auth,
        "create_access_token",
        lambda user_id, expires: "test-access-token",
    )

    request = RegisterRequest(
        email=email,
        password="TestPassword123!",
    )

    auth.register(request, db)

    with pytest.raises(HTTPException) as error:
        auth.register(request, db)

    assert error.value.status_code == 409
    assert error.value.detail == "This email is already registered"
