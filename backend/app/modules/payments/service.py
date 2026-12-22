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
    BulkConfirmPaymentsResponse,
    BulkPaymentAllocatedItem,
    BulkPaymentResponse,
    CreateBulkPaymentRequest,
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


def _participant_matches_counterparty(
    ep: ExpenseParticipant,
    *,
    counterparty_kind: str,
    counterparty_id: UUID,
) -> bool:
    eff_uid = effective_user_id(ep)
    if counterparty_kind == "user":
        return eff_uid == counterparty_id
    return eff_uid is None and ep.guest_id == counterparty_id


def submit_bulk_payment(
    db: Session,
    *,
    current_user: Profile,
    payload: CreateBulkPaymentRequest,
) -> BulkPaymentResponse:
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == current_user.id)
    debtor_ep = aliased(ExpenseParticipant)
    creditor_ep = aliased(ExpenseParticipant)

    if payload.direction == "i_owe":
        my_side_filter = or_(
            debtor_ep.user_id == current_user.id,
            debtor_ep.guest_id.in_(linked_guest_ids),
        )
    else:
        if payload.counterparty_kind != "guest":
            raise PaymentActionForbiddenError(
                "Solo puedes registrar cobros masivos directos para invitados sin cuenta"
            )
        my_side_filter = or_(
            creditor_ep.user_id == current_user.id,
            creditor_ep.guest_id.in_(linked_guest_ids),
        )

    candidate_stmt = (
        select(Debt)
        .join(Expense, Debt.expense_id == Expense.id)
        .join(debtor_ep, Debt.debtor_participant_id == debtor_ep.id)
        .join(creditor_ep, Debt.creditor_participant_id == creditor_ep.id)
        .where(Debt.status == DebtStatus.OPEN.value, my_side_filter)
        .options(
            joinedload(Debt.expense),
            joinedload(Debt.debtor_participant).joinedload(ExpenseParticipant.guest),
            joinedload(Debt.creditor_participant).joinedload(ExpenseParticipant.guest),
        )
        .order_by(Expense.expense_date.asc(), Debt.created_at.asc(), Debt.id.asc())
    )
    if payload.debt_ids:
        candidate_stmt = candidate_stmt.where(Debt.id.in_(payload.debt_ids))

    candidates = list(db.execute(candidate_stmt).scalars().unique().all())
    matching_ids: list[UUID] = []
    for debt in candidates:
        counterparty_ep = (
            debt.creditor_participant
            if payload.direction == "i_owe"
            else debt.debtor_participant
        )
        if _participant_matches_counterparty(
            counterparty_ep,
            counterparty_kind=payload.counterparty_kind,
            counterparty_id=payload.counterparty_id,
        ):
            matching_ids.append(debt.id)

    if not matching_ids:
        raise PaymentStateConflictError(
            "No hay deudas abiertas disponibles con esta persona para registrar un pago masivo"
        )

    # Lock all matching debt rows in deterministic UUID order to prevent deadlocks and overpayments.
    locked_ids = list(
        db.execute(
            select(Debt.id)
            .where(Debt.id.in_(sorted(matching_ids)))
            .order_by(Debt.id.asc())
            .with_for_update()
        )
        .scalars()
        .all()
    )
    locked_debts = list(
        db.execute(
            select(Debt)
            .join(Expense, Debt.expense_id == Expense.id)
            .where(Debt.id.in_(locked_ids), Debt.status == DebtStatus.OPEN.value)
            .options(
                joinedload(Debt.expense),
                joinedload(Debt.debtor_participant).joinedload(ExpenseParticipant.guest),
                joinedload(Debt.creditor_participant).joinedload(ExpenseParticipant.guest),
            )
            .order_by(Expense.expense_date.asc(), Debt.created_at.asc(), Debt.id.asc())
        )
        .scalars()
        .unique()
        .all()
    )

    if payload.debt_ids:
        order_index = {d_id: idx for idx, d_id in enumerate(payload.debt_ids)}
        locked_debts.sort(key=lambda d: order_index.get(d.id, len(order_index)))

    eligible: list[tuple[Debt, Decimal, Decimal]] = []
    total_available = ZERO
    currency = "USD"
    for debt in locked_debts:
        original = _quantize(debt.original_amount)
        confirmed_paid, pending_sum = _debt_payment_sums(db, debt_id=debt.id)
        available = max(ZERO, _quantize(original - confirmed_paid - pending_sum))
        if available > ZERO:
            eligible.append((debt, confirmed_paid, available))
            total_available = _quantize(total_available + available)
            currency = debt.expense.currency.strip()

    if not eligible or total_available <= ZERO:
        raise PaymentStateConflictError(
            "No hay saldo disponible por pagar con esta persona (puede que ya tengas abonos por confirmar)"
        )

    target_total = _quantize(payload.amount) if payload.amount is not None else total_available
    if target_total > total_available:
        raise PaymentStateConflictError(
            f"El monto excede el saldo disponible acumulado ({currency} {total_available:.2f})"
        )

    is_external_guest_collection = payload.direction == "owed_to_me"
    now = datetime.now(UTC)
    remaining_to_allocate = target_total
    created_pairs: list[tuple[Debt, Payment]] = []
    settled_count = 0

    for debt, confirmed_paid, available in eligible:
        if remaining_to_allocate <= ZERO:
            break
        alloc = min(remaining_to_allocate, available)
        if alloc <= ZERO:
            continue

        if is_external_guest_collection:
            payment = Payment(
                debt_id=debt.id,
                submitted_by=current_user.id,
                amount=alloc,
                payment_method=payload.payment_method,
                note=payload.note,
                status=PaymentStatus.CONFIRMED.value,
                confirmed_by=current_user.id,
                confirmed_at=now,
            )
            db.add(payment)
            if _quantize(confirmed_paid + alloc) == _quantize(debt.original_amount):
                debt.status = DebtStatus.SETTLED.value
                debt.settled_at = now
                settled_count += 1
        else:
            payment = Payment(
                debt_id=debt.id,
                submitted_by=current_user.id,
                amount=alloc,
                payment_method=payload.payment_method,
                note=payload.note,
                status=PaymentStatus.PENDING.value,
            )
            db.add(payment)

        created_pairs.append((debt, payment))
        remaining_to_allocate = _quantize(remaining_to_allocate - alloc)

    db.commit()
    for _debt, payment in created_pairs:
        db.refresh(payment)

    return BulkPaymentResponse(
        total_amount=target_total,
        currency=currency,
        payments_count=len(created_pairs),
        settled_debts_count=settled_count,
        status=PaymentStatus.CONFIRMED.value
        if is_external_guest_collection
        else PaymentStatus.PENDING.value,
        items=[
            BulkPaymentAllocatedItem(
                debt_id=debt.id,
                expense_title=debt.expense.title,
                payment_id=payment.id,
                amount=_quantize(payment.amount),
                debt_status=debt.status,
            )
            for debt, payment in created_pairs
        ],
    )


