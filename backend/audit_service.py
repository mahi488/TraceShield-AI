from backend.models import AuditLog


def record_audit_event(
    db,
    actor,
    action: str,
    target_type: str | None = None,
    target_id: int | str | None = None,
    outcome: str = "SUCCESS",
    details: dict | None = None,
) -> AuditLog:
    if actor is None or actor.company_id is None:
        raise ValueError("An organization-associated actor is required.")

    event = AuditLog(
        company_id=actor.company_id,
        actor_user_id=actor.id,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id is not None else None,
        outcome=outcome,
        details=details,
    )

    db.add(event)
    return event
