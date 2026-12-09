from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, aliased, joinedload

from app.modules.debts.models import Debt, DebtStatus
from app.modules.debts.schemas import PaymentSummaryResponse
from app.modules.debts.service import (
    ZERO,
    effective_user_id,
    get_user_debt_detail,
)
from app.modules.expenses.models import Expense, ExpenseParticipant
from app.modules.guests.models import Guest
from app.modules.payments.models import Payment, PaymentStatus
from app.modules.payments.schemas import (
    CreatePaymentRequest,
    PaymentMutationResponse,
    PendingConfirmationItem,
)
from app.modules.users.models import Profile


class PaymentResourceNotFoundError(Exception):
    pass


class PaymentActionForbiddenError(Exception):
    pass


class PaymentStateConflictError(Exception):
    pass


def _quantize(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"))


def _lock_debt_with_participants(db: Session, *, debt_id: UUID) -> Debt | None:
    """Acquire row-level FOR UPDATE lock on `debts` before loading related records."""
    locked_id = db.execute(
        select(Debt.id).where(Debt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    if locked_id is None:
        return None

    return (
        db.execute(
            select(Debt)
            .where(Debt.id == locked_id)
            .options(
                joinedload(Debt.expense),
                joinedload(Debt.debtor_participant).joinedload(ExpenseParticipant.user),
                joinedload(Debt.debtor_participant)
                .joinedload(ExpenseParticipant.guest)
                .joinedload(Guest.linked_user),
                joinedload(Debt.creditor_participant).joinedload(ExpenseParticipant.user),
                joinedload(Debt.creditor_participant)
                .joinedload(ExpenseParticipant.guest)
                .joinedload(Guest.linked_user),
            )
        )
        .scalars()
        .unique()
        .one_or_none()
    )


def _debt_payment_sums(db: Session, *, debt_id: UUID) -> tuple[Decimal, Decimal]:
    rows = db.execute(
        select(
            Payment.status,
            func.coalesce(func.sum(Payment.amount), ZERO),
        )
        .where(
            Payment.debt_id == debt_id,
            Payment.status.in_([PaymentStatus.CONFIRMED.value, PaymentStatus.PENDING.value]),
        )
        .group_by(Payment.status)
    ).all()

    confirmed = ZERO
    pending = ZERO
    for pay_status, total in rows:
        amount = _quantize(Decimal(total))
        if pay_status == PaymentStatus.CONFIRMED.value:
            confirmed = amount
        elif pay_status == PaymentStatus.PENDING.value:
            pending = amount
    return confirmed, pending


def _to_payment_summary(payment: Payment, *, submitter_name: str | None, confirmer_name: str | None) -> PaymentSummaryResponse:
    return PaymentSummaryResponse(
        id=payment.id,
        amount=_quantize(payment.amount),
        payment_method=payment.payment_method,
        note=payment.note,
        status=payment.status,
        submitted_by=payment.submitted_by,
        submitted_by_name=submitter_name,
        created_at=payment.created_at,
        confirmed_by=payment.confirmed_by,
        confirmed_by_name=confirmer_name,
        confirmed_at=payment.confirmed_at,
        rejection_note=payment.rejection_note,
        offset_id=payment.offset_id,
    )


def submit_payment(
    db: Session,
    *,
    current_user: Profile,
    debt_id: UUID,
    payload: CreatePaymentRequest,
) -> PaymentMutationResponse:
    debt = _lock_debt_with_participants(db, debt_id=debt_id)
    if debt is None:
        raise PaymentResourceNotFoundError("Deuda no encontrada")

    debtor_uid = effective_user_id(debt.debtor_participant)
    creditor_uid = effective_user_id(debt.creditor_participant)

    is_registered_debtor = debtor_uid == current_user.id
    is_creditor_for_unlinked_guest = (
        debtor_uid is None and creditor_uid == current_user.id
    )

    if not (is_registered_debtor or is_creditor_for_unlinked_guest):
        if creditor_uid == current_user.id:
            raise PaymentActionForbiddenError(
                "Solo el deudor puede proponer un abono para esta deuda"
            )
        raise PaymentResourceNotFoundError("Deuda no encontrada")

    if debt.status != DebtStatus.OPEN.value:
        raise PaymentStateConflictError("No se pueden registrar abonos sobre una deuda cerrada o cancelada")

    amount = _quantize(payload.amount)
    original = _quantize(debt.original_amount)
    confirmed_paid, pending_sum = _debt_payment_sums(db, debt_id=debt.id)
    available = max(ZERO, _quantize(original - confirmed_paid - pending_sum))

    if amount > available:
        currency = debt.expense.currency.strip()
        if pending_sum > ZERO:
            raise PaymentStateConflictError(
                f"El monto excede el saldo disponible considerando abonos por confirmar "
                f"(disponible: {currency} {available:.2f})"
            )
        raise PaymentStateConflictError(
            f"El monto excede el saldo pendiente de la deuda (disponible: {currency} {available:.2f})"
        )

    now = datetime.now(UTC)
    if is_creditor_for_unlinked_guest:
        # Option A confirmed rule: creditor records traceable external payment for unlinked guest.
        payment = Payment(
            debt_id=debt.id,
            submitted_by=current_user.id,
            amount=amount,
            payment_method=payload.payment_method.value,
            note=payload.note,
            status=PaymentStatus.CONFIRMED.value,
            confirmed_by=current_user.id,
            confirmed_at=now,
        )
        db.add(payment)
        if _quantize(confirmed_paid + amount) == original:
            debt.status = DebtStatus.SETTLED.value
            debt.settled_at = now
        confirmer_name: str | None = current_user.display_name
    else:
        payment = Payment(
            debt_id=debt.id,
            submitted_by=current_user.id,
            amount=amount,
            payment_method=payload.payment_method.value,
            note=payload.note,
            status=PaymentStatus.PENDING.value,
        )
        db.add(payment)
        confirmer_name = None

    db.commit()
    db.refresh(payment)

    detail = get_user_debt_detail(db, current_user=current_user, debt_id=debt.id)
    assert detail is not None
    return PaymentMutationResponse(
        payment=_to_payment_summary(
            payment,
            submitter_name=current_user.display_name,
            confirmer_name=confirmer_name,
        ),
        debt=detail,
    )


def confirm_payment(
    db: Session,
    *,
    current_user: Profile,
    payment_id: UUID,
) -> PaymentMutationResponse:
    payment = db.execute(
        select(Payment)
        .options(joinedload(Payment.submitter))
        .where(Payment.id == payment_id)
    ).scalar_one_or_none()
    if payment is None:
        raise PaymentResourceNotFoundError("Abono no encontrado")

    debt = _lock_debt_with_participants(db, debt_id=payment.debt_id)
    if debt is None:
        raise PaymentResourceNotFoundError("Abono no encontrado")

    # Re-fetch payment under the debt lock to guarantee fresh status under concurrency.
    db.refresh(payment)

    creditor_uid = effective_user_id(debt.creditor_participant)
    debtor_uid = effective_user_id(debt.debtor_participant)

    if current_user.id != creditor_uid:
        if current_user.id == debtor_uid:
            raise PaymentActionForbiddenError("Solo el acreedor puede confirmar este abono")
        raise PaymentResourceNotFoundError("Abono no encontrado")

    if payment.offset_id is not None:
        raise PaymentStateConflictError(
            "Este abono pertenece a un cuadre de cuentas; confírmalo desde el cuadre."
        )

    if payment.status != PaymentStatus.PENDING.value:
        raise PaymentStateConflictError("Este abono ya fue procesado")

    if debt.status != DebtStatus.OPEN.value:
        raise PaymentStateConflictError("La deuda ya no está abierta para confirmar abonos")

    original = _quantize(debt.original_amount)
    confirmed_paid, _pending_sum = _debt_payment_sums(db, debt_id=debt.id)
    remaining = max(ZERO, _quantize(original - confirmed_paid))
    payment_amount = _quantize(payment.amount)

    if payment_amount > remaining:
        raise PaymentStateConflictError("El abono excede el saldo pendiente disponible")

    now = datetime.now(UTC)
    payment.status = PaymentStatus.CONFIRMED.value
    payment.confirmed_by = current_user.id
    payment.confirmed_at = now

    if _quantize(confirmed_paid + payment_amount) == original:
        debt.status = DebtStatus.SETTLED.value
        debt.settled_at = now

    db.commit()
    db.refresh(payment)

    detail = get_user_debt_detail(db, current_user=current_user, debt_id=debt.id)
    assert detail is not None
    return PaymentMutationResponse(
        payment=_to_payment_summary(
            payment,
            submitter_name=payment.submitter.display_name if payment.submitter else None,
            confirmer_name=current_user.display_name,
        ),
        debt=detail,
    )


def reject_payment(
    db: Session,
    *,
    current_user: Profile,
    payment_id: UUID,
    rejection_note: str | None = None,
) -> PaymentMutationResponse:
    payment = db.execute(
        select(Payment)
        .options(joinedload(Payment.submitter))
        .where(Payment.id == payment_id)
    ).scalar_one_or_none()
    if payment is None:
        raise PaymentResourceNotFoundError("Abono no encontrado")

    debt = _lock_debt_with_participants(db, debt_id=payment.debt_id)
    if debt is None:
        raise PaymentResourceNotFoundError("Abono no encontrado")

    db.refresh(payment)

    creditor_uid = effective_user_id(debt.creditor_participant)
    debtor_uid = effective_user_id(debt.debtor_participant)

    if current_user.id != creditor_uid:
        if current_user.id == debtor_uid:
            raise PaymentActionForbiddenError("Solo el acreedor puede rechazar este abono")
        raise PaymentResourceNotFoundError("Abono no encontrado")

    if payment.offset_id is not None:
        raise PaymentStateConflictError(
            "Este abono pertenece a un cuadre de cuentas; recházalo desde el cuadre."
        )

    if payment.status != PaymentStatus.PENDING.value:
        raise PaymentStateConflictError("Este abono ya fue procesado")

    now = datetime.now(UTC)
    payment.status = PaymentStatus.REJECTED.value
    payment.confirmed_by = current_user.id
    payment.confirmed_at = now
    payment.rejection_note = rejection_note

    db.commit()
    db.refresh(payment)

    detail = get_user_debt_detail(db, current_user=current_user, debt_id=debt.id)
    assert detail is not None
    return PaymentMutationResponse(
        payment=_to_payment_summary(
            payment,
            submitter_name=payment.submitter.display_name if payment.submitter else None,
            confirmer_name=current_user.display_name,
        ),
        debt=detail,
    )


def list_pending_confirmations(
    db: Session,
    *,
    current_user: Profile,
) -> list[PendingConfirmationItem]:
    creditor_ep = aliased(ExpenseParticipant)
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == current_user.id)

    payments = (
        db.execute(
            select(Payment)
            .join(Debt, Payment.debt_id == Debt.id)
            .join(Expense, Debt.expense_id == Expense.id)
            .join(creditor_ep, Debt.creditor_participant_id == creditor_ep.id)
            .where(
                Payment.status == PaymentStatus.PENDING.value,
                Payment.offset_id.is_(None),
                Debt.status == DebtStatus.OPEN.value,
                or_(
                    creditor_ep.user_id == current_user.id,
                    creditor_ep.guest_id.in_(linked_guest_ids),
                ),
            )
            .options(
                joinedload(Payment.submitter),
                joinedload(Payment.debt).joinedload(Debt.expense),
                joinedload(Payment.debt)
                .joinedload(Debt.debtor_participant)
                .joinedload(ExpenseParticipant.user),
                joinedload(Payment.debt)
                .joinedload(Debt.debtor_participant)
                .joinedload(ExpenseParticipant.guest)
                .joinedload(Guest.linked_user),
            )
            .order_by(Payment.created_at.desc())
        )
        .scalars()
        .unique()
        .all()
    )

    if not payments:
        return []

    debt_ids = list({p.debt_id for p in payments})
    confirmed_rows = db.execute(
        select(
            Payment.debt_id,
            func.coalesce(func.sum(Payment.amount), ZERO),
        )
        .where(
            Payment.debt_id.in_(debt_ids),
            Payment.status == PaymentStatus.CONFIRMED.value,
        )
        .group_by(Payment.debt_id)
    ).all()
    confirmed_by_debt = {d_id: _quantize(Decimal(total)) for d_id, total in confirmed_rows}

    items: list[PendingConfirmationItem] = []
    for p in payments:
        debt = p.debt
        debtor_p = debt.debtor_participant
        if debtor_p.user is not None:
            debtor_name = debtor_p.user.display_name
        elif debtor_p.guest is not None and debtor_p.guest.linked_user is not None:
            debtor_name = debtor_p.guest.linked_user.display_name
        else:
            debtor_name = debtor_p.display_name_snapshot

        original = _quantize(debt.original_amount)
        confirmed_paid = confirmed_by_debt.get(debt.id, ZERO)
        remaining = max(ZERO, _quantize(original - confirmed_paid))

        items.append(
            PendingConfirmationItem(
                payment_id=p.id,
                debt_id=debt.id,
                expense_id=debt.expense_id,
                expense_title=debt.expense.title,
                currency=debt.expense.currency.strip(),
                amount=_quantize(p.amount),
                payment_method=p.payment_method,
                note=p.note,
                submitted_by=p.submitted_by,
                submitted_by_name=p.submitter.display_name if p.submitter else debtor_name,
                debtor_name=debtor_name,
                debt_original_amount=original,
                debt_remaining_amount=remaining,
                created_at=p.created_at,
            )
        )
    return items
