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


def _create_ind_expense(
    client: TestClient,
    *,
    title: str,
    amount: str,
    expense_date: str,
    counterparty_type: str,
    counterparty_id: str,
    payer: str,
) -> dict:
    res = client.post(
        "/api/expenses/individual",
        json={
            "title": title,
            "amount": amount,
            "currency": "USD",
            "expense_date": expense_date,
            "counterparty_type": counterparty_type,
            "counterparty_id": counterparty_id,
            "payer": payer,
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert res.status_code == 201
    return res.json()


def test_offset_simple_and_multi_debt_with_double_confirmation_and_traceability(
    client: TestClient, db_session: Session
) -> None:
    cristian = _create_user(db_session, prefix="cristian", display_name="Cristian")
    karen = _create_user(db_session, prefix="karen", display_name="Karen")
    outsider = _create_user(db_session, prefix="outsider", display_name="Outsider")

    _login(client, cristian.username)

    # Karen owes Cristian USD 100.00
    karen_debt = _create_ind_expense(
        client,
        title="Concierto",
        amount="100.00",
        expense_date="2026-12-01",
        counterparty_type="user",
        counterparty_id=str(karen.id),
        payer="me",
    )["debt"]

    # Cristian owes Karen 3 debts: 20 + 50 + 10 = 80
    d1 = _create_ind_expense(
        client,
        title="Almuerzo",
        amount="20.00",
        expense_date="2026-12-02",
        counterparty_type="user",
        counterparty_id=str(karen.id),
        payer="counterparty",
    )["debt"]
    d2 = _create_ind_expense(
        client,
        title="Supermercado",
        amount="50.00",
        expense_date="2026-12-03",
        counterparty_type="user",
        counterparty_id=str(karen.id),
        payer="counterparty",
    )["debt"]
    d3 = _create_ind_expense(
        client,
        title="Café",
        amount="10.00",
        expense_date="2026-12-04",
        counterparty_type="user",
        counterparty_id=str(karen.id),
        payer="counterparty",
    )["debt"]

    # 1. Candidates should show Karen with max offset = 80.00
    cand_res = client.get("/api/offsets/candidates")
    assert cand_res.status_code == 200
    cands = cand_res.json()["items"]
    assert len(cands) == 1
    assert cands[0]["display_name"] == "Karen"
    assert cands[0]["max_offset_amount"] == "80.00"
    assert len(cands[0]["owed_to_me_debts"]) == 1
    assert len(cands[0]["i_owe_debts"]) == 3

    # 2. Preview selective subset (only d1=20 and d3=10 -> 30.00)
    sub_preview = client.post(
        "/api/offsets/preview",
        json={
            "counterparty_kind": "user",
            "counterparty_id": str(karen.id),
            "owed_to_me_debt_ids": [karen_debt["id"]],
            "i_owe_debt_ids": [d1["id"], d3["id"]],
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert sub_preview.status_code == 200
    assert sub_preview.json()["offset_amount"] == "30.00"
    assert sub_preview.json()["owed_to_me_allocations"][0]["remaining_after"] == "70.00"

    # 3. Create full offset (80.00) -> pending awaiting Karen's confirmation
    create_res = client.post(
        "/api/offsets",
        json={
            "counterparty_kind": "user",
            "counterparty_id": str(karen.id),
            "note": "Cuadre semanal",
        },
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert create_res.status_code == 201
    offset = create_res.json()
    offset_id = offset["id"]
    assert offset["status"] == "pending"
    assert offset["total_amount"] == "80.00"
    assert offset["is_proposer"] is True
    assert offset["can_confirm"] is False
    assert offset["can_cancel"] is True

    # While pending: balances must NOT have decreased yet, and quota IS reserved!
    dash_c = client.get("/api/dashboard").json()
    assert dash_c["owed_to_me_total"] == "100.00"
    assert dash_c["i_owe_total"] == "80.00"
    assert dash_c["pending_confirmations_count"] == 0  # offset payments excluded from individual inbox

    # Proposer cannot self-confirm
    assert (
        client.post(
            f"/api/offsets/{offset_id}/confirm",
            headers={"Sec-Fetch-Site": "same-origin"},
        ).status_code
        == 403
    )

    # Outsider gets 404
    _login(client, outsider.username)
    assert client.get(f"/api/offsets/{offset_id}").status_code == 404
    assert (
        client.post(
            f"/api/offsets/{offset_id}/confirm",
            headers={"Sec-Fetch-Site": "same-origin"},
        ).status_code
        == 404
    )

    # Karen sees the pending offset on dashboard and pending inbox
    _login(client, karen.username)
    dash_k = client.get("/api/dashboard").json()
    assert dash_k["pending_offsets_count"] == 1
    assert dash_k["pending_confirmations_count"] == 0

    pending_offsets = client.get("/api/offsets/pending-confirmations").json()["items"]
    assert len(pending_offsets) == 1
    assert pending_offsets[0]["id"] == offset_id
    assert pending_offsets[0]["can_confirm"] is True
    # From Karen's perspective: she is owed the 3 debts (20+50+10) and owes the 100 debt
    assert len(pending_offsets[0]["owed_to_me_items"]) == 3
    assert len(pending_offsets[0]["i_owe_items"]) == 1
    assert pending_offsets[0]["summary_before"] == {"owed_to_me": "80.00", "i_owe": "100.00"}
    assert pending_offsets[0]["summary_after"] == {"owed_to_me": "0.00", "i_owe": "20.00"}

    # Individual payment confirm on an offset payment MUST be rejected (409)
    offset_pay_id = pending_offsets[0]["owed_to_me_items"][0]["payment_id"]
    assert (
        client.post(
            f"/api/payments/{offset_pay_id}/confirm",
            headers={"Sec-Fetch-Site": "same-origin"},
        ).status_code
        == 409
    )

    # Karen confirms the offset -> atomic settlement!
    conf_res = client.post(
        f"/api/offsets/{offset_id}/confirm",
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert conf_res.status_code == 200
    assert conf_res.json()["status"] == "confirmed"
    assert conf_res.json()["summary_before"] is None
    assert conf_res.json()["summary_after"] is None

    # Check Karen's dashboard: she now only owes Cristian USD 20.00 (100 - 80), owed_to_me = 0.00!
    dash_k_after = client.get("/api/dashboard").json()
    assert dash_k_after["owed_to_me_total"] == "0.00"
    assert dash_k_after["i_owe_total"] == "20.00"
    assert dash_k_after["pending_offsets_count"] == 0

    # Check Karen's debt detail shows traceability note explaining how it was offset!
    karen_debt_detail = client.get(f"/api/debts/{karen_debt['id']}").json()
    assert karen_debt_detail["remaining_amount"] == "20.00"
    assert karen_debt_detail["status"] == "open"
    assert karen_debt_detail["payments"][0]["payment_method"] == "offset"
    assert "Almuerzo" in karen_debt_detail["payments"][0]["note"]
    assert "Supermercado" in karen_debt_detail["payments"][0]["note"]
    assert "Café" in karen_debt_detail["payments"][0]["note"]

    # Check Cristian's 3 debts are settled and his dashboard shows owed_to_me = 20.00, i_owe = 0.00
    _login(client, cristian.username)
    dash_c_after = client.get("/api/dashboard").json()
    assert dash_c_after["owed_to_me_total"] == "20.00"
    assert dash_c_after["i_owe_total"] == "0.00"
    for debt_id in (d1["id"], d2["id"], d3["id"]):
        dd = client.get(f"/api/debts/{debt_id}").json()
        assert dd["status"] == "settled"
        assert dd["remaining_amount"] == "0.00"
        assert "Concierto" in dd["payments"][0]["note"]


def test_offset_reject_cancel_and_unlinked_guest_immediate_settlement(
    client: TestClient, db_session: Session
) -> None:
    cristian = _create_user(db_session, prefix="cristian", display_name="Cristian")
    karen = _create_user(db_session, prefix="karen", display_name="Karen")

    _login(client, cristian.username)
    _create_ind_expense(
        client,
        title="Cena",
        amount="20.00",
        expense_date="2026-12-01",
        counterparty_type="user",
        counterparty_id=str(karen.id),
        payer="me",
    )
    _create_ind_expense(
        client,
        title="Taxi",
        amount="15.00",
        expense_date="2026-12-02",
        counterparty_type="user",
        counterparty_id=str(karen.id),
        payer="counterparty",
    )

    # Create offset -> Karen rejects -> quota is released and candidate reappears
    off1 = client.post(
        "/api/offsets",
        json={"counterparty_kind": "user", "counterparty_id": str(karen.id)},
        headers={"Sec-Fetch-Site": "same-origin"},
    ).json()
    assert off1["total_amount"] == "15.00"

    # While pending, no available quota remains for a second offset
    assert client.get("/api/offsets/candidates").json()["items"] == []

    _login(client, karen.username)
    rej = client.post(
        f"/api/offsets/{off1['id']}/reject",
        json={"rejection_note": "Prefiero pagarte aparte"},
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"

    # Quota released! Cristian can propose again and cancel it himself
    _login(client, cristian.username)
    assert len(client.get("/api/offsets/candidates").json()["items"]) == 1

    off2 = client.post(
        "/api/offsets",
        json={"counterparty_kind": "user", "counterparty_id": str(karen.id)},
        headers={"Sec-Fetch-Site": "same-origin"},
    ).json()
    cancel_res = client.post(
        f"/api/offsets/{off2['id']}/cancel",
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"
    assert len(client.get("/api/offsets/candidates").json()["items"]) == 1

    # Unlinked guest offset applies immediately with traceability
    guest_id = client.post(
        "/api/guests",
        json={"display_name": "Mateo Invitado"},
        headers={"Sec-Fetch-Site": "same-origin"},
    ).json()["id"]
    _create_ind_expense(
        client,
        title="Entradas",
        amount="25.00",
        expense_date="2026-12-01",
        counterparty_type="guest",
        counterparty_id=guest_id,
        payer="me",
    )
    _create_ind_expense(
        client,
        title="Bebidas",
        amount="10.00",
        expense_date="2026-12-02",
        counterparty_type="guest",
        counterparty_id=guest_id,
        payer="counterparty",
    )

    guest_off = client.post(
        "/api/offsets",
        json={"counterparty_kind": "guest", "counterparty_id": guest_id},
        headers={"Sec-Fetch-Site": "same-origin"},
    )
    assert guest_off.status_code == 201
    g_body = guest_off.json()
    assert g_body["status"] == "confirmed"
    assert g_body["total_amount"] == "10.00"
    assert g_body["is_guest_unlinked"] is True
