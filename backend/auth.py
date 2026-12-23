
from datetime import datetime, timezone
from pathlib import Path
import os

from dotenv import load_dotenv
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    status,
)
from fastapi.security import (
    OAuth2PasswordBearer,
    OAuth2PasswordRequestForm,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import (
    ApprovedEmail,
    Company,
    LoginAttempt,
    RevokedToken,
    User,
)
from backend.security import (
    hash_password,
    verify_password,
    create_access_token,
    decode_access_token,
)
from backend.auth_schemas import (
    RegisterRequest,
    LoginRequest,
    AuthResponse,
    ProfileSetupRequest,
    ProfileUpdateRequest,
    PasswordChangeRequest,
    UserResponse,
)
from backend.audit_service import record_audit_event


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

router = APIRouter(
    prefix="/auth",
    tags=["Authentication"],
)

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="/api/auth/token"
)

ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
)


# --------------------------------------------------
# HELPER FUNCTIONS
# --------------------------------------------------

def normalize_email(email: str) -> str:
    return email.strip().lower()


def get_client_ip(request: Request) -> str | None:
    if request.client:
        return request.client.host
    return None


def record_login_attempt(
    db: Session,
    email: str,
    success: bool,
    user_id: int | None,
    request: Request,
    actor: User | None = None,
) -> None:

    attempt = LoginAttempt(
        user_id=user_id,
        email=normalize_email(email),
        success=success,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        attempted_at=datetime.now(timezone.utc),
    )

    db.add(attempt)

    if actor is not None and actor.company_id is not None:
        record_audit_event(
            db=db,
            actor=actor,
            action="LOGIN_SUCCESS" if success else "LOGIN_FAILED",
            target_type="user",
            target_id=actor.id,
            outcome="SUCCESS" if success else "FAILURE",
            details={"method": "password"},
        )

    db.commit()


def authenticate_user(
    db: Session,
    email: str,
    password: str,
    request: Request,
) -> User:

    normalized_email = normalize_email(email)

    user = db.scalar(
        select(User).where(User.email == normalized_email)
    )

    if not user:
        record_login_attempt(
            db,
            normalized_email,
            False,
            None,
            request,
        )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user.is_active:
        record_login_attempt(
            db,
            normalized_email,
            False,
            user.id,
            request,
            actor=user,
        )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not verify_password(password, user.password_hash):
        record_login_attempt(
            db,
            normalized_email,
            False,
            user.id,
            request,
            actor=user,
        )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    user.last_login_at = datetime.now(timezone.utc)

    record_login_attempt(
        db,
        normalized_email,
        True,
        user.id,
        request,
        actor=user,
    )

    return user


# --------------------------------------------------
# CURRENT USER AUTHENTICATION
# --------------------------------------------------

def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:

    payload = decode_access_token(token)

    subject = payload.get("sub")
    token_id = payload.get("jti")

    if not subject or not token_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_id = int(subject)

    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    revoked_token = db.scalar(
        select(RevokedToken).where(
            RevokedToken.jti == token_id
        )
    )

    if revoked_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="This authentication token has been revoked",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.get(User, user_id)

    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is unavailable",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


# --------------------------------------------------
# REGISTER
# --------------------------------------------------

@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    data: RegisterRequest,
    db: Session = Depends(get_db),
):

    email = normalize_email(str(data.email))

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already registered",
        )

    approved = db.scalar(
        select(ApprovedEmail).where(
            ApprovedEmail.email == email,
            ApprovedEmail.is_active.is_(True),
        )
    )

    if not approved:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This email has not been approved for registration",
        )

    company = db.get(Company, approved.company_id)

    if not company or not company.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The associated company is unavailable",
        )

    user = User(
        email=email,
        password_hash=hash_password(data.password),
        company_id=company.id,
        role="Employee",
        is_admin=False,
        is_active=True,
        profile_complete=False,
    )

    db.add(user)

    try:
        db.flush()

        approved.is_active = False

        db.commit()
        db.refresh(user)

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Registration could not be completed",
        )

    token = create_access_token(
        user.id,
        ACCESS_TOKEN_EXPIRE_MINUTES,
    )

    return AuthResponse(
        access_token=token,
        profile_complete=user.profile_complete,
    )


# --------------------------------------------------
# NORMAL JSON LOGIN
# --------------------------------------------------

@router.post(
    "/login",
    response_model=AuthResponse,
)
def login(
    data: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
):

    user = authenticate_user(
        db,
        str(data.email),
        data.password,
        request,
    )

    token = create_access_token(
        user.id,
        ACCESS_TOKEN_EXPIRE_MINUTES,
    )

    return AuthResponse(
        access_token=token,
        profile_complete=user.profile_complete,
    )


