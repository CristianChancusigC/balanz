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
from app.modules.expenses.settlement import (
    SettlementValidationError,
    calculate_group_shares,
    calculate_settlement_transfers,
)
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


def _seed_user(db: Session, *, display_name: str, role: UserRole = UserRole.MEMBER) -> Profile:
    suffix = uuid4().hex[:8]
    user = Profile(
        email=f"grp_{suffix}@example.com",
        username=f"grp_{suffix}",
        display_name=display_name,
        password_hash=hash_password("BalanzPass123!"),
        role=role.value,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _login(client: TestClient, username: str) -> None:
    client.cookies.clear()
    res = client.post("/api/auth/login", json={"identifier": username, "password": "BalanzPass123!"})
    assert res.status_code == 200


def test_settlement_engine_matches_master_doc_example_and_option_a_rounding() -> None:
    # Master doc Section 5.3 example: Cristian 40, David 20, Andrés 0, Mateo 0 (total 60, equal split 15 each)
    shares = calculate_group_shares(
        total_amount=Decimal("60.00"),
        split_mode="equal",
        participant_count=4,
    )
    assert shares == [Decimal("15.00")] * 4

    balances = [
        Decimal("40.00") - shares[0],  # +25
        Decimal("20.00") - shares[1],  # +5
        Decimal("0.00") - shares[2],   # -15
        Decimal("0.00") - shares[3],   # -15
    ]
    transfers = calculate_settlement_transfers(balances)
    assert transfers == [
        (2, 0, Decimal("15.00")),
        (3, 0, Decimal("10.00")),
        (3, 1, Decimal("5.00")),
    ]

    # Option A cent rounding: 10.00 / 3 -> 3.34, 3.33, 3.33 (exact sum 10.00)
    equal_odd = calculate_group_shares(
        total_amount=Decimal("10.00"),
        split_mode="equal",
        participant_count=3,
    )
    assert equal_odd == [Decimal("3.34"), Decimal("3.33"), Decimal("3.33")]
    assert sum(equal_odd, Decimal("0.00")) == Decimal("10.00")

    # Percentage split with rounding -> exact sum 10.00
    pct_shares = calculate_group_shares(
        total_amount=Decimal("10.00"),
        split_mode="percentage",
        participant_count=3,
        percentages=[Decimal("33.33"), Decimal("33.33"), Decimal("33.34")],
    )
    assert sum(pct_shares, Decimal("0.00")) == Decimal("10.00")

    # Invalid custom sum / invalid percentage sum raise errors
    with pytest.raises(SettlementValidationError):
        calculate_group_shares(
            total_amount=Decimal("10.00"),
            split_mode="custom",
            participant_count=2,
            custom_shares=[Decimal("4.00"), Decimal("5.00")],
        )
    with pytest.raises(SettlementValidationError):
        calculate_group_shares(
            total_amount=Decimal("10.00"),
            split_mode="percentage",
            participant_count=2,
            percentages=[Decimal("50.00"), Decimal("40.00")],
        )


def test_group_outing_preview_create_debts_payments_and_privacy(
    client: TestClient,
    db_session: Session,
) -> None:
    cristian = _seed_user(db_session, display_name="Cristian")
    david = _seed_user(db_session, display_name="David")
    andres = _seed_user(db_session, display_name="Andrés")
    outsider = _seed_user(db_session, display_name="Tercero")

    _login(client, cristian.username)
    mateo_guest_id = client.post("/api/guests", json={"display_name": "Mateo Invitado"}).json()["id"]

    payload = {
        "title": "Cena viernes",
        "description": "Parrillada entre amigos",
        "currency": "USD",
        "expense_date": "2026-12-08",
        "split_mode": "equal",
        "participants": [
            {"kind": "user", "id": str(cristian.id), "paid_amount": "40.00"},
            {"kind": "user", "id": str(david.id), "paid_amount": "20.00"},
            {"kind": "user", "id": str(andres.id), "paid_amount": "0.00"},
            {"kind": "guest", "id": mateo_guest_id, "paid_amount": "0.00"},
        ],
    }

    # Preview does not persist anything
    preview_res = client.post("/api/expenses/group/preview", json=payload)
    assert preview_res.status_code == 200
    preview = preview_res.json()
    assert preview["total_amount"] == "60.00"
    assert len(preview["transfers"]) == 3
    assert preview["transfers"][0] == {
        "debtor_display_name": "Andrés",
        "creditor_display_name": "Cristian",
        "debtor_kind": "user",
        "creditor_kind": "user",
        "amount": "15.00",
    }
    assert client.get("/api/expenses/group").json()["total"] == 0

    # Confirm group outing -> persists expense, participants, and 3 real debts
    create_res = client.post("/api/expenses/group", json=payload)
    assert create_res.status_code == 201
    outing = create_res.json()
    outing_id = outing["id"]
    assert outing["total_amount"] == "60.00"
    assert len(outing["participants"]) == 4
    assert len(outing["debts"]) == 3

    # Cristian's dashboard shows +25.00 owed to him (15 from Andrés + 10 from Mateo)
    c_dash = client.get("/api/dashboard").json()
    assert c_dash["owed_to_me_total"] == "25.00"
    assert c_dash["i_owe_total"] == "0.00"

    # Andrés sees he owes 15.00 to Cristian and can pay it using normal Phase 3 flow
    _login(client, andres.username)
    a_dash = client.get("/api/dashboard").json()
    assert a_dash["i_owe_total"] == "15.00"
    andres_debt_id = a_dash["recent_debts"][0]["id"]

    pay_res = client.post(
        f"/api/debts/{andres_debt_id}/payments",
        json={"amount": "15.00", "payment_method": "transfer"},
    )
    assert pay_res.status_code == 201
    pay_id = pay_res.json()["payment"]["id"]

    # Group outing can no longer be cancelled now that one debt has a pending payment -> 409
    _login(client, cristian.username)
    assert client.post(f"/api/expenses/{outing_id}/cancel").status_code == 409

    # Confirm Andrés' payment -> Cristian's owed balance drops from 25.00 to 10.00
    assert client.post(f"/api/payments/{pay_id}/confirm").status_code == 200
    assert client.get("/api/dashboard").json()["owed_to_me_total"] == "10.00"

    # Outsider cannot see the outing
    _login(client, outsider.username)
    assert client.get("/api/expenses/group").json()["total"] == 0
    assert client.get(f"/api/expenses/group/{outing_id}").status_code == 404


def test_group_outing_custom_percentage_validations_and_cancellation(
    client: TestClient,
    db_session: Session,
) -> None:
    cristian = _seed_user(db_session, display_name="Cristian")
    david = _seed_user(db_session, display_name="David")
    ana = _seed_user(db_session, display_name="Ana")

    _login(client, cristian.username)

    # Creator excluded -> 400
    assert (
        client.post(
            "/api/expenses/group/preview",
            json={
                "title": "Sin mí",
                "expense_date": "2026-12-08",
                "split_mode": "equal",
                "participants": [
                    {"kind": "user", "id": str(david.id), "paid_amount": "10.00"},
                    {"kind": "user", "id": str(ana.id), "paid_amount": "0.00"},
                ],
            },
        ).status_code
        == 400
    )

    # Duplicate participant -> 400
    assert (
        client.post(
            "/api/expenses/group/preview",
            json={
                "title": "Duplicado",
                "expense_date": "2026-12-08",
                "split_mode": "equal",
                "participants": [
                    {"kind": "user", "id": str(cristian.id), "paid_amount": "10.00"},
                    {"kind": "user", "id": str(cristian.id), "paid_amount": "0.00"},
                ],
            },
        ).status_code
        == 400
    )

    # Custom split valid -> create and then cancel cleanly
    custom_res = client.post(
        "/api/expenses/group",
        json={
            "title": "Boliche",
            "expense_date": "2026-12-08",
            "split_mode": "custom",
            "participants": [
                {"kind": "user", "id": str(cristian.id), "paid_amount": "30.00", "share_amount": "10.00"},
                {"kind": "user", "id": str(david.id), "paid_amount": "0.00", "share_amount": "12.00"},
                {"kind": "user", "id": str(ana.id), "paid_amount": "0.00", "share_amount": "8.00"},
            ],
        },
    )
    assert custom_res.status_code == 201
    outing_id = custom_res.json()["id"]
    assert client.get("/api/dashboard").json()["owed_to_me_total"] == "20.00"

    # Cancel group outing -> cancels expense and all generated debts
    assert client.post(f"/api/expenses/{outing_id}/cancel").status_code == 200
    assert client.get("/api/dashboard").json()["owed_to_me_total"] == "0.00"
    cancelled_detail = client.get(f"/api/expenses/group/{outing_id}").json()
    assert cancelled_detail["status"] == "cancelled"
    assert all(d["status"] == "cancelled" for d in cancelled_detail["debts"])