def confirm_bulk_payments(
    db: Session,
    *,
    current_user: Profile,
    payment_ids: list[UUID],
) -> BulkConfirmPaymentsResponse:
    unique_ids = list(dict.fromkeys(payment_ids))
    payments = list(
        db.execute(select(Payment).where(Payment.id.in_(unique_ids))).scalars().all()
    )
    if len(payments) != len(unique_ids):
        raise PaymentResourceNotFoundError("Uno o más abonos no fueron encontrados")

    debt_ids = sorted({p.debt_id for p in payments})
    db.execute(
        select(Debt.id).where(Debt.id.in_(debt_ids)).order_by(Debt.id.asc()).with_for_update()
    ).all()

    debts_by_id = {
        d.id: d
        for d in db.execute(
            select(Debt)
            .where(Debt.id.in_(debt_ids))
            .options(
                joinedload(Debt.expense),
                joinedload(Debt.debtor_participant).joinedload(ExpenseParticipant.guest),
                joinedload(Debt.creditor_participant).joinedload(ExpenseParticipant.guest),
            )
        )
        .scalars()
        .unique()
        .all()
    }

    now = datetime.now(UTC)
    confirmed_by_debt: dict[UUID, Decimal] = {}
    for d_id in debt_ids:
        confirmed_paid, _pending = _debt_payment_sums(db, debt_id=d_id)
        confirmed_by_debt[d_id] = confirmed_paid

    total_confirmed = ZERO
    settled_count = 0
    currency = "USD"

    for payment in payments:
        db.refresh(payment)
        debt = debts_by_id.get(payment.debt_id)
        if debt is None:
            raise PaymentResourceNotFoundError("Abono no encontrado")

        creditor_uid = effective_user_id(debt.creditor_participant)
        debtor_uid = effective_user_id(debt.debtor_participant)
        if current_user.id != creditor_uid:
            if current_user.id == debtor_uid:
                raise PaymentActionForbiddenError("Solo el acreedor puede confirmar estos abonos")
            raise PaymentResourceNotFoundError("Abono no encontrado")

        if payment.offset_id is not None:
            raise PaymentStateConflictError(
                "Uno de los abonos pertenece a un cuadre de cuentas; confírmalo desde el cuadre"
            )
        if payment.status != PaymentStatus.PENDING.value:
            raise PaymentStateConflictError("Uno o más abonos ya fueron procesados")
        if debt.status != DebtStatus.OPEN.value:
            raise PaymentStateConflictError("Una de las deudas ya no está abierta")

        original = _quantize(debt.original_amount)
        already_confirmed = confirmed_by_debt[debt.id]
        pay_amount = _quantize(payment.amount)
        if _quantize(already_confirmed + pay_amount) > original:
            raise PaymentStateConflictError("El abono excede el saldo pendiente disponible")

        payment.status = PaymentStatus.CONFIRMED.value
        payment.confirmed_by = current_user.id
        payment.confirmed_at = now
        confirmed_by_debt[debt.id] = _quantize(already_confirmed + pay_amount)
        total_confirmed = _quantize(total_confirmed + pay_amount)
        currency = debt.expense.currency.strip()

        if confirmed_by_debt[debt.id] == original:
            debt.status = DebtStatus.SETTLED.value
            debt.settled_at = now
            settled_count += 1

    db.commit()
    return BulkConfirmPaymentsResponse(
        confirmed_count=len(payments),
        settled_debts_count=settled_count,
        total_amount=total_confirmed,
        currency=currency,
    )
