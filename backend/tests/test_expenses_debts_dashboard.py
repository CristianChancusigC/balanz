from collections.abc import Generator
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.session import engine, get_db
from app.main import create_app
from app.modules.auth.rate_limit import login_rate_limiter
from app.modules.payments.models import Payment, PaymentMethod, PaymentStatus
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
    display_name: str | None = None,
    is_active: bool = True,
) -> Profile:
    suffix = uuid4().hex[:8]
    user = Profile(
        email=f"exp_{suffix}@example.com",
        username=f"exp_{suffix}",
        display_name=display_name or f"Usuario {suffix}",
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


def test_individual_expense_visibility_perspectives_and_privacy_isolation(
    client: TestClient,
    db_session: Session,
) -> None:
    cristian = _seed_user(db_session, display_name="Cristian")
    david = _seed_user(db_session, display_name="David")
    outsider = _seed_user(db_session, display_name="Tercero")

    # Cristian pays USD 12.50 for lunch -> David owes Cristian
    _login(client, cristian.username)
    create_res = client.post(
        "/api/expenses/individual",
        json={
            "title": "Almuerzo",
            "description": "Menú del día",
            "amount": "12.50",
            "currency": "USD",
            "expense_date": "2026-12-08",
            "counterparty_type": "user",
            "counterparty_id": str(david.id),
            "payer": "me",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    debt_id = created["debt"]["id"]
    assert created["debt"]["direction"] == "owed_to_me"
    assert created["debt"]["remaining_amount"] == "12.50"
    assert created["debt"]["counterparty"]["display_name"] == "David"

    # Cristian's dashboard
    c_dash = client.get("/api/dashboard").json()
    assert c_dash["owed_to_me_total"] == "12.50"
    assert c_dash["i_owe_total"] == "0.00"
    assert c_dash["net_balance"] == "12.50"
    assert c_dash["open_debts_count"] == 1

    # David's perspective -> owes 12.50 to Cristian
    _login(client, david.username)
    d_dash = client.get("/api/dashboard").json()
    assert d_dash["owed_to_me_total"] == "0.00"
    assert d_dash["i_owe_total"] == "12.50"
    assert d_dash["net_balance"] == "-12.50"

    d_detail = client.get(f"/api/debts/{debt_id}")
    assert d_detail.status_code == 200
    assert d_detail.json()["direction"] == "i_owe"
    assert d_detail.json()["counterparty"]["display_name"] == "Cristian"
    assert d_detail.json()["can_cancel_expense"] is False

    # Outsider sees nothing and gets 404 on debt detail
    _login(client, outsider.username)
    o_dash = client.get("/api/dashboard").json()
    assert o_dash["owed_to_me_total"] == "0.00"
    assert o_dash["i_owe_total"] == "0.00"
    assert o_dash["open_debts_count"] == 0
    assert client.get("/api/debts").json()["total"] == 0
    assert client.get("/api/history").json()["total"] == 0
    assert client.get(f"/api/debts/{debt_id}").status_code == 404


def test_individual_expense_when_counterparty_paid(
    client: TestClient,
    db_session: Session,
) -> None:
    cristian = _seed_user(db_session, display_name="Cristian")
    david = _seed_user(db_session, display_name="David")

    _login(client, cristian.username)
    res = client.post(
        "/api/expenses/individual",
        json={
            "title": "Café",
            "amount": "4.75",
            "expense_date": "2026-12-08",
            "counterparty_type": "user",
            "counterparty_id": str(david.id),
            "payer": "counterparty",
        },
    )
    assert res.status_code == 201
    debt = res.json()["debt"]
    assert debt["direction"] == "i_owe"
    assert debt["remaining_amount"] == "4.75"

    _login(client, david.username)
    d_dash = client.get("/api/dashboard").json()
    assert d_dash["owed_to_me_total"] == "4.75"
    assert d_dash["i_owe_total"] == "0.00"


def test_guest_expense_and_history_transfer_after_admin_linking(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = _seed_user(db_session, role=UserRole.ADMIN, display_name="Admin")
    cristian = _seed_user(db_session, display_name="Cristian")
    other = _seed_user(db_session, display_name="Otro")
    mateo_new_account = _seed_user(db_session, display_name="Mateo Cuenta Real")

    # Cristian creates guest Mateo and logs an expense
    _login(client, cristian.username)
    guest_id = client.post("/api/guests", json={"display_name": "Mateo Invitado"}).json()["id"]

    exp_res = client.post(
        "/api/expenses/individual",
        json={
            "title": "Cancha",
            "amount": "15.00",
            "expense_date": "2026-12-07",
            "counterparty_type": "guest",
            "counterparty_id": guest_id,
            "payer": "me",
        },
    )
    assert exp_res.status_code == 201
    debt_id = exp_res.json()["debt"]["id"]
    assert exp_res.json()["debt"]["counterparty"]["is_guest_unlinked"] is True

    # Another member cannot use Cristian's private guest
    _login(client, other.username)
    forbidden_guest = client.post(
        "/api/expenses/individual",
        json={
            "title": "Intento",
            "amount": "5.00",
            "expense_date": "2026-12-08",
            "counterparty_type": "guest",
            "counterparty_id": guest_id,
            "payer": "me",
        },
    )
    assert forbidden_guest.status_code == 404

    # Before linking, mateo_new_account has no debts
    _login(client, mateo_new_account.username)
    assert client.get("/api/dashboard").json()["i_owe_total"] == "0.00"

    # Admin links guest to mateo_new_account
    _login(client, admin.username)
    link_res = client.post(
        f"/api/admin/guests/{guest_id}/link",
        json={"user_id": str(mateo_new_account.id)},
    )
    assert link_res.status_code == 200

    # After linking, mateo_new_account immediately sees the historical debt
    _login(client, mateo_new_account.username)
    m_dash = client.get("/api/dashboard").json()
    assert m_dash["i_owe_total"] == "15.00"
    assert m_dash["open_debts_count"] == 1
    m_detail = client.get(f"/api/debts/{debt_id}").json()
    assert m_detail["direction"] == "i_owe"
    assert m_detail["expense_title"] == "Cancha"

    # Cristian still sees the original snapshot AND linked status
    _login(client, cristian.username)
    c_detail = client.get(f"/api/debts/{debt_id}").json()
    assert c_detail["counterparty"]["display_name"] == "Mateo Invitado"
    assert c_detail["counterparty"]["current_display_name"] == "Mateo Cuenta Real"
    assert c_detail["counterparty"]["is_guest_unlinked"] is False


def test_expense_cancellation_rules_and_payment_balance_calculations(
    client: TestClient,
    db_session: Session,
) -> None:
    cristian = _seed_user(db_session, display_name="Cristian")
    david = _seed_user(db_session, display_name="David")

    _login(client, cristian.username)
    res1 = client.post(
        "/api/expenses/individual",
        json={
            "title": "Cancelable",
            "amount": "20.00",
            "expense_date": "2026-12-08",
            "counterparty_type": "user",
            "counterparty_id": str(david.id),
            "payer": "me",
        },
    ).json()
    exp1_id = res1["expense_id"]

    # Non-creator cannot cancel -> 403
    _login(client, david.username)
    assert client.post(f"/api/expenses/{exp1_id}/cancel").status_code == 403

    # Creator cancels -> 200, balances drop to 0, record remains in history as cancelled
    _login(client, cristian.username)
    assert client.post(f"/api/expenses/{exp1_id}/cancel").status_code == 200
    assert client.post(f"/api/expenses/{exp1_id}/cancel").status_code == 409

    dash_after_cancel = client.get("/api/dashboard").json()
    assert dash_after_cancel["owed_to_me_total"] == "0.00"
    assert dash_after_cancel["open_debts_count"] == 0

    cancelled_hist = client.get("/api/history", params={"status": "cancelled"}).json()
    assert cancelled_hist["total"] == 1
    assert cancelled_hist["items"][0]["status"] == "cancelled"

    # Second expense with pending + confirmed payments
    res2 = client.post(
        "/api/expenses/individual",
        json={
            "title": "Con abonos",
            "amount": "30.00",
            "expense_date": "2026-12-08",
            "counterparty_type": "user",
            "counterparty_id": str(david.id),
            "payer": "me",
        },
    ).json()
    exp2_id = res2["expense_id"]
    debt2_id = res2["debt"]["id"]

    # Seed one confirmed payment (10.00) and one pending payment (8.00)
    db_session.add_all(
        [
            Payment(
                debt_id=debt2_id,
                submitted_by=david.id,
                amount=Decimal("10.00"),
                payment_method=PaymentMethod.TRANSFER.value,
                status=PaymentStatus.CONFIRMED.value,
                confirmed_by=cristian.id,
            ),
            Payment(
                debt_id=debt2_id,
                submitted_by=david.id,
                amount=Decimal("8.00"),
                payment_method=PaymentMethod.CASH.value,
                status=PaymentStatus.PENDING.value,
            ),
        ]
    )
    db_session.commit()

    # Pending payment does NOT reduce remaining_amount (30 - 10 = 20), and increments pending_confirmations_count
    dash = client.get("/api/dashboard").json()
    assert dash["owed_to_me_total"] == "20.00"
    assert dash["pending_confirmations_count"] == 1

    detail = client.get(f"/api/debts/{debt2_id}").json()
    assert detail["confirmed_paid"] == "10.00"
    assert detail["pending_amount"] == "8.00"
    assert detail["remaining_amount"] == "20.00"
    assert detail["can_cancel_expense"] is False

    # Cannot cancel expense that has pending/confirmed payments -> 409
    assert client.post(f"/api/expenses/{exp2_id}/cancel").status_code == 409


def test_individual_expense_validations_and_history_filters(
    client: TestClient,
    db_session: Session,
) -> None:
    cristian = _seed_user(db_session, display_name="Cristian")
    ana = _seed_user(db_session, display_name="Ana María")
    bruno = _seed_user(db_session, display_name="Bruno")

    _login(client, cristian.username)

    # Reject self as counterparty -> 400
    assert (
        client.post(
            "/api/expenses/individual",
            json={
                "title": "Auto",
                "amount": "10.00",
                "expense_date": "2026-12-08",
                "counterparty_type": "user",
                "counterparty_id": str(cristian.id),
                "payer": "me",
            },
        ).status_code
        == 400
    )

    # Reject zero/negative amount -> 422
    assert (
        client.post(
            "/api/expenses/individual",
            json={
                "title": "Negativo",
                "amount": "-5.00",
                "expense_date": "2026-12-08",
                "counterparty_type": "user",
                "counterparty_id": str(ana.id),
                "payer": "me",
            },
        ).status_code
        == 422
    )

    # Create two expenses on different dates with different people
    client.post(
        "/api/expenses/individual",
        json={
            "title": "Desayuno",
            "amount": "8.00",
            "expense_date": "2026-12-01",
            "counterparty_type": "user",
            "counterparty_id": str(ana.id),
            "payer": "me",
        },
    )
    client.post(
        "/api/expenses/individual",
        json={
            "title": "Cine",
            "amount": "14.00",
            "expense_date": "2026-12-08",
            "counterparty_type": "user",
            "counterparty_id": str(bruno.id),
            "payer": "counterparty",
        },
    )

    by_person = client.get("/api/history", params={"person": "Ana"}).json()
    assert by_person["total"] == 1
    assert by_person["items"][0]["title"] == "Desayuno"

    by_date = client.get(
        "/api/history",
        params={"date_from": "2026-12-05", "date_to": "2026-12-10"},
    ).json()
    assert by_date["total"] == 1
    assert by_date["items"][0]["title"] == "Cine"
