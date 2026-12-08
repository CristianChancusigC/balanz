from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.session import engine
from app.modules.auth.models import UserSession
from app.modules.users.models import Profile, UserRole


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Run each test inside a rolled-back transaction so local DB stays clean."""
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


def _make_profile(**overrides: object) -> Profile:
    suffix = uuid4().hex[:8]
    data: dict[str, object] = {
        "email": f"user_{suffix}@example.com",
        "username": f"user_{suffix}",
        "display_name": f"Usuario {suffix}",
        "password_hash": "$argon2id$v=19$m=65536,t=3,p=4$synthetic$hash",
        "role": UserRole.MEMBER.value,
        "is_active": True,
    }
    data.update(overrides)
    return Profile(**data)


def test_create_profile_and_session_roundtrip(db_session: Session) -> None:
    profile = _make_profile(role=UserRole.ADMIN.value)
    db_session.add(profile)
    db_session.flush()

    now = datetime.now(UTC)
    user_session = UserSession(
        user_id=profile.id,
        token_hash=f"sha256_{uuid4().hex}",
        created_at=now,
        expires_at=now + timedelta(days=7),
        user_agent="pytest-client",
        ip_address="127.0.0.1",
    )
    db_session.add(user_session)
    db_session.flush()

    assert profile.id is not None
    assert profile.is_active is True
    assert profile.created_at is not None
    assert user_session.user_id == profile.id
    assert user_session.revoked_at is None


def test_profile_rejects_duplicate_email(db_session: Session) -> None:
    email = f"dup_{uuid4().hex[:8]}@example.com"
    db_session.add(_make_profile(email=email))
    db_session.flush()

    db_session.add(_make_profile(email=email))
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_profile_rejects_duplicate_username(db_session: Session) -> None:
    username = f"dup_{uuid4().hex[:8]}"
    db_session.add(_make_profile(username=username))
    db_session.flush()

    db_session.add(_make_profile(username=username))
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_profile_rejects_invalid_role(db_session: Session) -> None:
    db_session.add(_make_profile(role="superadmin"))
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_profile_rejects_unnormalized_email_and_username(db_session: Session) -> None:
    db_session.add(_make_profile(email="UpperCase@Example.com"))
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()

    db_session.add(_make_profile(username=" bad_space "))
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_session_rejects_duplicate_token_hash(db_session: Session) -> None:
    profile = _make_profile()
    db_session.add(profile)
    db_session.flush()

    now = datetime.now(UTC)
    token_hash = f"hash_{uuid4().hex}"
    db_session.add(
        UserSession(user_id=profile.id, token_hash=token_hash, created_at=now, expires_at=now + timedelta(hours=1))
    )
    db_session.flush()

    db_session.add(
        UserSession(user_id=profile.id, token_hash=token_hash, created_at=now, expires_at=now + timedelta(hours=2))
    )
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_session_rejects_expiration_before_creation(db_session: Session) -> None:
    profile = _make_profile()
    db_session.add(profile)
    db_session.flush()

    now = datetime.now(UTC)
    db_session.add(
        UserSession(
            user_id=profile.id,
            token_hash=f"hash_{uuid4().hex}",
            created_at=now,
            expires_at=now - timedelta(minutes=1),
        )
    )
    with pytest.raises(IntegrityError):
        db_session.flush()
