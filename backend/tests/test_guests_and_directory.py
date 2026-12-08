from collections.abc import Generator
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.session import engine, get_db
from app.main import create_app
from app.modules.auth.rate_limit import login_rate_limiter
from app.modules.expenses.models import Expense, ExpenseParticipant, ExpenseType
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
    is_active: bool = True,
    display_name: str | None = None,
) -> Profile:
    suffix = uuid4().hex[:8]
    user = Profile(
        email=f"dir_{suffix}@example.com",
        username=f"dir_{suffix}",
        display_name=display_name or f"Persona {suffix}",
        password_hash=hash_password("BalanzPass123!"),
        role=role.value,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _login(client: TestClient, username: str) -> None:
    client.cookies.clear()
    res = client.post("/api/auth/login", json={"identifier": username, "password": "BalanzPass123!"})
    assert res.status_code == 200


def test_user_directory_returns_only_active_users_with_minimal_fields(
    client: TestClient,
    db_session: Session,
) -> None:
    assert client.get("/api/users/directory").status_code == 401

    me = _seed_user(db_session, display_name="Cristian")
    active_friend = _seed_user(db_session, display_name="David Activo")
    inactive_friend = _seed_user(db_session, display_name="David Inactivo", is_active=False)

    _login(client, me.username)
    res = client.get("/api/users/directory", params={"search": "David"})
    assert res.status_code == 200
    items = res.json()["items"]
    ids = {item["id"] for item in items}

    assert str(active_friend.id) in ids
    assert str(inactive_friend.id) not in ids
    assert str(me.id) not in ids

    sample = next(item for item in items if item["id"] == str(active_friend.id))
    assert set(sample.keys()) == {"id", "username", "display_name"}


def test_guests_visibility_is_scoped_to_creator_except_admin(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    alice = _seed_user(db_session)
    bob = _seed_user(db_session)

    # Alice creates a guest
    _login(client, alice.username)
    g_alice_res = client.post("/api/guests", json={"display_name": "  Invitado de Alice  "})
    assert g_alice_res.status_code == 201
    g_alice = g_alice_res.json()
    assert g_alice["display_name"] == "Invitado de Alice"
    assert g_alice["linked_user_id"] is None

    # Bob creates a guest
    _login(client, bob.username)
    g_bob_res = client.post("/api/guests", json={"display_name": "Invitado de Bob"})
    assert g_bob_res.status_code == 201
    g_bob = g_bob_res.json()

    # Bob only sees Bob's guest
    bob_list = client.get("/api/guests").json()["items"]
    bob_ids = {item["id"] for item in bob_list}
    assert g_bob["id"] in bob_ids
    assert g_alice["id"] not in bob_ids

    # Admin sees both guests
    _login(client, admin.username)
    admin_list = client.get("/api/guests").json()["items"]
    admin_ids = {item["id"] for item in admin_list}
    assert g_alice["id"] in admin_ids
    assert g_bob["id"] in admin_ids


def test_admin_guest_linking_validations_and_conflicts(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    creator = _seed_user(db_session)
    target = _seed_user(db_session)
    inactive = _seed_user(db_session, is_active=False)

    _login(client, creator.username)
    guest1_id = client.post("/api/guests", json={"display_name": "Mateo Invitado"}).json()["id"]
    guest2_id = client.post("/api/guests", json={"display_name": "Otro Invitado"}).json()["id"]

    # Non-admin cannot link -> 403
    assert (
        client.post(f"/api/admin/guests/{guest1_id}/link", json={"user_id": str(target.id)}).status_code
        == 403
    )

    _login(client, admin.username)

    # Cannot link to inactive profile -> 400
    assert (
        client.post(
            f"/api/admin/guests/{guest1_id}/link",
            json={"user_id": str(inactive.id)},
        ).status_code
        == 400
    )

    # Successful link -> 200
    link_res = client.post(
        f"/api/admin/guests/{guest1_id}/link",
        json={"user_id": str(target.id)},
    )
    assert link_res.status_code == 200
    linked = link_res.json()
    assert linked["linked_user_id"] == str(target.id)
    assert linked["linked_user_username"] == target.username
    assert linked["linked_at"] is not None

    # Re-linking already linked guest -> 409
    assert (
        client.post(
            f"/api/admin/guests/{guest1_id}/link",
            json={"user_id": str(creator.id)},
        ).status_code
        == 409
    )

    # Linking another guest to already-linked profile -> 409
    assert (
        client.post(
            f"/api/admin/guests/{guest2_id}/link",
            json={"user_id": str(target.id)},
        ).status_code
        == 409
    )


def test_admin_guest_link_blocks_coexistence_in_same_expense(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN)
    target = _seed_user(db_session)

    _login(client, admin.username)
    guest_id = client.post("/api/guests", json={"display_name": "Conflicto"}).json()["id"]

    expense = Expense(
        created_by=admin.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title="Gasto compartido",
        total_amount=Decimal("10.00"),
        expense_date=date(2026, 12, 8),
    )
    db_session.add(expense)
    db_session.flush()
    db_session.add_all(
        [
            ExpenseParticipant(
                expense_id=expense.id,
                user_id=target.id,
                display_name_snapshot=target.display_name,
            ),
            ExpenseParticipant(
                expense_id=expense.id,
                guest_id=guest_id,
                display_name_snapshot="Conflicto",
            ),
        ]
    )
    db_session.commit()

    res = client.post(
        f"/api/admin/guests/{guest_id}/link",
        json={"user_id": str(target.id)},
    )
    assert res.status_code == 409
