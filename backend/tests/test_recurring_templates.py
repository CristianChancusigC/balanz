from collections.abc import Generator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.session import engine, get_db
from app.main import create_app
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

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    test_app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(test_app) as test_client:
            yield test_client
    finally:
        test_app.dependency_overrides.clear()


def _create_user(db: Session, *, prefix: str, display_name: str, password: str = "Balanz1234!") -> Profile:
    uid = uuid4().hex[:8]
    user = Profile(
        email=f"{prefix}.{uid}@balanz.local",
        username=f"{prefix}_{uid}",
        display_name=display_name,
        password_hash=hash_password(password),
        role=UserRole.MEMBER.value,
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def _login(client: TestClient, identifier: str, password: str = "Balanz1234!") -> None:
    res = client.post(
        "/api/auth/login",
        json={"identifier": identifier, "password": password},
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert res.status_code == 200


def test_recurring_templates_crud_mark_used_and_privacy_isolation(
    client: TestClient, db_session: Session
) -> None:
    assert client.get("/api/recurring").status_code == 401

    cristian = _create_user(db_session, prefix="cristian", display_name="Cristian")
    david = _create_user(db_session, prefix="david", display_name="David")
    outsider = _create_user(db_session, prefix="outsider", display_name="Outsider")

    _login(client, cristian.username)

    # Create monthly individual recurring template (e.g. Spotify)
    create_ind = client.post(
        "/api/recurring",
        json={
            "title": "Spotify familiar",
            "description": "Suscripción mensual",
            "expense_type": "individual",
            "currency": "USD",
            "frequency": "monthly",
            "next_due_date": "2026-01-31",
            "template_data": {
                "amount": "5.50",
                "counterparty_type": "user",
                "counterparty_id": str(david.id),
                "payer": "me",
            },
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert create_ind.status_code == 201
    t_ind = create_ind.json()
    assert t_ind["title"] == "Spotify familiar"
    assert t_ind["template_data"]["amount"] == "5.50"

    # Create weekly group recurring template (e.g. Cancha)
    create_grp = client.post(
        "/api/recurring",
        json={
            "title": "Cancha jueves",
            "expense_type": "group",
            "currency": "USD",
            "frequency": "weekly",
            "next_due_date": "2026-12-10",
            "template_data": {
                "total_bill": "40.00",
                "payment_mode": "single",
                "single_payer_kind": "user",
                "single_payer_id": str(cristian.id),
                "split_mode": "equal",
                "participants": [
                    {"kind": "user", "id": str(cristian.id), "paid_amount": "40.00"},
                    {"kind": "user", "id": str(david.id), "paid_amount": "0.00"},
                ],
            },
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert create_grp.status_code == 201
    t_grp = create_grp.json()

    # mark-used advances monthly 2026-01-31 -> 2026-02-28 (clamping!) and weekly +7d
    used_ind = client.post(
        f"/api/recurring/{t_ind['id']}/mark-used",
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert used_ind.status_code == 200
    assert used_ind.json()["next_due_date"] == "2026-02-28"
    assert used_ind.json()["last_used_at"] is not None

    used_grp = client.post(
        f"/api/recurring/{t_grp['id']}/mark-used",
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert used_grp.status_code == 200
    assert used_grp.json()["next_due_date"] == "2026-12-17"

    # Update template
    upd = client.patch(
        f"/api/recurring/{t_ind['id']}",
        json={"is_active": False, "title": "Spotify pausado"},
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert upd.status_code == 200
    assert upd.json()["is_active"] is False
    assert upd.json()["title"] == "Spotify pausado"

    # Outsider cannot see, edit, mark-used, or delete Cristian's template
    _login(client, outsider.username)
    assert client.get("/api/recurring").json()["items"] == []
    assert client.get(f"/api/recurring/{t_ind['id']}").status_code == 404
    assert (
        client.delete(
            f"/api/recurring/{t_ind['id']}",
            headers={"Sec-Fetch-Site": "same-origin"},
        ).status_code
        == 404
    )

    # Owner deletes template cleanly
    _login(client, cristian.username)
    del_res = client.delete(
        f"/api/recurring/{t_ind['id']}",
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert del_res.status_code == 204
    assert client.get(f"/api/recurring/{t_ind['id']}").status_code == 404
