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
        login_rate_limiter.reset()


def _seed_user(db: Session, *, display_name: str, role: UserRole = UserRole.MEMBER) -> Profile:
    suffix = uuid4().hex[:8]
    user = Profile(
        email=f"pay_{suffix}@example.com",
        username=f"pay_{suffix}",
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


def _create_individual_debt(
    client: TestClient,
    *,
    creditor: Profile,
    debtor_type: str,
    debtor_id: str,
    amount: str = "20.00",
    title: str = "Cena",
    expense_date: str = "2026-12-08",
) -> str:
    _login(client, creditor.username)
    res = client.post(
        "/api/expenses/individual",
        json={
            "title": title,
            "amount": amount,
            "expense_date": expense_date,
            "counterparty_type": debtor_type,
            "counterparty_id": debtor_id,
            "payer": "me",
        },
    )
    assert res.status_code == 201
    return res.json()["debt"]["id"]


def test_double_confirmation_flow_partial_to_settled(
    client: TestClient,
    db_session: Session,
) -> None:
    creditor = _seed_user(db_session, display_name="Cristian")
    debtor = _seed_user(db_session, display_name="David")
    outsider = _seed_user(db_session, display_name="Tercero")

    debt_id = _create_individual_debt(
        client,
        creditor=creditor,
        debtor_type="user",
        debtor_id=str(debtor.id),
        amount="20.00",
    )

    # Creditor cannot submit payment on behalf of a registered debtor -> 403
    _login(client, creditor.username)
    assert (
        client.post(
            f"/api/debts/{debt_id}/payments",
            json={"amount": "10.00", "payment_method": "cash"},
        ).status_code
        == 403
    )

    # Outsider gets 404
    _login(client, outsider.username)
    assert (
        client.post(
            f"/api/debts/{debt_id}/payments",
            json={"amount": "10.00", "payment_method": "cash"},
        ).status_code
        == 404
    )

    # Debtor proposes partial payment of 8.00 -> pending, balance DOES NOT drop yet
    _login(client, debtor.username)
    p1_res = client.post(
        f"/api/debts/{debt_id}/payments",
        json={"amount": "8.00", "payment_method": "transfer", "note": "Primera parte"},
    )
    assert p1_res.status_code == 201
    p1_data = p1_res.json()
    p1_id = p1_data["payment"]["id"]
    assert p1_data["payment"]["status"] == "pending"
    assert p1_data["debt"]["confirmed_paid"] == "0.00"
    assert p1_data["debt"]["pending_amount"] == "8.00"
    assert p1_data["debt"]["remaining_amount"] == "20.00"
    assert p1_data["debt"]["available_to_propose"] == "12.00"
    assert p1_data["debt"]["status"] == "open"

    # Debtor cannot confirm own payment -> 403
    assert client.post(f"/api/payments/{p1_id}/confirm").status_code == 403
    assert client.post(f"/api/payments/{p1_id}/reject", json={}).status_code == 403

    # Outsider cannot confirm -> 404
    _login(client, outsider.username)
    assert client.post(f"/api/payments/{p1_id}/confirm").status_code == 404

    # Creditor sees it in pending-confirmations and confirms it
    _login(client, creditor.username)
    pending_list = client.get("/api/payments/pending-confirmations").json()
    assert pending_list["total"] == 1
    assert pending_list["items"][0]["payment_id"] == p1_id
    assert pending_list["items"][0]["amount"] == "8.00"

    confirm1 = client.post(f"/api/payments/{p1_id}/confirm")
    assert confirm1.status_code == 200
    c1_data = confirm1.json()
    assert c1_data["payment"]["status"] == "confirmed"
    assert c1_data["debt"]["confirmed_paid"] == "8.00"
    assert c1_data["debt"]["remaining_amount"] == "12.00"
    assert c1_data["debt"]["status"] == "open"

    # Double-confirming same payment -> 409
    assert client.post(f"/api/payments/{p1_id}/confirm").status_code == 409

    # Debtor pays remaining 12.00 -> creditor confirms -> debt automatically settled
    _login(client, debtor.username)
    p2_id = client.post(
        f"/api/debts/{debt_id}/payments",
        json={"amount": "12.00", "payment_method": "cash"},
    ).json()["payment"]["id"]

    _login(client, creditor.username)
    confirm2 = client.post(f"/api/payments/{p2_id}/confirm")
    assert confirm2.status_code == 200
    c2_data = confirm2.json()
    assert c2_data["debt"]["remaining_amount"] == "0.00"
    assert c2_data["debt"]["confirmed_paid"] == "20.00"
    assert c2_data["debt"]["status"] == "settled"
    assert c2_data["debt"]["settled_at"] is not None
    assert c2_data["debt"]["can_submit_payment"] is False

    # Dashboard balance is now 0.00 and pending confirmations is 0
    dash = client.get("/api/dashboard").json()
    assert dash["owed_to_me_total"] == "0.00"
    assert dash["pending_confirmations_count"] == 0

    # History contains the debt plus both confirmed payments
    hist = client.get("/api/history").json()
    payment_events = [h for h in hist["items"] if h["event_type"] == "payment"]
    assert len(payment_events) == 2
    assert all(ev["status"] == "confirmed" for ev in payment_events)

    # Cannot submit new payments on settled debt -> 409
    _login(client, debtor.username)
    assert (
        client.post(
            f"/api/debts/{debt_id}/payments",
            json={"amount": "1.00", "payment_method": "cash"},
        ).status_code
        == 409
    )


def test_option_a_pending_reservation_and_rejection_releases_quota(
    client: TestClient,
    db_session: Session,
) -> None:
    creditor = _seed_user(db_session, display_name="Cristian")
    debtor = _seed_user(db_session, display_name="David")

    debt_id = _create_individual_debt(
        client,
        creditor=creditor,
        debtor_type="user",
        debtor_id=str(debtor.id),
        amount="15.00",
    )

    _login(client, debtor.username)

    # Propose 10.00 -> available becomes 5.00
    p1 = client.post(
        f"/api/debts/{debt_id}/payments",
        json={"amount": "10.00", "payment_method": "transfer"},
    )
    assert p1.status_code == 201
    p1_id = p1.json()["payment"]["id"]

    # Attempting to propose 6.00 exceeds reserved available (5.00) -> 409 (Option A!)
    over = client.post(
        f"/api/debts/{debt_id}/payments",
        json={"amount": "6.00", "payment_method": "cash"},
    )
    assert over.status_code == 409

    # Zero or negative amount -> 422
    assert (
        client.post(
            f"/api/debts/{debt_id}/payments",
            json={"amount": "0.00", "payment_method": "cash"},
        ).status_code
        == 422
    )

    # Creditor rejects p1 with note -> balance stays 15.00 and full 15.00 quota is freed
    _login(client, creditor.username)
    reject_res = client.post(
        f"/api/payments/{p1_id}/reject",
        json={"rejection_note": "No recibí la transferencia todavía"},
    )
    assert reject_res.status_code == 200
    r_data = reject_res.json()
    assert r_data["payment"]["status"] == "rejected"
    assert r_data["payment"]["rejection_note"] == "No recibí la transferencia todavía"
    assert r_data["debt"]["remaining_amount"] == "15.00"
    assert r_data["debt"]["pending_amount"] == "0.00"

    # Re-rejecting or confirming already rejected payment -> 409
    assert client.post(f"/api/payments/{p1_id}/confirm").status_code == 409

    # Debtor can now propose the full 15.00 because rejected amount was released
    _login(client, debtor.username)
    p2 = client.post(
        f"/api/debts/{debt_id}/payments",
        json={"amount": "15.00", "payment_method": "transfer"},
    )
    assert p2.status_code == 201
    assert p2.json()["debt"]["available_to_propose"] == "0.00"


def test_creditor_can_record_traceable_external_payment_for_unlinked_guest(
    client: TestClient,
    db_session: Session,
) -> None:
    creditor = _seed_user(db_session, display_name="Cristian")
    _login(client, creditor.username)

    guest_id = client.post("/api/guests", json={"display_name": "Mateo Sin Cuenta"}).json()["id"]
    debt_id = _create_individual_debt(
        client,
        creditor=creditor,
        debtor_type="guest",
        debtor_id=guest_id,
        amount="10.00",
        title="Parrillada",
    )

    detail_before = client.get(f"/api/debts/{debt_id}").json()
    assert detail_before["can_submit_payment"] is True
    assert detail_before["is_guest_external_payment_mode"] is True

    # Overpayment rejected -> 409
    assert (
        client.post(
            f"/api/debts/{debt_id}/payments",
            json={"amount": "10.01", "payment_method": "cash"},
        ).status_code
        == 409
    )

    # Partial external payment -> confirmed immediately with creditor traceability
    pay1 = client.post(
        f"/api/debts/{debt_id}/payments",
        json={"amount": "4.00", "payment_method": "cash", "note": "Pagó en efectivo"},
    )
    assert pay1.status_code == 201
    p1 = pay1.json()
    assert p1["payment"]["status"] == "confirmed"
    assert p1["payment"]["submitted_by"] == str(creditor.id)
    assert p1["payment"]["confirmed_by"] == str(creditor.id)
    assert p1["debt"]["remaining_amount"] == "6.00"
    assert p1["debt"]["status"] == "open"

    # Remaining 6.00 settles the guest debt
    pay2 = client.post(
        f"/api/debts/{debt_id}/payments",
        json={"amount": "6.00", "payment_method": "transfer"},
    )
    assert pay2.status_code == 201
    assert pay2.json()["debt"]["status"] == "settled"
    assert pay2.json()["debt"]["remaining_amount"] == "0.00"


def test_bulk_payment_across_multiple_debts_and_bulk_confirmation(
    client: TestClient,
    db_session: Session,
) -> None:
    creditor = _seed_user(db_session, display_name="Karen")
    debtor = _seed_user(db_session, display_name="Cristian")

    # 6 debts totaling USD 23.50 (3.50 + 4.00 + 5.00 + 2.50 + 4.50 + 4.00 = 23.50)
    amounts = ["3.50", "4.00", "5.00", "2.50", "4.50", "4.00"]
    debt_ids = [
        _create_individual_debt(
            client,
            creditor=creditor,
            debtor_type="user",
            debtor_id=str(debtor.id),
            amount=amt,
            title=f"Gasto {idx + 1}",
        )
        for idx, amt in enumerate(amounts)
    ]

    _login(client, debtor.username)

    # Overpayment rejected -> 409
    assert (
        client.post(
            "/api/payments/bulk",
            json={
                "counterparty_kind": "user",
                "counterparty_id": str(creditor.id),
                "payment_method": "transfer",
                "amount": "24.00",
            },
        ).status_code
        == 409
    )

    # Total bulk payment of USD 23.50 creates 6 pending payments atomically
    bulk_res = client.post(
        "/api/payments/bulk",
        json={
            "counterparty_kind": "user",
            "counterparty_id": str(creditor.id),
            "payment_method": "transfer",
            "note": "Pago total de las 6 deudas",
        },
    )
    assert bulk_res.status_code == 201
    bulk_data = bulk_res.json()
    assert bulk_data["total_amount"] == "23.50"
    assert bulk_data["payments_count"] == 6
    assert bulk_data["status"] == "pending"
    assert bulk_data["settled_debts_count"] == 0
    payment_ids = [item["payment_id"] for item in bulk_data["items"]]

    # Trying to pay again while all 6 are pending -> 409
    assert (
        client.post(
            "/api/payments/bulk",
            json={
                "counterparty_kind": "user",
                "counterparty_id": str(creditor.id),
                "payment_method": "cash",
            },
        ).status_code
        == 409
    )

    # Debtor cannot bulk-confirm their own payments -> 403
    assert (
        client.post("/api/payments/confirm-bulk", json={"payment_ids": payment_ids}).status_code
        == 403
    )

    # Creditor bulk-confirms all 6 pending payments at once -> all 6 debts settled!
    _login(client, creditor.username)
    confirm_res = client.post("/api/payments/confirm-bulk", json={"payment_ids": payment_ids})
    assert confirm_res.status_code == 200
    c_data = confirm_res.json()
    assert c_data["confirmed_count"] == 6
    assert c_data["settled_debts_count"] == 6
    assert c_data["total_amount"] == "23.50"

    for d_id in debt_ids:
        detail = client.get(f"/api/debts/{d_id}").json()
        assert detail["status"] == "settled"
        assert detail["remaining_amount"] == "0.00"


def test_bulk_payment_partial_fifo_and_unlinked_guest_collection(
    client: TestClient,
    db_session: Session,
) -> None:
    creditor = _seed_user(db_session, display_name="Cristian")
    _login(client, creditor.username)
    guest_id = client.post("/api/guests", json={"display_name": "Mateo Invitado"}).json()["id"]

    d1 = _create_individual_debt(
        client,
        creditor=creditor,
        debtor_type="guest",
        debtor_id=guest_id,
        amount="10.00",
        title="Primera deuda",
        expense_date="2026-12-01",
    )
    d2 = _create_individual_debt(
        client,
        creditor=creditor,
        debtor_type="guest",
        debtor_id=guest_id,
        amount="15.00",
        title="Segunda deuda",
        expense_date="2026-12-10",
    )

    # Creditor collects USD 14.00 -> settles d1 (10.00) and applies 4.00 to d2 (remaining 11.00)
    res = client.post(
        "/api/payments/bulk",
        json={
            "counterparty_kind": "guest",
            "counterparty_id": guest_id,
            "direction": "owed_to_me",
            "payment_method": "cash",
            "amount": "14.00",
            "note": "Abono parcial grupal",
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["status"] == "confirmed"
    assert data["payments_count"] == 2
    assert data["settled_debts_count"] == 1
    assert client.get(f"/api/debts/{d1}").json()["status"] == "settled"
    d2_detail = client.get(f"/api/debts/{d2}").json()
    assert d2_detail["status"] == "open"
    assert d2_detail["remaining_amount"] == "11.00"


def test_bulk_payment_respects_selected_debt_ids_and_custom_order(
    client: TestClient,
    db_session: Session,
) -> None:
    creditor = _seed_user(db_session, display_name="Karen")
    debtor = _seed_user(db_session, display_name="Cristian")

    d_small = _create_individual_debt(
        client,
        creditor=creditor,
        debtor_type="user",
        debtor_id=str(debtor.id),
        amount="3.00",
        title="Café",
        expense_date="2026-12-01",
    )
    d_large = _create_individual_debt(
        client,
        creditor=creditor,
        debtor_type="user",
        debtor_id=str(debtor.id),
        amount="12.00",
        title="Cena",
        expense_date="2026-12-05",
    )
    d_medium = _create_individual_debt(
        client,
        creditor=creditor,
        debtor_type="user",
        debtor_id=str(debtor.id),
        amount="7.00",
        title="Almuerzo",
        expense_date="2026-12-03",
    )

    # Debtor selects only d_large and d_medium (highest value first) and pays 15.00
    _login(client, debtor.username)
    res = client.post(
        "/api/payments/bulk",
        json={
            "counterparty_kind": "user",
            "counterparty_id": str(creditor.id),
            "payment_method": "transfer",
            "amount": "15.00",
            "debt_ids": [d_large, d_medium],
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["payments_count"] == 2
    assert data["items"][0]["debt_id"] == d_large
    assert data["items"][0]["amount"] == "12.00"
    assert data["items"][1]["debt_id"] == d_medium
    assert data["items"][1]["amount"] == "3.00"

    # Unselected debt d_small remains completely untouched
    small_detail = client.get(f"/api/debts/{d_small}").json()
    assert small_detail["pending_amount"] == "0.00"
    assert small_detail["remaining_amount"] == "3.00"
