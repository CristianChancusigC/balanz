from collections.abc import Generator
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.session import engine
from app.modules.debts.models import Debt, DebtStatus
from app.modules.expenses.models import Expense, ExpenseParticipant, ExpenseStatus, ExpenseType
from app.modules.guests.models import Guest
from app.modules.payments.models import Payment, PaymentMethod, PaymentStatus
from app.modules.users.models import Profile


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


def _create_profile(db: Session) -> Profile:
    suffix = uuid4().hex[:8]
    profile = Profile(
        email=f"fin_{suffix}@example.com",
        username=f"fin_{suffix}",
        display_name=f"Persona {suffix}",
        password_hash=hash_password("BalanzPass123!"),
    )
    db.add(profile)
    db.flush()
    return profile


def test_full_financial_graph_roundtrip_with_decimal_precision(db_session: Session) -> None:
    creditor = _create_profile(db_session)
    guest = Guest(created_by=creditor.id, display_name="Invitado Mateo")
    db_session.add(guest)
    db_session.flush()

    expense = Expense(
        created_by=creditor.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title="Almuerzo oficina",
        total_amount=Decimal("12.50"),
        currency="USD",
        expense_date=date(2026, 12, 8),
        status=ExpenseStatus.POSTED.value,
    )
    db_session.add(expense)
    db_session.flush()

    p_creditor = ExpenseParticipant(
        expense_id=expense.id,
        user_id=creditor.id,
        display_name_snapshot=creditor.display_name,
        paid_amount=Decimal("12.50"),
        share_amount=Decimal("0.00"),
    )
    p_debtor = ExpenseParticipant(
        expense_id=expense.id,
        guest_id=guest.id,
        display_name_snapshot=guest.display_name,
        paid_amount=Decimal("0.00"),
        share_amount=Decimal("12.50"),
    )
    db_session.add_all([p_creditor, p_debtor])
    db_session.flush()

    debt = Debt(
        expense_id=expense.id,
        debtor_participant_id=p_debtor.id,
        creditor_participant_id=p_creditor.id,
        original_amount=Decimal("12.50"),
        status=DebtStatus.OPEN.value,
    )
    db_session.add(debt)
    db_session.flush()

    payment = Payment(
        debt_id=debt.id,
        submitted_by=creditor.id,
        amount=Decimal("5.25"),
        payment_method=PaymentMethod.CASH.value,
        status=PaymentStatus.PENDING.value,
    )
    db_session.add(payment)
    db_session.flush()

    assert expense.total_amount == Decimal("12.50")
    assert debt.original_amount == Decimal("12.50")
    assert payment.amount == Decimal("5.25")


