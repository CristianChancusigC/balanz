from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import uuid4

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password, hash_session_token
from app.db.session import engine, get_db
from app.main import create_app
from app.modules.auth.dependencies import require_admin
from app.modules.auth.models import UserSession
from app.modules.auth.rate_limit import login_rate_limiter
from app.modules.users.models import Profile, UserRole


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    login_rate_limiter.reset()
    test_app = create_app()

    @test_app.get("/api/test-admin-only")
    def admin_probe(admin: Annotated[Profile, Depends(require_admin)]) -> dict[str, str]:
        return {"admin": admin.username}

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    test_app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(test_app) as test_client:
            yield test_client
    finally:
        test_app.dependency_overrides.clear()
        login_rate_limiter.reset()


def _create_user(
    db: Session,
    *,
    password: str = "BalanzPass123!",
    role: str = UserRole.MEMBER.value,
    is_active: bool = True,
) -> Profile:
    suffix = uuid4().hex[:8]
    user = Profile(
        email=f"user_{suffix}@example.com",
        username=f"user_{suffix}",
        display_name=f"Usuario {suffix}",
        password_hash=hash_password(password),
        role=role,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def test_login_with_normalized_email_sets_httponly_cookie_and_hashes_token(
    client: TestClient,
    db_session: Session,
) -> None:
    settings = get_settings()
    user = _create_user(db_session)

    response = client.post(
        "/api/auth/login",
        json={"identifier": f"  {user.email.upper()}  ", "password": "BalanzPass123!"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == str(user.id)
    assert body["email"] == user.email
    assert "password_hash" not in body

    set_cookie = response.headers.get("set-cookie", "")
    assert "httponly" in set_cookie.lower()
    assert "samesite=lax" in set_cookie.lower()

    raw_cookie = response.cookies.get(settings.session_cookie_name)
    assert raw_cookie is not None

    stored_session = db_session.execute(
        select(UserSession).where(UserSession.user_id == user.id)
    ).scalar_one()
    assert stored_session.token_hash != raw_cookie
    assert stored_session.token_hash == hash_session_token(raw_cookie)


def test_login_with_normalized_username(client: TestClient, db_session: Session) -> None:
    user = _create_user(db_session)

    response = client.post(
        "/api/auth/login",
        json={"identifier": f" {user.username.upper()} ", "password": "BalanzPass123!"},
    )
    assert response.status_code == 200
    assert response.json()["username"] == user.username


def test_login_returns_generic_401_for_invalid_unknown_or_inactive(
    client: TestClient,
    db_session: Session,
) -> None:
    active_user = _create_user(db_session, is_active=True)
    inactive_user = _create_user(db_session, is_active=False)

    wrong_pw = client.post(
        "/api/auth/login",
        json={"identifier": active_user.email, "password": "WrongPassword99!"},
    )
    unknown = client.post(
        "/api/auth/login",
        json={"identifier": "nobody@example.com", "password": "BalanzPass123!"},
    )
    inactive = client.post(
        "/api/auth/login",
        json={"identifier": inactive_user.email, "password": "BalanzPass123!"},
    )

    for res in (wrong_pw, unknown, inactive):
        assert res.status_code == 401
        assert res.json()["detail"] == "Credenciales inválidas"


def test_me_requires_valid_active_non_expired_session(
    client: TestClient,
    db_session: Session,
) -> None:
    settings = get_settings()
    assert client.get("/api/auth/me").status_code == 401

    user = _create_user(db_session)
    login_res = client.post(
        "/api/auth/login",
        json={"identifier": user.username, "password": "BalanzPass123!"},
    )
    assert login_res.status_code == 200

    me_res = client.get("/api/auth/me")
    assert me_res.status_code == 200
    assert me_res.json()["username"] == user.username
    assert "password_hash" not in me_res.json()

    # Deactivating the account immediately invalidates existing sessions.
    user.is_active = False
    db_session.commit()
    assert client.get("/api/auth/me").status_code == 401

    # Re-activating and forcing session expiry also returns 401.
    user.is_active = True
    session_row = db_session.execute(
        select(UserSession).where(UserSession.user_id == user.id)
    ).scalar_one()
    session_row.created_at = datetime.now(UTC) - timedelta(hours=2)
    session_row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db_session.commit()
    assert client.get("/api/auth/me").status_code == 401

    # Tampered token returns 401.
    client.cookies.set(settings.session_cookie_name, "tampered-token-value")
    assert client.get("/api/auth/me").status_code == 401


def test_logout_revokes_session_and_rejects_reused_cookie(
    client: TestClient,
    db_session: Session,
) -> None:
    settings = get_settings()
    user = _create_user(db_session)

    login_res = client.post(
        "/api/auth/login",
        json={"identifier": user.email, "password": "BalanzPass123!"},
    )
    raw_token = login_res.cookies.get(settings.session_cookie_name)
    assert raw_token is not None

    logout_res = client.post("/api/auth/logout")
    assert logout_res.status_code == 200

    session_row = db_session.execute(
        select(UserSession).where(UserSession.token_hash == hash_session_token(raw_token))
    ).scalar_one()
    assert session_row.revoked_at is not None

    # Even if a client replays the revoked cookie, /me must reject it.
    client.cookies.set(settings.session_cookie_name, raw_token)
    assert client.get("/api/auth/me").status_code == 401


def test_change_password_updates_hash_and_revokes_other_sessions(
    client: TestClient,
    db_session: Session,
) -> None:
    settings = get_settings()
    user = _create_user(db_session, password="OldPassword123!")

    # Session A
    login_a = client.post(
        "/api/auth/login",
        json={"identifier": user.email, "password": "OldPassword123!"},
    )
    token_a = login_a.cookies.get(settings.session_cookie_name)
    assert token_a is not None

    # Session B
    client.cookies.clear()
    login_b = client.post(
        "/api/auth/login",
        json={"identifier": user.email, "password": "OldPassword123!"},
    )
    token_b = login_b.cookies.get(settings.session_cookie_name)
    assert token_b is not None

    # Wrong current password -> 400
    bad_current = client.post(
        "/api/auth/change-password",
        json={"current_password": "WrongPassword!", "new_password": "NewPassword456!"},
    )
    assert bad_current.status_code == 400

    # Same password -> 400
    same_pw = client.post(
        "/api/auth/change-password",
        json={"current_password": "OldPassword123!", "new_password": "OldPassword123!"},
    )
    assert same_pw.status_code == 400

    # Short new password -> 422
    short_pw = client.post(
        "/api/auth/change-password",
        json={"current_password": "OldPassword123!", "new_password": "short"},
    )
    assert short_pw.status_code == 422

    # Valid password change from Session B
    ok_res = client.post(
        "/api/auth/change-password",
        json={"current_password": "OldPassword123!", "new_password": "NewPassword456!"},
    )
    assert ok_res.status_code == 200

    # Session B remains active
    assert client.get("/api/auth/me").status_code == 200

    # Session A was revoked
    client.cookies.set(settings.session_cookie_name, token_a)
    assert client.get("/api/auth/me").status_code == 401

    # Old password fails, new password works
    client.cookies.clear()
    assert (
        client.post(
            "/api/auth/login",
            json={"identifier": user.email, "password": "OldPassword123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"identifier": user.email, "password": "NewPassword456!"},
        ).status_code
        == 200
    )


def test_login_rate_limiting_returns_429_after_repeated_failures(
    client: TestClient,
    db_session: Session,
) -> None:
    user = _create_user(db_session)

    for _ in range(5):
        res = client.post(
            "/api/auth/login",
            json={"identifier": user.email, "password": "WrongPassword!"},
        )
        assert res.status_code == 401

    blocked = client.post(
        "/api/auth/login",
        json={"identifier": user.email, "password": "BalanzPass123!"},
    )
    assert blocked.status_code == 429


def test_csrf_same_origin_blocks_cross_site_mutations(
    client: TestClient,
    db_session: Session,
) -> None:
    user = _create_user(db_session)

    evil_origin = client.post(
        "/api/auth/login",
        json={"identifier": user.email, "password": "BalanzPass123!"},
        headers={"Origin": "https://evil.example"},
    )
    assert evil_origin.status_code == 403

    cross_site_fetch = client.post(
        "/api/auth/logout",
        headers={"Sec-Fetch-Site": "cross-site"},
    )
    assert cross_site_fetch.status_code == 403

    same_origin = client.post(
        "/api/auth/login",
        json={"identifier": user.email, "password": "BalanzPass123!"},
        headers={"Origin": "http://testserver", "Sec-Fetch-Site": "same-origin"},
    )
    assert same_origin.status_code == 200


def test_require_admin_dependency_enforces_roles(
    client: TestClient,
    db_session: Session,
) -> None:
    member = _create_user(db_session, role=UserRole.MEMBER.value)
    admin = _create_user(db_session, role=UserRole.ADMIN.value)

    # Unauthenticated -> 401
    assert client.get("/api/test-admin-only").status_code == 401

    # Member -> 403
    client.post(
        "/api/auth/login",
        json={"identifier": member.username, "password": "BalanzPass123!"},
    )
    assert client.get("/api/test-admin-only").status_code == 403

    # Admin -> 200
    client.cookies.clear()
    client.post(
        "/api/auth/login",
        json={"identifier": admin.username, "password": "BalanzPass123!"},
    )
    res = client.get("/api/test-admin-only")
    assert res.status_code == 200
    assert res.json() == {"admin": admin.username}


def test_patch_me_updates_display_name_and_username_and_rejects_duplicates(
    client: TestClient,
    db_session: Session,
) -> None:
    user = _create_user(db_session)
    other = _create_user(db_session)
    old_username = user.username
    original_email = user.email

    # Unauthenticated -> 401
    assert client.patch("/api/auth/me", json={"display_name": "Sin Sesión"}).status_code == 401

    client.post(
        "/api/auth/login",
        json={"identifier": user.username, "password": "BalanzPass123!"},
    )

    # Cross-site mutation -> 403
    csrf_res = client.patch(
        "/api/auth/me",
        json={"display_name": "Evil"},
        headers={"Origin": "https://evil.example"},
    )
    assert csrf_res.status_code == 403

    # Duplicate username -> 409
    dup_res = client.patch("/api/auth/me", json={"username": other.username.upper()})
    assert dup_res.status_code == 409

    # Invalid username format -> 422
    bad_res = client.patch("/api/auth/me", json={"username": "no spaces!"})
    assert bad_res.status_code == 422

    # Valid update normalizes username and preserves email
    new_username = f"nuevo_{uuid4().hex[:8]}"
    ok_res = client.patch(
        "/api/auth/me",
        json={
            "display_name": "  Cristian Actualizado  ",
            "username": f"  {new_username.upper()}  ",
        },
    )
    assert ok_res.status_code == 200
    body = ok_res.json()
    assert body["display_name"] == "Cristian Actualizado"
    assert body["username"] == new_username
    assert body["email"] == original_email

    # Can log in with the new username and old username no longer works
    client.cookies.clear()
    assert (
        client.post(
            "/api/auth/login",
            json={"identifier": old_username, "password": "BalanzPass123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"identifier": new_username, "password": "BalanzPass123!"},
        ).status_code
        == 200
    )
