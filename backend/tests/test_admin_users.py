from collections.abc import Generator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.cli import create_admin_command
from app.core.config import get_settings
from app.core.security import hash_password, hash_session_token
from app.db.session import engine, get_db
from app.main import create_app
from app.modules.auth.models import UserSession
from app.modules.auth.rate_limit import login_rate_limiter
from app.modules.recurring.models import RecurringTemplate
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

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    test_app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(test_app) as test_client:
            yield test_client
    finally:
        test_app.dependency_overrides.clear()
        login_rate_limiter.reset()


def _seed_user(
    db: Session,
    *,
    role: UserRole = UserRole.MEMBER,
    password: str = "BalanzPass123!",
    is_active: bool = True,
) -> Profile:
    suffix = uuid4().hex[:8]
    user = Profile(
        email=f"u_{suffix}@example.com",
        username=f"u_{suffix}",
        display_name=f"Persona {suffix}",
        password_hash=hash_password(password),
        role=role.value,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _login_as(client: TestClient, identifier: str, password: str = "BalanzPass123!") -> str:
    settings = get_settings()
    client.cookies.clear()
    res = client.post("/api/auth/login", json={"identifier": identifier, "password": password})
    assert res.status_code == 200
    token = res.cookies.get(settings.session_cookie_name)
    assert token is not None
    return token


def test_admin_endpoints_reject_unauthenticated_and_member_users(
    client: TestClient,
    db_session: Session,
) -> None:
    member = _seed_user(db_session, role=UserRole.MEMBER)

    # Unauthenticated -> 401
    assert client.get("/api/admin/users").status_code == 401
    assert (
        client.post(
            "/api/admin/users",
            json={
                "email": "new@example.com",
                "username": "newuser",
                "display_name": "Nuevo",
                "password": "Password123!",
            },
        ).status_code
        == 401
    )

    # Member -> 403
    _login_as(client, member.username)
    assert client.get("/api/admin/users").status_code == 403
    assert (
        client.post(
            "/api/admin/users",
            json={
                "email": "new@example.com",
                "username": "newuser",
                "display_name": "Nuevo",
                "password": "Password123!",
            },
        ).status_code
        == 403
    )
    assert client.patch(f"/api/admin/users/{member.id}", json={"role": "admin"}).status_code == 403
    assert (
        client.post(
            f"/api/admin/users/{member.id}/reset-password",
            json={"new_password": "Password456!"},
        ).status_code
        == 403
    )


def test_admin_create_list_and_duplicate_conflict(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    _login_as(client, admin.username)

    suffix = uuid4().hex[:8]
    create_res = client.post(
        "/api/admin/users",
        json={
            "email": f"  Amigo.{suffix}@Example.COM ",
            "username": f" Amigo_{suffix} ",
            "display_name": "  David Pérez  ",
            "password": "TempPassword123!",
            "role": "member",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["email"] == f"amigo.{suffix}@example.com"
    assert created["username"] == f"amigo_{suffix}"
    assert created["display_name"] == "David Pérez"
    assert created["role"] == "member"
    assert created["is_active"] is True
    assert "password_hash" not in created

    # Duplicate email -> 409
    dup_email = client.post(
        "/api/admin/users",
        json={
            "email": f"amigo.{suffix}@example.com",
            "username": f"other_{suffix}",
            "display_name": "Otro",
            "password": "TempPassword123!",
        },
    )
    assert dup_email.status_code == 409

    # Duplicate username -> 409
    dup_username = client.post(
        "/api/admin/users",
        json={
            "email": f"other.{suffix}@example.com",
            "username": f"amigo_{suffix}",
            "display_name": "Otro",
            "password": "TempPassword123!",
        },
    )
    assert dup_username.status_code == 409

    # List with search filter
    list_res = client.get("/api/admin/users", params={"search": f"amigo_{suffix}"})
    assert list_res.status_code == 200
    payload = list_res.json()
    assert payload["total"] == 1
    assert payload["items"][0]["id"] == created["id"]
    assert "password_hash" not in payload["items"][0]

    # Newly created user can log in immediately
    _login_as(client, f"amigo_{suffix}", "TempPassword123!")
    assert client.get("/api/auth/me").status_code == 200


def test_admin_deactivate_user_revokes_active_sessions_immediately(
    client: TestClient,
    db_session: Session,
) -> None:
    settings = get_settings()
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    member = _seed_user(db_session, role=UserRole.MEMBER)

    member_token = _login_as(client, member.username)

    # Admin deactivates member
    _login_as(client, admin.username)
    patch_res = client.patch(f"/api/admin/users/{member.id}", json={"is_active": False})
    assert patch_res.status_code == 200
    assert patch_res.json()["is_active"] is False

    # Verify session row was revoked in DB
    session_row = db_session.execute(
        select(UserSession).where(UserSession.token_hash == hash_session_token(member_token))
    ).scalar_one()
    assert session_row.revoked_at is not None

    # Member token is rejected immediately
    client.cookies.set(settings.session_cookie_name, member_token)
    assert client.get("/api/auth/me").status_code == 401

    # Admin reactivates member -> can log in again
    _login_as(client, admin.username)
    reactivate_res = client.patch(f"/api/admin/users/{member.id}", json={"is_active": True})
    assert reactivate_res.status_code == 200
    assert reactivate_res.json()["is_active"] is True

    _login_as(client, member.username)
    assert client.get("/api/auth/me").status_code == 200


def test_admin_cannot_deactivate_or_change_own_role(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    _login_as(client, admin.username)

    assert client.patch(f"/api/admin/users/{admin.id}", json={"role": "member"}).status_code == 400
    assert client.patch(f"/api/admin/users/{admin.id}", json={"is_active": False}).status_code == 400

    # Updating own display_name is allowed
    ok_res = client.patch(f"/api/admin/users/{admin.id}", json={"display_name": "Admin Renombrado"})
    assert ok_res.status_code == 200
    assert ok_res.json()["display_name"] == "Admin Renombrado"


def test_admin_reset_password_revokes_sessions_and_updates_credentials(
    client: TestClient,
    db_session: Session,
) -> None:
    settings = get_settings()
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    member = _seed_user(db_session, role=UserRole.MEMBER, password="OldMemberPass1!")

    member_token = _login_as(client, member.username, "OldMemberPass1!")

    _login_as(client, admin.username)
    reset_res = client.post(
        f"/api/admin/users/{member.id}/reset-password",
        json={"new_password": "ResetMemberPass2!"},
    )
    assert reset_res.status_code == 200

    # Previous member session is revoked
    client.cookies.set(settings.session_cookie_name, member_token)
    assert client.get("/api/auth/me").status_code == 401

    # Old password fails, new password succeeds
    client.cookies.clear()
    assert (
        client.post(
            "/api/auth/login",
            json={"identifier": member.username, "password": "OldMemberPass1!"},
        ).status_code
        == 401
    )
    _login_as(client, member.username, "ResetMemberPass2!")
    assert client.get("/api/auth/me").status_code == 200


def test_admin_mutations_enforce_csrf_same_origin(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    _login_as(client, admin.username)

    blocked = client.post(
        "/api/admin/users",
        json={
            "email": "csrf@example.com",
            "username": "csrfuser",
            "display_name": "CSRF",
            "password": "Password123!",
        },
        headers={"Origin": "https://attacker.example"},
    )
    assert blocked.status_code == 403


def test_cli_create_admin_is_idempotent(client: TestClient, db_session: Session) -> None:
    suffix = uuid4().hex[:8]
    email = f"admin_{suffix}@example.com"
    username = f"admin_{suffix}"

    code1, msg1 = create_admin_command(
        db_session,
        email=email,
        username=username,
        display_name="Admin Inicial",
        password="SuperAdminPassword1!",
    )
    assert code1 == 0
    assert "creado correctamente" in msg1

    # Second run with same admin is idempotent and does not change password
    code2, msg2 = create_admin_command(
        db_session,
        email=email,
        username=username,
        display_name="Admin Inicial",
        password="DifferentPassword2!",
    )
    assert code2 == 0
    assert "ya existe" in msg2

    # First password still works
    _login_as(client, username, "SuperAdminPassword1!")
    assert client.get("/api/admin/users").status_code == 200


def test_admin_update_username_and_reject_duplicate(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    member = _seed_user(db_session, role=UserRole.MEMBER)
    other = _seed_user(db_session, role=UserRole.MEMBER)
    _login_as(client, admin.username)

    # Conflict with another user's username -> 409
    conflict = client.patch(
        f"/api/admin/users/{member.id}",
        json={"username": other.username.upper()},
    )
    assert conflict.status_code == 409

    # Valid update normalizes username
    new_username = f"editado_{uuid4().hex[:8]}"
    ok = client.patch(
        f"/api/admin/users/{member.id}",
        json={"display_name": "Miembro Editado", "username": f" {new_username.upper()} "},
    )
    assert ok.status_code == 200
    assert ok.json()["display_name"] == "Miembro Editado"
    assert ok.json()["username"] == new_username


def test_admin_delete_user_without_history_and_block_self_or_member(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    unused_member = _seed_user(db_session, role=UserRole.MEMBER)

    # Member creates a session and a private recurring template (no shared/financial history)
    _login_as(client, unused_member.username)
    db_session.add(
        RecurringTemplate(
            created_by=unused_member.id,
            title="Café semanal",
            description="Plantilla privada",
            expense_type="individual",
            currency="USD",
            frequency="weekly",
            is_active=True,
            template_data={"amount": "3.50"},
        )
    )
    db_session.commit()

    # Member cannot call delete -> 403
    assert client.delete(f"/api/admin/users/{admin.id}").status_code == 403

    # Admin cannot delete themselves -> 400
    _login_as(client, admin.username)
    assert client.delete(f"/api/admin/users/{admin.id}").status_code == 400

    # Non-existent user -> 404
    assert client.delete(f"/api/admin/users/{uuid4()}").status_code == 404

    # Unused member can be deleted permanently -> 204
    delete_res = client.delete(f"/api/admin/users/{unused_member.id}")
    assert delete_res.status_code == 204

    assert db_session.get(Profile, unused_member.id) is None
    assert (
        db_session.execute(
            select(UserSession).where(UserSession.user_id == unused_member.id)
        ).first()
        is None
    )
    assert (
        db_session.execute(
            select(RecurringTemplate).where(RecurringTemplate.created_by == unused_member.id)
        ).first()
        is None
    )


def test_admin_delete_user_with_financial_history_returns_409(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    debtor = _seed_user(db_session, role=UserRole.MEMBER)

    _login_as(client, admin.username)
    expense_res = client.post(
        "/api/expenses/individual",
        json={
            "title": "Almuerzo oficina",
            "amount": "12.00",
            "currency": "USD",
            "expense_date": "2026-12-14",
            "counterparty_type": "user",
            "counterparty_id": str(debtor.id),
            "payer": "me",
        },
    )
    assert expense_res.status_code == 201

    delete_res = client.delete(f"/api/admin/users/{debtor.id}")
    assert delete_res.status_code == 409
    assert "desactivarlo" in delete_res.json()["detail"].lower()
    assert db_session.get(Profile, debtor.id) is not None
