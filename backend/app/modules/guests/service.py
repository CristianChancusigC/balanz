from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.modules.expenses.models import ExpenseParticipant
from app.modules.guests.models import Guest
from app.modules.users.models import Profile, UserRole


class GuestNotFoundError(Exception):
    pass


class GuestAlreadyLinkedError(Exception):
    pass


class TargetProfileNotFoundError(Exception):
    pass


class TargetProfileInactiveError(Exception):
    pass


class ProfileAlreadyLinkedError(Exception):
    pass


class GuestProfileExpenseConflictError(Exception):
    pass


class TargetProfileRoleForbiddenError(Exception):
    pass


def list_visible_guests(
    db: Session,
    *,
    current_user: Profile,
    linked: bool | None = None,
    search: str | None = None,
) -> list[Guest]:
    stmt = (
        select(Guest)
        .options(joinedload(Guest.linked_user))
        .order_by(Guest.created_at.desc())
    )
    if current_user.role not in (UserRole.ADMIN.value, UserRole.MANAGER.value):
        stmt = stmt.where(Guest.created_by == current_user.id)

    if linked is True:
        stmt = stmt.where(Guest.linked_user_id.is_not(None))
    elif linked is False:
        stmt = stmt.where(Guest.linked_user_id.is_(None))

    if search and search.strip():
        stmt = stmt.where(Guest.display_name.ilike(f"%{search.strip()}%"))

    return list(db.execute(stmt).scalars().all())


def create_guest(db: Session, *, current_user: Profile, display_name: str) -> Guest:
    guest = Guest(
        created_by=current_user.id,
        display_name=display_name.strip(),
    )
    db.add(guest)
    db.commit()
    db.refresh(guest)
    return guest


def link_guest_to_user(
    db: Session,
    *,
    guest_id: UUID,
    user_id: UUID,
    actor: Profile | None = None,
) -> Guest:
    guest = db.execute(
        select(Guest).options(joinedload(Guest.linked_user)).where(Guest.id == guest_id)
    ).scalar_one_or_none()
    if guest is None:
        raise GuestNotFoundError

    if guest.linked_user_id is not None:
        raise GuestAlreadyLinkedError

    profile = db.execute(select(Profile).where(Profile.id == user_id)).scalar_one_or_none()
    if profile is None:
        raise TargetProfileNotFoundError

    if not profile.is_active:
        raise TargetProfileInactiveError

    if (
        actor is not None
        and actor.role == UserRole.MANAGER.value
        and profile.role == UserRole.ADMIN.value
    ):
        raise TargetProfileRoleForbiddenError

    existing_link = db.execute(
        select(Guest).where(Guest.linked_user_id == profile.id)
    ).scalar_one_or_none()
    if existing_link is not None:
        raise ProfileAlreadyLinkedError

    # Prevent linking if both the guest and target profile already coexist in the same expense.
    guest_expense_ids = select(ExpenseParticipant.expense_id).where(
        ExpenseParticipant.guest_id == guest.id
    )
    conflicting_expense = db.execute(
        select(ExpenseParticipant.expense_id).where(
            ExpenseParticipant.user_id == profile.id,
            ExpenseParticipant.expense_id.in_(guest_expense_ids),
        )
    ).first()
    if conflicting_expense is not None:
        raise GuestProfileExpenseConflictError

    guest.linked_user_id = profile.id
    guest.linked_at = datetime.now(UTC)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ProfileAlreadyLinkedError from exc

    db.refresh(guest)
    guest.linked_user = profile
    return guest
