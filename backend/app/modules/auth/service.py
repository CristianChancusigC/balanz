from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session, joinedload

from app.core.security import (
    generate_session_token,
    hash_password,
    hash_session_token,
    normalize_identifier,
    password_needs_rehash,
    verify_dummy_password,
    verify_password,
)
from app.modules.auth.models import UserSession
from app.modules.users.models import Profile

LAST_SEEN_UPDATE_INTERVAL = timedelta(minutes=5)


class InvalidCurrentPasswordError(Exception):
    pass


class PasswordReuseError(Exception):
    pass


def authenticate_user(db: Session, *, identifier: str, password: str) -> Profile | None:
    normalized = normalize_identifier(identifier)
    if not normalized:
        verify_dummy_password(password)
        return None

    stmt = select(Profile).where(
        or_(Profile.email == normalized, Profile.username == normalized)
    )
    user = db.execute(stmt).scalar_one_or_none()
    if user is None:
        verify_dummy_password(password)
        return None

    if not verify_password(password, user.password_hash):
        return None

    if not user.is_active:
        return None

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)
        db.commit()

    return user


def create_session(
    db: Session,
    *,
    user: Profile,
    ttl_hours: int,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[str, UserSession]:
    now = datetime.now(UTC)
    raw_token = generate_session_token()
    session = UserSession(
        user_id=user.id,
        token_hash=hash_session_token(raw_token),
        created_at=now,
        expires_at=now + timedelta(hours=ttl_hours),
        last_seen_at=now,
        user_agent=user_agent[:512] if user_agent else None,
        ip_address=ip_address[:64] if ip_address else None,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return raw_token, session


def get_active_session(db: Session, *, raw_token: str) -> UserSession | None:
    if not raw_token:
        return None

    token_hash = hash_session_token(raw_token)
    stmt = (
        select(UserSession)
        .options(joinedload(UserSession.user))
        .where(UserSession.token_hash == token_hash)
    )
    session = db.execute(stmt).scalar_one_or_none()
    if session is None:
        return None

    now = datetime.now(UTC)
    if session.revoked_at is not None or session.expires_at <= now:
        return None

    if session.user is None or not session.user.is_active:
        return None

    if session.last_seen_at is None or (now - session.last_seen_at) >= LAST_SEEN_UPDATE_INTERVAL:
        session.last_seen_at = now
        db.commit()

    return session


def revoke_session(db: Session, *, session: UserSession) -> None:
    if session.revoked_at is None:
        session.revoked_at = datetime.now(UTC)
        db.commit()


def revoke_session_by_token(db: Session, *, raw_token: str) -> None:
    if not raw_token:
        return
    token_hash = hash_session_token(raw_token)
    now = datetime.now(UTC)
    stmt = (
        update(UserSession)
        .where(UserSession.token_hash == token_hash, UserSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.execute(stmt)
    db.commit()


def revoke_user_sessions(
    db: Session,
    *,
    user_id: UUID,
    exclude_session_id: UUID | None = None,
    commit: bool = True,
) -> int:
    now = datetime.now(UTC)
    stmt = (
        update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    if exclude_session_id is not None:
        stmt = stmt.where(UserSession.id != exclude_session_id)

    result = db.execute(stmt)
    if commit:
        db.commit()
    return int(result.rowcount or 0)


def change_password(
    db: Session,
    *,
    user: Profile,
    current_password: str,
    new_password: str,
    current_session_id: UUID,
) -> None:
    if not verify_password(current_password, user.password_hash):
        raise InvalidCurrentPasswordError

    if current_password == new_password:
        raise PasswordReuseError

    user.password_hash = hash_password(new_password)
    user.updated_at = datetime.now(UTC)
    revoke_user_sessions(
        db,
        user_id=user.id,
        exclude_session_id=current_session_id,
        commit=False,
    )
    db.commit()
