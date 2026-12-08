from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.modules.debts.models import Debt, DebtStatus
from app.modules.debts.schemas import DebtItemResponse
from app.modules.debts.service import ZERO, get_user_debt_detail
from app.modules.expenses.models import Expense, ExpenseParticipant, ExpenseStatus, ExpenseType
from app.modules.expenses.schemas import CreateIndividualExpenseRequest, ExpenseMutationResponse
from app.modules.guests.models import Guest
from app.modules.payments.models import Payment, PaymentStatus
from app.modules.users.models import Profile, UserRole


class CounterpartyNotFoundError(Exception):
    pass


class CounterpartyInvalidError(Exception):
    pass


class ExpenseNotFoundError(Exception):
    pass


class ExpenseActionForbiddenError(Exception):
    pass


class ExpenseAlreadyCancelledError(Exception):
    pass


class ExpenseHasPaymentsError(Exception):
    pass


def _resolve_counterparty(
    db: Session,
    *,
    current_user: Profile,
    counterparty_type: str,
    counterparty_id: UUID,
) -> tuple[UUID | None, UUID | None, str]:
    """Return (user_id, guest_id, display_name_snapshot) after access & validity checks."""
    if counterparty_type == "user":
        if counterparty_id == current_user.id:
            raise CounterpartyInvalidError("La contraparte debe ser otra persona")

        target = db.execute(select(Profile).where(Profile.id == counterparty_id)).scalar_one_or_none()
        if target is None:
            raise CounterpartyNotFoundError("Usuario seleccionado no encontrado")
        if not target.is_active:
            raise CounterpartyInvalidError("No se puede registrar un gasto con una cuenta inactiva")
        return target.id, None, target.display_name

    # counterparty_type == "guest"
    guest = db.execute(
        select(Guest).options(joinedload(Guest.linked_user)).where(Guest.id == counterparty_id)
    ).scalar_one_or_none()
    if guest is None:
        raise CounterpartyNotFoundError("Invitado no encontrado")

    if current_user.role != UserRole.ADMIN.value and guest.created_by != current_user.id:
        raise CounterpartyNotFoundError("Invitado no encontrado")

    if guest.linked_user_id is not None:
        if guest.linked_user_id == current_user.id:
            raise CounterpartyInvalidError("No puedes registrar un gasto contigo mismo")
        if guest.linked_user is None or not guest.linked_user.is_active:
            raise CounterpartyInvalidError("La cuenta vinculada a este invitado está inactiva")
        return guest.linked_user_id, None, guest.linked_user.display_name

    return None, guest.id, guest.display_name


def create_individual_expense(
    db: Session,
    *,
    current_user: Profile,
    payload: CreateIndividualExpenseRequest,
) -> ExpenseMutationResponse:
    cp_user_id, cp_guest_id, cp_snapshot = _resolve_counterparty(
        db,
        current_user=current_user,
        counterparty_type=payload.counterparty_type,
        counterparty_id=payload.counterparty_id,
    )

    amount = payload.amount.quantize(Decimal("0.01"))

    expense = Expense(
        created_by=current_user.id,
        expense_type=ExpenseType.INDIVIDUAL.value,
        title=payload.title,
        description=payload.description,
        total_amount=amount,
        currency=payload.currency,
        expense_date=payload.expense_date,
        status=ExpenseStatus.POSTED.value,
    )
    db.add(expense)
    db.flush()

    if payload.payer == "me":
        my_paid, my_share = amount, ZERO
        cp_paid, cp_share = ZERO, amount
    else:
        my_paid, my_share = ZERO, amount
        cp_paid, cp_share = amount, ZERO

    my_participant = ExpenseParticipant(
        expense_id=expense.id,
        user_id=current_user.id,
        display_name_snapshot=current_user.display_name,
        paid_amount=my_paid,
        share_amount=my_share,
    )
    cp_participant = ExpenseParticipant(
        expense_id=expense.id,
        user_id=cp_user_id,
        guest_id=cp_guest_id,
        display_name_snapshot=cp_snapshot,
        paid_amount=cp_paid,
        share_amount=cp_share,
    )
    db.add_all([my_participant, cp_participant])
    db.flush()

    creditor_p = my_participant if payload.payer == "me" else cp_participant
    debtor_p = cp_participant if payload.payer == "me" else my_participant

    debt = Debt(
        expense_id=expense.id,
        debtor_participant_id=debtor_p.id,
        creditor_participant_id=creditor_p.id,
        original_amount=amount,
        status=DebtStatus.OPEN.value,
    )
    db.add(debt)
    db.commit()

    detail = get_user_debt_detail(db, current_user=current_user, debt_id=debt.id)
    assert detail is not None
    return ExpenseMutationResponse(
        expense_id=expense.id,
        status=expense.status,
        debt=DebtItemResponse.model_validate(detail.model_dump()),
    )


def cancel_expense(
    db: Session,
    *,
    current_user: Profile,
    expense_id: UUID,
) -> Expense:
    expense = db.execute(
        select(Expense).options(joinedload(Expense.debts)).where(Expense.id == expense_id)
    ).scalars().unique().one_or_none()
    if expense is None:
        raise ExpenseNotFoundError

    is_allowed = (
        expense.created_by == current_user.id
        or current_user.role == UserRole.ADMIN.value
    )
    if not is_allowed:
        raise ExpenseActionForbiddenError

    if expense.status == ExpenseStatus.CANCELLED.value:
        raise ExpenseAlreadyCancelledError

    debt_ids = [d.id for d in expense.debts]
    if debt_ids:
        blocking_payment = db.execute(
            select(Payment.id).where(
                Payment.debt_id.in_(debt_ids),
                Payment.status.in_([PaymentStatus.PENDING.value, PaymentStatus.CONFIRMED.value]),
            )
        ).first()
        if blocking_payment is not None:
            raise ExpenseHasPaymentsError

    now = datetime.now(UTC)
    expense.status = ExpenseStatus.CANCELLED.value
    expense.cancelled_by = current_user.id
    expense.cancelled_at = now
    expense.updated_at = now

    for debt in expense.debts:
        debt.status = DebtStatus.CANCELLED.value

    db.commit()
    db.refresh(expense)
    return expense
