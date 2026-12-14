from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password, normalize_identifier
from app.modules.auth.models import UserSession
from app.modules.auth.service import revoke_user_sessions
from app.modules.expenses.models import Expense, ExpenseParticipant
from app.modules.guests.models import Guest
from app.modules.offsets.models import AccountOffset
from app.modules.payments.models import Payment
from app.modules.recurring.models import RecurringTemplate
from app.modules.users.models import Profile, UserRole


class UserAlreadyExistsError(Exception):
    def __init__(self, field: str) -> None:
        self.field = field
        super().__init__(f"Ya existe un usuario con ese {field}")


class UserNotFoundError(Exception):
    pass


class SelfModificationForbiddenError(Exception):
    pass


class UserHasHistoryError(Exception):
    pass


class RolePermissionForbiddenError(Exception):
    pass


def list_users(
    db: Session,
    *,
    is_active: bool | None = None,
    search: str | None = None,
) -> list[Profile]:
    stmt = select(Profile).order_by(Profile.created_at.desc())

    if is_active is not None:
        stmt = stmt.where(Profile.is_active == is_active)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Profile.display_name.ilike(pattern),
                Profile.username.ilike(pattern),
                Profile.email.ilike(pattern),
            )
        )

    return list(db.execute(stmt).scalars().all())


def list_directory_users(
    db: Session,
    *,
    exclude_user_id: UUID | None = None,
    search: str | None = None,
) -> list[Profile]:
    stmt = (
        select(Profile)
        .where(Profile.is_active.is_(True))
        .order_by(Profile.display_name.asc(), Profile.username.asc())
    )
    if exclude_user_id is not None:
        stmt = stmt.where(Profile.id != exclude_user_id)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Profile.display_name.ilike(pattern),
                Profile.username.ilike(pattern),
            )
        )

    return list(db.execute(stmt).scalars().all())


def get_user_by_id(db: Session, *, user_id: UUID) -> Profile | None:
    return db.execute(select(Profile).where(Profile.id == user_id)).scalar_one_or_none()


