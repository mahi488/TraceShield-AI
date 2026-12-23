
from pydantic import BaseModel, ConfigDict, EmailStr
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.auth import get_current_user
from backend.audit_service import record_audit_event
from backend.database import get_db
from backend.models import ApprovedEmail, Company, User


router = APIRouter(
    prefix="/admin",
    tags=["Administration"],
)

ALLOWED_ROLES = {
    "Employee",
    "Security Analyst",
    "Security Manager",
}


class UserUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: str | None = None
    is_active: bool | None = None


class ApprovedEmailCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


def require_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access is required",
        )

    if current_user.company_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator is not assigned to an organization",
        )

    return current_user


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "age": user.age,
        "phone": user.phone,
        "role": user.role,
        "is_admin": user.is_admin,
        "is_active": user.is_active,
        "profile_complete": user.profile_complete,
        "company_id": user.company_id,
        "last_login_at": (
            user.last_login_at.isoformat()
            if user.last_login_at else None
        ),
        "created_at": (
            user.created_at.isoformat()
            if user.created_at else None
        ),
    }


def serialize_approved_email(item: ApprovedEmail) -> dict:
    return {
        "id": item.id,
        "email": item.email,
        "company_id": item.company_id,
        "approved_by_user_id": item.approved_by_user_id,
        "is_active": item.is_active,
        "created_at": (
            item.created_at.isoformat()
            if item.created_at else None
        ),
    }


@router.get("/users")
def list_users(
    search: str | None = Query(default=None, max_length=150),
    role: str | None = Query(default=None, max_length=50),
    is_active: bool | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    query = select(User).where(
        User.company_id == current_admin.company_id
    )

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                User.email.ilike(term),
                User.full_name.ilike(term),
            )
        )

    if role:
        query = query.where(User.role == role)

    if is_active is not None:
        query = query.where(User.is_active.is_(is_active))

    total = db.scalar(
        select(func.count()).select_from(query.subquery())
    ) or 0

    users = db.scalars(
        query
        .order_by(User.created_at.desc(), User.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": [serialize_user(user) for user in users],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": (total + page_size - 1) // page_size,
        },
    }


@router.patch("/users/{user_id}")
def update_user(
    user_id: int,
    data: UserUpdateRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    if not data.model_fields_set:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No update fields were provided",
        )

    target = db.scalar(
        select(User).where(
            User.id == user_id,
            User.company_id == current_admin.company_id,
        )
    )

    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found in your organization",
        )

    previous_role = target.role
    previous_status = target.is_active

    if "role" in data.model_fields_set:
        if data.role not in ALLOWED_ROLES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid role",
            )

        if target.is_admin:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator accounts cannot have their role changed here",
            )

        target.role = data.role

    if "is_active" in data.model_fields_set:
        if data.is_active is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account status cannot be null",
            )

        if target.id == current_admin.id and not data.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own account",
            )

        if target.is_admin and not data.is_active:
            company = db.scalar(
                select(Company)
                .where(Company.id == current_admin.company_id)
                .with_for_update()
            )

            if company is None:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Organization could not be found",
                )

            active_admin_count = db.scalar(
                select(func.count()).select_from(User).where(
                    User.company_id == current_admin.company_id,
                    User.is_admin.is_(True),
                    User.is_active.is_(True),
                )
            ) or 0

            if active_admin_count <= 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="The last active administrator cannot be deactivated",
                )

        target.is_active = data.is_active

    changes = {}

    if previous_role != target.role:
        changes["role"] = {
            "from": previous_role,
            "to": target.role,
        }

    if previous_status != target.is_active:
        changes["status"] = {
            "from": previous_status,
            "to": target.is_active,
        }

    try:
        if changes:
            record_audit_event(
                db=db,
                actor=current_admin,
                action="USER_UPDATED",
                target_type="USER",
                target_id=target.id,
                details=changes,
            )

        db.commit()
        db.refresh(target)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="User update could not be completed",
        )

    return {
        "message": "User updated successfully",
        "user": serialize_user(target),
    }


@router.get("/approved-emails")
def list_approved_emails(
    search: str | None = Query(default=None, max_length=255),
    is_active: bool | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    query = select(ApprovedEmail).where(
        ApprovedEmail.company_id == current_admin.company_id
    )

    if search and search.strip():
        query = query.where(
            ApprovedEmail.email.ilike(f"%{search.strip()}%")
        )

    if is_active is not None:
        query = query.where(
            ApprovedEmail.is_active.is_(is_active)
        )

    total = db.scalar(
        select(func.count()).select_from(query.subquery())
    ) or 0

    items = db.scalars(
        query
        .order_by(ApprovedEmail.created_at.desc(), ApprovedEmail.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": [
            serialize_approved_email(item) for item in items
        ],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": (total + page_size - 1) // page_size,
        },
    }


@router.post(
    "/approved-emails",
    status_code=status.HTTP_201_CREATED,
)
def add_approved_email(
    data: ApprovedEmailCreateRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    email = str(data.email).strip().lower()

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email already belongs to a registered user",
        )

    existing = db.scalar(
        select(ApprovedEmail).where(
            ApprovedEmail.email == email
        )
    )

    if existing:
        if existing.company_id != current_admin.company_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email is assigned to another organization",
            )

        if existing.is_active:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email is already approved",
            )

        existing.is_active = True
        existing.approved_by_user_id = current_admin.id
        item = existing
        action = "APPROVED_EMAIL_REACTIVATED"

    else:
        item = ApprovedEmail(
            email=email,
            company_id=current_admin.company_id,
            approved_by_user_id=current_admin.id,
            is_active=True,
        )
        db.add(item)
        db.flush()
        action = "APPROVED_EMAIL_CREATED"

    try:
        record_audit_event(
            db=db,
            actor=current_admin,
            action=action,
            target_type="APPROVED_EMAIL",
            target_id=item.id,
            details={"status": "ACTIVE"},
        )

        db.commit()
        db.refresh(item)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email could not be approved because it already exists",
        )

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Email approval could not be completed",
        )

    return {
        "message": "Email approved successfully",
        "approved_email": serialize_approved_email(item),
    }


@router.delete("/approved-emails/{approval_id}")
def revoke_approved_email(
    approval_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    item = db.scalar(
        select(ApprovedEmail).where(
            ApprovedEmail.id == approval_id,
            ApprovedEmail.company_id == current_admin.company_id,
        )
    )

    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Approved email not found",
        )

    if not item.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email approval is already inactive",
        )

    item.is_active = False

    try:
        record_audit_event(
            db=db,
            actor=current_admin,
            action="APPROVED_EMAIL_REVOKED",
            target_type="APPROVED_EMAIL",
            target_id=item.id,
            details={"status": "INACTIVE"},
        )

        db.commit()
        db.refresh(item)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Email approval could not be revoked",
        )

    return {
        "message": "Email approval revoked successfully",
        "approved_email": serialize_approved_email(item),
    }
