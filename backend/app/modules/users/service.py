from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password, normalize_identifier
from app.modules.auth.service import revoke_user_sessions
from app.modules.users.models import Profile, UserRole


class UserAlreadyExistsError(Exception):
    def __init__(self, field: str) -> None:
        self.field = field
        super().__init__(f"Ya existe un usuario con ese {field}")


class UserNotFoundError(Exception):
    pass


class SelfModificationForbiddenError(Exception):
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


def update_user(
    db: Session,
    *,
    target_user_id: UUID,
    actor_user_id: UUID,
    display_name: str | None = None,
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

    if display_name is not None:
        user.display_name = display_name.strip()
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
        db.commit()
        db.refresh(user)

    return user


def reset_user_password(
    db: Session,
    *,
    target_user_id: UUID,
    new_password: str,
) -> Profile:
    user = get_user_by_id(db, user_id=target_user_id)
    if user is None:
        raise UserNotFoundError

    user.password_hash = hash_password(new_password)
    user.updated_at = datetime.now(UTC)
    revoke_user_sessions(db, user_id=user.id, commit=False)
    db.commit()
    db.refresh(user)
    return user