def create_user(
    db: Session,
    *,
    email: str,
    username: str,
    display_name: str,
    password: str,
    role: UserRole = UserRole.MEMBER,
    is_active: bool = True,
) -> Profile:
    normalized_email = normalize_identifier(email)
    normalized_username = normalize_identifier(username)
    cleaned_display_name = display_name.strip()

    existing = db.execute(
        select(Profile).where(
            or_(Profile.email == normalized_email, Profile.username == normalized_username)
        )
    ).scalar_one_or_none()
    if existing is not None:
        if existing.email == normalized_email:
            raise UserAlreadyExistsError("correo electrónico")
        raise UserAlreadyExistsError("nombre de usuario")

    user = Profile(
        email=normalized_email,
        username=normalized_username,
        display_name=cleaned_display_name,
        password_hash=hash_password(password),
        role=role.value,
        is_active=is_active,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise UserAlreadyExistsError("identificador") from exc

    db.refresh(user)
    return user


def _apply_email_change(db: Session, *, user: Profile, email: str) -> bool:
    normalized_email = normalize_identifier(email)
    if normalized_email == user.email:
        return False
    conflict = db.execute(
        select(Profile.id).where(Profile.email == normalized_email, Profile.id != user.id)
    ).scalar_one_or_none()
    if conflict is not None:
        raise UserAlreadyExistsError("correo electrónico")
    user.email = normalized_email
    return True


def _apply_username_change(db: Session, *, user: Profile, username: str) -> bool:
    normalized_username = normalize_identifier(username)
    if normalized_username == user.username:
        return False
    conflict = db.execute(
        select(Profile.id).where(Profile.username == normalized_username, Profile.id != user.id)
    ).scalar_one_or_none()
    if conflict is not None:
        raise UserAlreadyExistsError("nombre de usuario")
    user.username = normalized_username
    return True


def update_own_profile(
    db: Session,
    *,
    user: Profile,
    display_name: str | None = None,
    username: str | None = None,
) -> Profile:
    changed = False

    if display_name is not None:
        cleaned = display_name.strip()
        if cleaned != user.display_name:
            user.display_name = cleaned
            changed = True

    if username is not None and _apply_username_change(db, user=user, username=username):
        changed = True

    if changed:
        user.updated_at = datetime.now(UTC)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise UserAlreadyExistsError("nombre de usuario") from exc
        db.refresh(user)

    return user


def update_user(
    db: Session,
    *,
    target_user_id: UUID,
    actor_user_id: UUID,
    email: str | None = None,
    display_name: str | None = None,
    username: str | None = None,
    role: UserRole | None = None,
    is_active: bool | None = None,
) -> Profile:
    user = get_user_by_id(db, user_id=target_user_id)
    if user is None:
        raise UserNotFoundError

    if user.id == actor_user_id:
        if role is not None and role.value != user.role:
            raise SelfModificationForbiddenError("No puedes cambiar tu propio rol")
        if is_active is False:
            raise SelfModificationForbiddenError("No puedes desactivar tu propia cuenta")

    changed = False
    should_revoke_sessions = False

    if email is not None and _apply_email_change(db, user=user, email=email):
        changed = True

    if display_name is not None:
        user.display_name = display_name.strip()
        changed = True

    if username is not None and _apply_username_change(db, user=user, username=username):
        changed = True

    if role is not None and role.value != user.role:
        user.role = role.value
        changed = True

    if is_active is not None and is_active != user.is_active:
        user.is_active = is_active
        changed = True
        if not is_active:
            should_revoke_sessions = True

    if changed:
        user.updated_at = datetime.now(UTC)
        if should_revoke_sessions:
            revoke_user_sessions(db, user_id=user.id, commit=False)
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise UserAlreadyExistsError("correo electrónico o nombre de usuario") from exc
        db.refresh(user)

    return user


def _user_has_financial_history(db: Session, *, user_id: UUID) -> bool:
    checks = (
        select(Expense.id)
        .where(or_(Expense.created_by == user_id, Expense.cancelled_by == user_id))
        .limit(1),
        select(ExpenseParticipant.id).where(ExpenseParticipant.user_id == user_id).limit(1),
        select(Payment.id)
        .where(or_(Payment.submitted_by == user_id, Payment.confirmed_by == user_id))
        .limit(1),
        select(Guest.id)
        .where(or_(Guest.created_by == user_id, Guest.linked_user_id == user_id))
        .limit(1),
        select(AccountOffset.id)
        .where(
            or_(
                AccountOffset.proposer_user_id == user_id,
                AccountOffset.counterparty_user_id == user_id,
                AccountOffset.resolved_by == user_id,
            )
        )
        .limit(1),
    )
    return any(db.execute(stmt).scalar_one_or_none() is not None for stmt in checks)


def delete_user(
    db: Session,
    *,
    target_user_id: UUID,
    actor_user_id: UUID,
) -> None:
    user = get_user_by_id(db, user_id=target_user_id)
    if user is None:
        raise UserNotFoundError

    if user.id == actor_user_id:
        raise SelfModificationForbiddenError("No puedes eliminar tu propia cuenta")

    if _user_has_financial_history(db, user_id=user.id):
        raise UserHasHistoryError(
            "No se puede eliminar porque este usuario ya tiene registros asociados. "
            "Puedes desactivarlo en su lugar."
        )

    db.execute(delete(UserSession).where(UserSession.user_id == user.id))
    db.execute(delete(RecurringTemplate).where(RecurringTemplate.created_by == user.id))
    db.delete(user)
    db.commit()


def reset_user_password(
    db: Session,
    *,
    target_user_id: UUID,
    new_password: str,
    actor: Profile | None = None,
) -> Profile:
    user = get_user_by_id(db, user_id=target_user_id)
    if user is None:
        raise UserNotFoundError

    if (
        actor is not None
        and actor.role == UserRole.MANAGER.value
        and user.role != UserRole.MEMBER.value
    ):
        raise RolePermissionForbiddenError(
            "Un gestor solo puede restablecer contraseñas de cuentas miembro"
        )

    user.password_hash = hash_password(new_password)
    user.updated_at = datetime.now(UTC)
    revoke_user_sessions(db, user_id=user.id, commit=False)
    db.commit()
    db.refresh(user)
    return user