# --------------------------------------------------
# OAUTH2 LOGIN FOR SWAGGER AUTHORIZE
# --------------------------------------------------

@router.post(
    "/token",
    response_model=AuthResponse,
)
def login_for_swagger(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):

    user = authenticate_user(
        db,
        form_data.username,
        form_data.password,
        request,
    )

    token = create_access_token(
        user.id,
        ACCESS_TOKEN_EXPIRE_MINUTES,
    )

    return AuthResponse(
        access_token=token,
        profile_complete=user.profile_complete,
    )


# --------------------------------------------------
# GET CURRENT USER PROFILE
# --------------------------------------------------

@router.get(
    "/me",
    response_model=UserResponse,
)
def get_my_profile(
    current_user: User = Depends(get_current_user),
):
    return current_user


# --------------------------------------------------
# COMPLETE USER PROFILE
# --------------------------------------------------

@router.put(
    "/profile",
    response_model=UserResponse,
)
def setup_profile(
    data: ProfileSetupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    current_user.full_name = data.full_name.strip()
    current_user.age = data.age
    current_user.phone = data.phone
    current_user.profile_complete = True

    try:
        record_audit_event(
            db=db,
            actor=current_user,
            action="PROFILE_COMPLETED",
            target_type="user",
            target_id=current_user.id,
            details={
                "fields": ["full_name", "age", "phone"],
            },
        )

        db.commit()
        db.refresh(current_user)

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Profile setup could not be completed.",
        )

    return current_user


# --------------------------------------------------
# UPDATE ACCOUNT PROFILE
# --------------------------------------------------

@router.patch(
    "/profile",
    response_model=UserResponse,
)
def update_account_profile(
    data: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    updated_values = {
        "full_name": data.full_name.strip(),
        "age": data.age,
        "phone": data.phone.strip() if data.phone else None,
    }

    changed_fields = [
        field
        for field, value in updated_values.items()
        if getattr(current_user, field) != value
    ]

    current_user.full_name = updated_values["full_name"]
    current_user.age = updated_values["age"]
    current_user.phone = updated_values["phone"]

    try:
        if changed_fields:
            record_audit_event(
                db=db,
                actor=current_user,
                action="PROFILE_UPDATED",
                target_type="user",
                target_id=current_user.id,
                details={"changed_fields": changed_fields},
            )

        db.commit()
        db.refresh(current_user)

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Profile update could not be completed.",
        )

    return current_user


# --------------------------------------------------
# CHANGE ACCOUNT PASSWORD
# --------------------------------------------------

@router.put("/password")
def change_account_password(
    data: PasswordChangeRequest,
    token: str = Depends(oauth2_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    if not verify_password(
        data.current_password,
        current_user.password_hash,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your current password is incorrect.",
        )

    if verify_password(
        data.new_password,
        current_user.password_hash,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your new password must be different.",
        )

    payload = decode_access_token(token)

    token_id = payload.get("jti")
    expires_at = payload.get("exp")

    if not token_id or not expires_at:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )

    current_user.password_hash = hash_password(
        data.new_password
    )

    revoked_token = RevokedToken(
        jti=token_id,
        user_id=current_user.id,
        expires_at=datetime.fromtimestamp(
            expires_at,
            tz=timezone.utc,
        ),
        revoked_at=datetime.now(timezone.utc),
    )

    try:
        db.add(revoked_token)

        record_audit_event(
            db=db,
            actor=current_user,
            action="PASSWORD_CHANGED",
            target_type="user",
            target_id=current_user.id,
        )

        db.commit()

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Password change could not be completed.",
        )

    return {
        "message": "Password changed successfully.",
        "requires_login": True,
    }


# --------------------------------------------------
# LOGOUT
# --------------------------------------------------

@router.post("/logout")
def logout(
    token: str = Depends(oauth2_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    payload = decode_access_token(token)

    token_id = payload.get("jti")
    expires_at = payload.get("exp")

    if not token_id or not expires_at:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
        )

    expiry_datetime = datetime.fromtimestamp(
        expires_at,
        tz=timezone.utc,
    )

    revoked_token = RevokedToken(
        jti=token_id,
        user_id=current_user.id,
        expires_at=expiry_datetime,
        revoked_at=datetime.now(timezone.utc),
    )

    try:
        db.add(revoked_token)

        record_audit_event(
            db=db,
            actor=current_user,
            action="LOGOUT",
            target_type="user",
            target_id=current_user.id,
        )

        db.commit()

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Logout could not be completed",
        )

    return {
        "message": "Logout successful",
        "detail": "The access token has been revoked.",
    }