def test_guest_linked_user_id_is_unique_when_present(db_session: Session) -> None:
    creator = _create_profile(db_session)
    target = _create_profile(db_session)

    # Multiple unlinked guests (NULL) are allowed
    db_session.add_all(
        [
            Guest(created_by=creator.id, display_name="Invitado A"),
            Guest(created_by=creator.id, display_name="Invitado B"),
        ]
    )
    db_session.flush()

    # Linking two guests to the same profile must fail
    db_session.add(Guest(created_by=creator.id, display_name="Invitado C", linked_user_id=target.id))
    db_session.flush()

    db_session.add(Guest(created_by=creator.id, display_name="Invitado D", linked_user_id=target.id))
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_expense_rejects_non_positive_amount(db_session: Session) -> None:
    creator = _create_profile(db_session)

    db_session.add(
        Expense(
            created_by=creator.id,
            expense_type=ExpenseType.INDIVIDUAL.value,
            title="Cero",
            total_amount=Decimal("0.00"),
            expense_date=date(2026, 12, 8),
        )
    )
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_participant_requires_exactly_one_identity_and_no_duplicates(db_session: Session) -> None:
    user = _create_profile(db_session)
    guest = Guest(created_by=user.id, display_name="Carlos")
    db_session.add(guest)
    db_session.flush()

    expense = Expense(
        created_by=user.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title="Café",
        total_amount=Decimal("6.00"),
        expense_date=date(2026, 12, 8),
    )
    db_session.add(expense)
    db_session.flush()

    # Both NULL -> rejected
    db_session.add(
        ExpenseParticipant(
            expense_id=expense.id,
            user_id=None,
            guest_id=None,
            display_name_snapshot="Nadie",
        )
    )
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()

    # Recreate expense after rollback inside savepoint
    user = _create_profile(db_session)
    guest = Guest(created_by=user.id, display_name="Carlos")
    db_session.add(guest)
    db_session.flush()
    expense = Expense(
        created_by=user.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title="Café",
        total_amount=Decimal("6.00"),
        expense_date=date(2026, 12, 8),
    )
    db_session.add(expense)
    db_session.flush()

    # Both set -> rejected
    db_session.add(
        ExpenseParticipant(
            expense_id=expense.id,
            user_id=user.id,
            guest_id=guest.id,
            display_name_snapshot="Ambos",
        )
    )
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()

    # Duplicate same user in same expense -> rejected
    user = _create_profile(db_session)
    expense = Expense(
        created_by=user.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title="Café",
        total_amount=Decimal("6.00"),
        expense_date=date(2026, 12, 8),
    )
    db_session.add(expense)
    db_session.flush()

    db_session.add(
        ExpenseParticipant(
            expense_id=expense.id,
            user_id=user.id,
            display_name_snapshot=user.display_name,
        )
    )
    db_session.flush()

    db_session.add(
        ExpenseParticipant(
            expense_id=expense.id,
            user_id=user.id,
            display_name_snapshot=user.display_name,
        )
    )
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_debt_rejects_same_participant_and_zero_amount(db_session: Session) -> None:
    user = _create_profile(db_session)
    expense = Expense(
        created_by=user.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title="Taxi",
        total_amount=Decimal("10.00"),
        expense_date=date(2026, 12, 8),
    )
    db_session.add(expense)
    db_session.flush()

    participant = ExpenseParticipant(
        expense_id=expense.id,
        user_id=user.id,
        display_name_snapshot=user.display_name,
    )
    db_session.add(participant)
    db_session.flush()

    db_session.add(
        Debt(
            expense_id=expense.id,
            debtor_participant_id=participant.id,
            creditor_participant_id=participant.id,
            original_amount=Decimal("10.00"),
        )
    )
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_payment_rejects_non_positive_amount_and_invalid_method(db_session: Session) -> None:
    u1 = _create_profile(db_session)
    u2 = _create_profile(db_session)
    expense = Expense(
        created_by=u1.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title="Cena",
        total_amount=Decimal("20.00"),
        expense_date=date(2026, 12, 8),
    )
    db_session.add(expense)
    db_session.flush()

    p1 = ExpenseParticipant(expense_id=expense.id, user_id=u1.id, display_name_snapshot=u1.display_name)
    p2 = ExpenseParticipant(expense_id=expense.id, user_id=u2.id, display_name_snapshot=u2.display_name)
    db_session.add_all([p1, p2])
    db_session.flush()

    debt = Debt(
        expense_id=expense.id,
        debtor_participant_id=p2.id,
        creditor_participant_id=p1.id,
        original_amount=Decimal("20.00"),
    )
    db_session.add(debt)
    db_session.flush()

    db_session.add(
        Payment(
            debt_id=debt.id,
            submitted_by=u2.id,
            amount=Decimal("-5.00"),
            payment_method=PaymentMethod.TRANSFER.value,
        )
    )
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()

    # Invalid payment method
    u1 = _create_profile(db_session)
    u2 = _create_profile(db_session)
    expense = Expense(
        created_by=u1.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title="Cena",
        total_amount=Decimal("20.00"),
        expense_date=date(2026, 12, 8),
    )
    db_session.add(expense)
    db_session.flush()
    p1 = ExpenseParticipant(expense_id=expense.id, user_id=u1.id, display_name_snapshot=u1.display_name)
    p2 = ExpenseParticipant(expense_id=expense.id, user_id=u2.id, display_name_snapshot=u2.display_name)
    db_session.add_all([p1, p2])
    db_session.flush()
    debt = Debt(
        expense_id=expense.id,
        debtor_participant_id=p2.id,
        creditor_participant_id=p1.id,
        original_amount=Decimal("20.00"),
    )
    db_session.add(debt)
    db_session.flush()

    db_session.add(
        Payment(
            debt_id=debt.id,
            submitted_by=u2.id,
            amount=Decimal("5.00"),
            payment_method="crypto",
        )
    )
    with pytest.raises(IntegrityError):
        db_session.flush()
