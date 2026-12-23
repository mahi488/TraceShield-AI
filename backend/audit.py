from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.auth import get_current_user
from backend.database import get_db
from backend.models import AuditLog, User


router = APIRouter(prefix="/audit", tags=["Security Audit Trail"])

AUDIT_VIEW_ROLES = {
    "security analyst",
    "security manager",
}


def can_view_audit_trail(user: User) -> bool:
    role = (user.role or "").strip().lower()
    return user.is_admin or role in AUDIT_VIEW_ROLES


@router.get("/logs")
def get_audit_logs(
    action: str | None = Query(default=None, max_length=80),
    actor: str | None = Query(default=None, max_length=120),
    user_id: int | None = Query(default=None, gt=0),
    outcome: str | None = Query(default=None, max_length=20),
    start_date: date | None = None,
    end_date: date | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not can_view_audit_trail(current_user):
        raise HTTPException(
            status_code=403,
            detail="Security audit trail access is required.",
        )

    if current_user.company_id is None:
        raise HTTPException(
            status_code=403,
            detail="Your account is not assigned to an organization.",
        )

    if start_date and end_date and start_date > end_date:
        raise HTTPException(
            status_code=422,
            detail="Start date cannot be later than end date.",
        )

    filters = [
        AuditLog.company_id == current_user.company_id,
    ]

    if action and action.strip():
        filters.append(
            AuditLog.action.ilike(f"%{action.strip()}%")
        )

    if actor and actor.strip():
        filters.append(
            User.full_name.ilike(f"%{actor.strip()}%")
        )

    if user_id is not None:
        filters.append(AuditLog.actor_user_id == user_id)

    if outcome and outcome.strip():
        filters.append(
            func.upper(AuditLog.outcome) == outcome.strip().upper()
        )

    if start_date:
        start = datetime.combine(
            start_date, time.min, tzinfo=timezone.utc
        )
        filters.append(AuditLog.created_at >= start)

    if end_date:
        end_exclusive = datetime.combine(
            end_date + timedelta(days=1),
            time.min,
            tzinfo=timezone.utc,
        )
        filters.append(AuditLog.created_at < end_exclusive)

    total = db.scalar(
        select(func.count())
        .select_from(AuditLog)
        .outerjoin(User, User.id == AuditLog.actor_user_id)
        .where(*filters)
    ) or 0

    rows = db.execute(
        select(AuditLog, User.full_name, User.role)
        .outerjoin(User, User.id == AuditLog.actor_user_id)
        .where(*filters)
        .order_by(
            AuditLog.created_at.desc(),
            AuditLog.id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    items = []

    for event, actor_name, actor_role in rows:
        items.append({
            "id": event.id,
            "actor_user_id": event.actor_user_id,
            "actor_name": actor_name or "Unknown user",
            "actor_role": actor_role,
            "action": event.action,
            "target_type": event.target_type,
            "target_id": event.target_id,
            "outcome": event.outcome,
            "details": event.details or {},
            "created_at": (
                event.created_at.isoformat()
                if event.created_at else None
            ),
        })

    total_pages = (total + page_size - 1) // page_size

    return {
        "items": items,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "total_pages": total_pages,
            "has_next": page < total_pages,
            "has_previous": page > 1,
        },
    }
