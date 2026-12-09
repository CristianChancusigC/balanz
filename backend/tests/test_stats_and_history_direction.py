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


def test_stats_requires_auth_and_isolates_third_party(client: TestClient, db_session: Session) -> None:
    assert client.get("/api/stats").status_code == 401

    alice = _create_user(db_session, prefix="alice", display_name="Alice")
    bob = _create_user(db_session, prefix="bob", display_name="Bob")
    outsider = _create_user(db_session, prefix="outsider", display_name="Outsider")

    _login(client, alice.username)
    res = client.post(
        "/api/expenses/individual",
        json={
            "title": "Café",
            "amount": "15.00",
            "currency": "USD",
            "expense_date": "2026-11-10",
            "counterparty_type": "user",
            "counterparty_id": str(bob.id),
            "payer": "me",
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert res.status_code == 201

    _login(client, outsider.username)
    stats_res = client.get("/api/stats")
    assert stats_res.status_code == 200
    body = stats_res.json()
    assert body["owed_to_me_total"] == "0.00"
    assert body["i_owe_total"] == "0.00"
    assert body["total_paid_amount"] == "0.00"
    assert body["total_personal_share"] == "0.00"
    assert body["group_outings_count"] == 0
    assert body["individual_expenses_count"] == 0
    assert body["people_balances"] == []
    assert body["top_counterparties"] == []


def test_personal_stats_distinguishes_paid_vs_share_and_dashboard_people_balances(
    client: TestClient, db_session: Session
) -> None:
    cristian = _create_user(db_session, prefix="cristian", display_name="Cristian")
    david = _create_user(db_session, prefix="david", display_name="David")
    sofia = _create_user(db_session, prefix="sofia", display_name="Sofía")

    _login(client, cristian.username)

    # Create unlinked guest Mateo
    g_res = client.post(
        "/api/guests",
        json={"display_name": "Mateo"},
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert g_res.status_code == 201
    mateo_id = g_res.json()["id"]

    # 1. Group outing (Master Doc 5.6 example): Cristian pays USD 100 among 4 people -> personal share USD 25
    group_res = client.post(
        "/api/expenses/group",
        json={
            "title": "Cena de fin de año",
            "currency": "USD",
            "expense_date": "2026-11-15",
            "split_mode": "equal",
            "participants": [
                {"kind": "user", "id": str(cristian.id), "paid_amount": "100.00"},
                {"kind": "user", "id": str(david.id), "paid_amount": "0.00"},
                {"kind": "user", "id": str(sofia.id), "paid_amount": "0.00"},
                {"kind": "guest", "id": mateo_id, "paid_amount": "0.00"},
            ],
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert group_res.status_code == 201
    group_debts = group_res.json()["debts"]
    david_debt_id = next(d["id"] for d in group_debts if d["debtor_display_name"] == "David")

    # 2. Individual expense where Sofia paid USD 12 for Cristian (Cristian owes Sofia USD 12)
    ind_res = client.post(
        "/api/expenses/individual",
        json={
            "title": "Taxi regreso",
            "amount": "12.00",
            "currency": "USD",
            "expense_date": "2026-12-02",
            "counterparty_type": "user",
            "counterparty_id": str(sofia.id),
            "payer": "counterparty",
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert ind_res.status_code == 201

    # 3. Cancelled individual expense must NOT count toward stats
    cancel_exp = client.post(
        "/api/expenses/individual",
        json={
            "title": "Error duplicado",
            "amount": "50.00",
            "currency": "USD",
            "expense_date": "2026-12-03",
            "counterparty_type": "user",
            "counterparty_id": str(david.id),
            "payer": "me",
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert cancel_exp.status_code == 201
    cancel_res = client.post(
        f"/api/expenses/{cancel_exp.json()['expense_id']}/cancel",
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert cancel_res.status_code == 200

    # 4. David submits a USD 10 partial payment and Cristian confirms it
    _login(client, david.username)
    pay_res = client.post(
        f"/api/debts/{david_debt_id}/payments",
        json={"amount": "10.00", "payment_method": "transfer", "note": "Abono cena"},
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert pay_res.status_code == 201
    pay_id = pay_res.json()["payment"]["id"]

    _login(client, cristian.username)
    conf_res = client.post(
        f"/api/payments/{pay_id}/confirm",
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert conf_res.status_code == 200

    # Check Dashboard people_balances
    dash = client.get("/api/dashboard")
    assert dash.status_code == 200
    dash_body = dash.json()
    # Cristian is owed: David 15 (25 - 10), Sofia 25, Mateo 25 -> 65.00; owes Sofia 12.00
    assert dash_body["owed_to_me_total"] == "65.00"
    assert dash_body["i_owe_total"] == "12.00"
    assert dash_body["net_balance"] == "53.00"

    by_name = {p["display_name"]: p for p in dash_body["people_balances"]}
    assert by_name["David"]["owed_to_me"] == "15.00"
    assert by_name["David"]["i_owe"] == "0.00"
    assert by_name["Mateo"]["owed_to_me"] == "25.00"
    assert by_name["Mateo"]["is_guest_unlinked"] is True
    assert by_name["Sofía"]["owed_to_me"] == "25.00"
    assert by_name["Sofía"]["i_owe"] == "12.00"
    assert by_name["Sofía"]["net_balance"] == "13.00"
    assert by_name["Sofía"]["open_debts_count"] == 2

    # Check History direction filter (owed_to_me vs i_owe) combined with status=open and pagination
    owed_hist = client.get("/api/history?direction=owed_to_me&status=open&page=1&page_size=2")
    assert owed_hist.status_code == 200
    owed_body = owed_hist.json()
    assert owed_body["total"] == 3
    assert owed_body["page"] == 1
    assert owed_body["page_size"] == 2
    assert owed_body["total_pages"] == 2
    assert owed_body["has_next"] is True
    assert owed_body["has_prev"] is False
    owed_items = owed_body["items"]
    assert len(owed_items) == 2
    assert all(item["direction"] == "owed_to_me" and item["status"] == "open" for item in owed_items)

    owed_page2 = client.get("/api/history?direction=owed_to_me&status=open&page=2&page_size=2").json()
    assert len(owed_page2["items"]) == 1
    assert owed_page2["has_next"] is False
    assert owed_page2["has_prev"] is True

    i_owe_hist = client.get("/api/history?direction=i_owe&status=open")
    assert i_owe_hist.status_code == 200
    i_owe_items = i_owe_hist.json()["items"]
    assert len(i_owe_items) == 1
    assert i_owe_items[0]["direction"] == "i_owe"
    assert i_owe_items[0]["counterparty"]["current_display_name"] == "Sofía"
    assert i_owe_items[0]["remaining_amount"] == "12.00"

    # Check Personal Stats (all time)
    stats = client.get("/api/stats")
    assert stats.status_code == 200
    s = stats.json()
    assert s["total_paid_amount"] == "100.00"
    assert s["total_personal_share"] == "37.00"  # 25.00 dinner + 12.00 taxi
    assert s["group_outings_count"] == 1
    assert s["individual_expenses_count"] == 1
    assert s["confirmed_payments_received"] == "10.00"
    assert s["confirmed_payments_sent"] == "0.00"
    assert s["confirmed_payments_total"] == "10.00"
    assert len(s["monthly_spending"]) == 2
    assert s["monthly_spending"][0] == {
        "month": "2026-11",
        "personal_share": "25.00",
        "paid_amount": "100.00",
        "expenses_count": 1,
    }
    assert s["monthly_spending"][1] == {
        "month": "2026-12",
        "personal_share": "12.00",
        "paid_amount": "0.00",
        "expenses_count": 1,
    }
    # Sofia interacted in both dinner and taxi -> 2 interactions, ranked first
    assert s["top_counterparties"][0]["display_name"] == "Sofía"
    assert s["top_counterparties"][0]["interactions_count"] == 2

    # Check date filter on /api/stats (December only)
    dec_stats = client.get("/api/stats?date_from=2026-12-01&date_to=2026-12-31")
    assert dec_stats.status_code == 200
    ds = dec_stats.json()
    assert ds["total_paid_amount"] == "0.00"
    assert ds["total_personal_share"] == "12.00"
    assert ds["group_outings_count"] == 0
    assert ds["individual_expenses_count"] == 1
