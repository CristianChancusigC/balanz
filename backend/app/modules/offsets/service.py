from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.modules.debts.models import Debt, DebtStatus
from app.modules.debts.service import ZERO, effective_user_id, list_user_debts
from app.modules.expenses.models import ExpenseParticipant
from app.modules.guests.models import Guest
from app.modules.offsets.models import AccountOffset, OffsetStatus
from app.modules.offsets.schemas import (
    CreateOffsetRequest,
    OffsetBalancePair,
    OffsetCandidateDebt,
    OffsetCandidateSummary,
    OffsetDebtAllocation,
    OffsetDetailResponse,
    OffsetPaymentItem,
    OffsetPreviewRequest,
    OffsetPreviewResponse,
)
from app.modules.payments.models import Payment, PaymentMethod, PaymentStatus
from app.modules.users.models import Profile, UserRole


class OffsetNotFoundError(Exception):
    pass


class OffsetForbiddenError(Exception):
    pass


class OffsetValidationError(Exception):
    pass


class OffsetConflictError(Exception):
    pass


def _quantize(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"))


def _counterparty_identity(
    counterparty_user_id: UUID | None,
    counterparty_guest_id: UUID | None,
) -> tuple[Literal["user", "guest"], UUID]:
    if counterparty_user_id is not None:
        return "user", counterparty_user_id
    assert counterparty_guest_id is not None
    return "guest", counterparty_guest_id


def _effective_offset_counterparty_uid(offset: AccountOffset) -> UUID | None:
    if offset.counterparty_user_id is not None:
        return offset.counterparty_user_id
    if offset.counterparty_guest is not None:
        return offset.counterparty_guest.linked_user_id
    return None


def _fifo_allocate(
    debts: list[OffsetCandidateDebt],
    target_amount: Decimal,
) -> list[OffsetDebtAllocation]:
    remaining_to_apply = _quantize(target_amount)
    allocations: list[OffsetDebtAllocation] = []

    for debt in debts:
        if remaining_to_apply <= ZERO:
            break
        apply_amt = min(debt.available_amount, remaining_to_apply)
        if apply_amt <= ZERO:
            continue
        remaining_after = max(ZERO, _quantize(debt.remaining_amount - apply_amt))
        allocations.append(
            OffsetDebtAllocation(
                debt_id=debt.debt_id,
                expense_id=debt.expense_id,
                expense_title=debt.expense_title,
                expense_date=debt.expense_date,
                remaining_before=debt.remaining_amount,
                offset_amount=_quantize(apply_amt),
                remaining_after=remaining_after,
                will_settle=(remaining_after == ZERO),
            )
        )
        remaining_to_apply = _quantize(remaining_to_apply - apply_amt)

    return allocations


def list_offset_candidates(
    db: Session,
    *,
    current_user: Profile,
    counterparty_kind: Literal["user", "guest"] | None = None,
    counterparty_id: UUID | None = None,
) -> list[OffsetCandidateSummary]:
    open_debts = list_user_debts(db, current_user=current_user, status_filter=DebtStatus.OPEN.value)

    grouped: dict[tuple[Literal["user", "guest"], UUID], dict] = {}
    for item in open_debts:
        available = max(ZERO, _quantize(item.remaining_amount - item.pending_amount))
        if available <= ZERO:
            continue

        cp = item.counterparty
        if cp.user_id is not None:
            cp_kind: Literal["user", "guest"] = "user"
            cp_id = cp.user_id
            is_unlinked = False
        elif cp.guest_id is not None:
            cp_kind = "guest"
            cp_id = cp.guest_id
            is_unlinked = True
        else:
            continue

        if counterparty_kind is not None and cp_kind != counterparty_kind:
            continue
        if counterparty_id is not None and cp_id != counterparty_id:
            continue

        key = (cp_kind, cp_id)
        entry = grouped.get(key)
        if entry is None:
            entry = {
                "counterparty_kind": cp_kind,
                "counterparty_id": cp_id,
                "display_name": cp.current_display_name,
                "is_guest_unlinked": is_unlinked,
                "currency": item.currency,
                "owed_to_me_debts": [],
                "i_owe_debts": [],
                "owed_to_me_available": ZERO,
                "i_owe_available": ZERO,
            }
            grouped[key] = entry

        cand_debt = OffsetCandidateDebt(
            debt_id=item.id,
            expense_id=item.expense_id,
            expense_title=item.expense_title,
            expense_date=item.expense_date,
            original_amount=item.original_amount,
            remaining_amount=item.remaining_amount,
            available_amount=available,
        )
        if item.direction == "owed_to_me":
            entry["owed_to_me_debts"].append((item.expense_date, item.created_at, item.id, cand_debt))
            entry["owed_to_me_available"] += available
        else:
            entry["i_owe_debts"].append((item.expense_date, item.created_at, item.id, cand_debt))
            entry["i_owe_available"] += available

    results: list[OffsetCandidateSummary] = []
    for entry in grouped.values():
        owed_avail = _quantize(entry["owed_to_me_available"])
        i_owe_avail = _quantize(entry["i_owe_available"])
        if owed_avail <= ZERO or i_owe_avail <= ZERO:
            continue

        # Sort oldest first (FIFO)
        owed_sorted = [t[3] for t in sorted(entry["owed_to_me_debts"], key=lambda t: (t[0], t[1], str(t[2])))]
        i_owe_sorted = [t[3] for t in sorted(entry["i_owe_debts"], key=lambda t: (t[0], t[1], str(t[2])))]

        results.append(
            OffsetCandidateSummary(
                counterparty_kind=entry["counterparty_kind"],
                counterparty_id=entry["counterparty_id"],
                display_name=entry["display_name"],
                is_guest_unlinked=entry["is_guest_unlinked"],
                currency=entry["currency"],
                owed_to_me_available=owed_avail,
                i_owe_available=i_owe_avail,
                max_offset_amount=min(owed_avail, i_owe_avail),
                owed_to_me_debts=owed_sorted,
                i_owe_debts=i_owe_sorted,
            )
        )

    results.sort(key=lambda c: (-c.max_offset_amount, c.display_name.lower()))
    return results


def _select_candidate_debts(
    candidate: OffsetCandidateSummary,
    *,
    owed_to_me_debt_ids: list[UUID] | None,
    i_owe_debt_ids: list[UUID] | None,
) -> tuple[list[OffsetCandidateDebt], list[OffsetCandidateDebt]]:
    if owed_to_me_debt_ids is not None:
        owed_set = set(owed_to_me_debt_ids)
        selected_owed = [d for d in candidate.owed_to_me_debts if d.debt_id in owed_set]
        if len(selected_owed) != len(owed_set):
            raise OffsetValidationError(
                "Una o más deudas seleccionadas en 'Me deben' no están disponibles para cuadre"
            )
    else:
        selected_owed = list(candidate.owed_to_me_debts)

    if i_owe_debt_ids is not None:
        i_owe_set = set(i_owe_debt_ids)
        selected_i_owe = [d for d in candidate.i_owe_debts if d.debt_id in i_owe_set]
        if len(selected_i_owe) != len(i_owe_set):
            raise OffsetValidationError(
                "Una o más deudas seleccionadas en 'Debo' no están disponibles para cuadre"
            )
    else:
        selected_i_owe = list(candidate.i_owe_debts)

    if not selected_owed or not selected_i_owe:
        raise OffsetValidationError(
            "Debes seleccionar al menos una deuda de cada lado para realizar el cuadre"
        )

    return selected_owed, selected_i_owe


def preview_account_offset(
    db: Session,
    *,
    current_user: Profile,
    payload: OffsetPreviewRequest,
) -> OffsetPreviewResponse:
    candidates = list_offset_candidates(
        db,
        current_user=current_user,
        counterparty_kind=payload.counterparty_kind,
        counterparty_id=payload.counterparty_id,
    )
    if not candidates:
        raise OffsetValidationError(
            "No existen deudas abiertas en ambos sentidos con esta persona para realizar un cuadre"
        )

    candidate = candidates[0]
    selected_owed, selected_i_owe = _select_candidate_debts(
        candidate,
        owed_to_me_debt_ids=payload.owed_to_me_debt_ids,
        i_owe_debt_ids=payload.i_owe_debt_ids,
    )

    sum_owed = _quantize(sum((d.available_amount for d in selected_owed), ZERO))
    sum_i_owe = _quantize(sum((d.available_amount for d in selected_i_owe), ZERO))
    offset_amount = min(sum_owed, sum_i_owe)
    if offset_amount <= ZERO:
        raise OffsetValidationError("No hay saldo disponible suficiente para cuadrar")

    owed_allocs = _fifo_allocate(selected_owed, offset_amount)
    i_owe_allocs = _fifo_allocate(selected_i_owe, offset_amount)

    return OffsetPreviewResponse(
        counterparty_kind=candidate.counterparty_kind,
        counterparty_id=candidate.counterparty_id,
        counterparty_display_name=candidate.display_name,
        is_guest_unlinked=candidate.is_guest_unlinked,
        requires_confirmation=not candidate.is_guest_unlinked,
        currency=candidate.currency,
        offset_amount=offset_amount,
        owed_to_me_allocations=owed_allocs,
        i_owe_allocations=i_owe_allocs,
        summary_before=OffsetBalancePair(
            owed_to_me=candidate.owed_to_me_available,
            i_owe=candidate.i_owe_available,
        ),
        summary_after=OffsetBalancePair(
            owed_to_me=_quantize(candidate.owed_to_me_available - offset_amount),
            i_owe=_quantize(candidate.i_owe_available - offset_amount),
        ),
    )


def _format_cross_note(
    *,
    peer_name: str,
    opposite_allocations: list[OffsetDebtAllocation],
    currency: str,
    user_note: str | None,
) -> str:
    parts = [f"{a.expense_title} ({currency} {a.offset_amount:.2f})" for a in opposite_allocations]
    summary = ", ".join(parts)
    if len(summary) > 220:
        summary = f"{summary[:217]}..."
    base = f"Cuadre con {peer_name} · compensado con: {summary}"
    if user_note:
        return f"{base} · Nota: {user_note}"
    return base


def _debt_payment_sums_batch(db: Session, debt_ids: list[UUID]) -> dict[UUID, tuple[Decimal, Decimal]]:
    if not debt_ids:
        return {}
    rows = db.execute(
        select(
            Payment.debt_id,
            Payment.status,
            func.coalesce(func.sum(Payment.amount), ZERO),
        )
        .where(
            Payment.debt_id.in_(debt_ids),
            Payment.status.in_([PaymentStatus.CONFIRMED.value, PaymentStatus.PENDING.value]),
        )
        .group_by(Payment.debt_id, Payment.status)
    ).all()
    totals: dict[UUID, list[Decimal]] = {d_id: [ZERO, ZERO] for d_id in debt_ids}
    for d_id, p_status, total in rows:
        amt = _quantize(Decimal(total))
        if p_status == PaymentStatus.CONFIRMED.value:
            totals[d_id][0] = amt
        elif p_status == PaymentStatus.PENDING.value:
            totals[d_id][1] = amt
    return {d_id: (vals[0], vals[1]) for d_id, vals in totals.items()}


def create_account_offset(
    db: Session,
    *,
    current_user: Profile,
    payload: CreateOffsetRequest,
) -> OffsetDetailResponse:
    # Validate counterparty existence/access explicitly
    cp_user_id: UUID | None = None
    cp_guest_id: UUID | None = None
    is_unlinked_guest = False

    if payload.counterparty_kind == "user":
        if payload.counterparty_id == current_user.id:
            raise OffsetValidationError("No puedes cuadrar cuentas contigo mismo")
        cp_user = db.execute(
            select(Profile).where(Profile.id == payload.counterparty_id)
        ).scalar_one_or_none()
        if cp_user is None or not cp_user.is_active:
            raise OffsetNotFoundError("Contraparte no encontrada o inactiva")
        cp_user_id = cp_user.id
        cp_name = cp_user.display_name
    else:
        guest = db.execute(
            select(Guest).options(joinedload(Guest.linked_user)).where(Guest.id == payload.counterparty_id)
        ).scalar_one_or_none()
        if guest is None:
            raise OffsetNotFoundError("Invitado no encontrado")
        if current_user.role != UserRole.ADMIN.value and guest.created_by != current_user.id:
            raise OffsetNotFoundError("Invitado no encontrado")
        if guest.linked_user_id is not None:
            if guest.linked_user is None or not guest.linked_user.is_active:
                raise OffsetValidationError("La cuenta vinculada a este invitado está inactiva")
            cp_user_id = guest.linked_user_id
            cp_name = guest.linked_user.display_name
        else:
            cp_guest_id = guest.id
            cp_name = guest.display_name
            is_unlinked_guest = True

    preview = preview_account_offset(db, current_user=current_user, payload=payload)
    target_debt_ids = sorted(
        {a.debt_id for a in preview.owed_to_me_allocations}
        | {a.debt_id for a in preview.i_owe_allocations},
        key=str,
    )

    # Lock all involved debts in deterministic UUID order to prevent deadlocks and race conditions
    locked_ids = list(
        db.execute(
            select(Debt.id).where(Debt.id.in_(target_debt_ids)).order_by(Debt.id).with_for_update()
        ).scalars().all()
    )
    if len(locked_ids) != len(target_debt_ids):
        raise OffsetConflictError("Una de las deudas ya no existe")

    locked_debts = list(
        db.execute(
            select(Debt)
            .where(Debt.id.in_(locked_ids))
            .options(
                joinedload(Debt.expense),
                joinedload(Debt.debtor_participant).joinedload(ExpenseParticipant.guest),
                joinedload(Debt.creditor_participant).joinedload(ExpenseParticipant.guest),
            )
        )
        .scalars()
        .unique()
        .all()
    )
    debts_by_id = {d.id: d for d in locked_debts}
    sums_by_debt = _debt_payment_sums_batch(db, locked_ids)

    # Re-validate freshness under row locks
    fresh_owed: list[OffsetCandidateDebt] = []
    fresh_i_owe: list[OffsetCandidateDebt] = []

    for alloc_list, target_bucket in (
        (preview.owed_to_me_allocations, fresh_owed),
        (preview.i_owe_allocations, fresh_i_owe),
    ):
        for alloc in alloc_list:
            debt = debts_by_id[alloc.debt_id]
            if debt.status != DebtStatus.OPEN.value:
                raise OffsetConflictError("Una de las deudas seleccionadas ya fue cerrada o cancelada")
            confirmed_paid, pending_sum = sums_by_debt.get(debt.id, (ZERO, ZERO))
            original = _quantize(debt.original_amount)
            remaining = max(ZERO, _quantize(original - confirmed_paid))
            available = max(ZERO, _quantize(original - confirmed_paid - pending_sum))
            if available < alloc.offset_amount:
                raise OffsetConflictError(
                    "El saldo disponible cambió mientras se preparaba el cuadre; vuelve a calcular la vista previa"
                )
            target_bucket.append(
                OffsetCandidateDebt(
                    debt_id=debt.id,
                    expense_id=debt.expense_id,
                    expense_title=debt.expense.title,
                    expense_date=debt.expense.expense_date,
                    original_amount=original,
                    remaining_amount=remaining,
                    available_amount=available,
                )
            )

    offset_amount = preview.offset_amount
    now = datetime.now(UTC)
    offset_status = OffsetStatus.CONFIRMED.value if is_unlinked_guest else OffsetStatus.PENDING.value

    offset = AccountOffset(
        proposer_user_id=current_user.id,
        counterparty_user_id=cp_user_id,
        counterparty_guest_id=cp_guest_id,
        total_amount=offset_amount,
        currency=preview.currency,
        status=offset_status,
        note=payload.note,
        resolved_by=current_user.id if is_unlinked_guest else None,
        resolved_at=now if is_unlinked_guest else None,
    )
    db.add(offset)
    db.flush()

    owed_side_note = _format_cross_note(
        peer_name=current_user.display_name,
        opposite_allocations=preview.i_owe_allocations,
        currency=preview.currency,
        user_note=payload.note,
    )
    i_owe_side_note = _format_cross_note(
        peer_name=cp_name,
        opposite_allocations=preview.owed_to_me_allocations,
        currency=preview.currency,
        user_note=payload.note,
    )

    payment_status = PaymentStatus.CONFIRMED.value if is_unlinked_guest else PaymentStatus.PENDING.value
    for alloc, note_text in (
        *((a, owed_side_note) for a in preview.owed_to_me_allocations),
        *((a, i_owe_side_note) for a in preview.i_owe_allocations),
    ):
        debt = debts_by_id[alloc.debt_id]
        confirmed_paid, _pending = sums_by_debt.get(debt.id, (ZERO, ZERO))
        payment = Payment(
            debt_id=debt.id,
            submitted_by=current_user.id,
            amount=alloc.offset_amount,
            payment_method=PaymentMethod.OFFSET.value,
            note=note_text,
            status=payment_status,
            confirmed_by=current_user.id if is_unlinked_guest else None,
            confirmed_at=now if is_unlinked_guest else None,
            offset_id=offset.id,
        )
        db.add(payment)
        if is_unlinked_guest and _quantize(confirmed_paid + alloc.offset_amount) == _quantize(debt.original_amount):
            debt.status = DebtStatus.SETTLED.value
            debt.settled_at = now

    db.commit()
    detail = get_offset_detail(db, current_user=current_user, offset_id=offset.id)
    assert detail is not None
    return detail


def _compute_pending_offset_summaries(
    db: Session,
    offset: AccountOffset,
    *,
    current_user: Profile,
    is_proposer: bool,
    cp_uid: UUID | None,
    owed_items: list[OffsetPaymentItem],
    i_owe_items: list[OffsetPaymentItem],
    open_debts: list | None = None,
) -> tuple[OffsetBalancePair, OffsetBalancePair]:
    debts = (
        open_debts
        if open_debts is not None
        else list_user_debts(db, current_user=current_user, status_filter=DebtStatus.OPEN.value)
    )

    if is_proposer:
        peer_kind: Literal["user", "guest"] | None = (
            "user" if cp_uid is not None else ("guest" if offset.counterparty_guest_id is not None else None)
        )
        peer_id = cp_uid if cp_uid is not None else offset.counterparty_guest_id
    else:
        peer_kind = "user"
        peer_id = offset.proposer_user_id

    owed_before = ZERO
    i_owe_before = ZERO
    if peer_kind is not None and peer_id is not None:
        for d in debts:
            cp = d.counterparty
            matches = (
                (peer_kind == "user" and cp.user_id == peer_id)
                or (peer_kind == "guest" and cp.user_id is None and cp.guest_id == peer_id)
            )
            if not matches:
                continue
            if d.direction == "owed_to_me":
                owed_before += _quantize(d.remaining_amount)
            else:
                i_owe_before += _quantize(d.remaining_amount)

    owed_offset = _quantize(sum((it.amount for it in owed_items), ZERO))
    i_owe_offset = _quantize(sum((it.amount for it in i_owe_items), ZERO))

    before = OffsetBalancePair(owed_to_me=_quantize(owed_before), i_owe=_quantize(i_owe_before))
    after = OffsetBalancePair(
        owed_to_me=max(ZERO, _quantize(owed_before - owed_offset)),
        i_owe=max(ZERO, _quantize(i_owe_before - i_owe_offset)),
    )
    return before, after


def _build_offset_detail(
    db: Session,
    offset: AccountOffset,
    *,
    current_user: Profile,
    open_debts: list | None = None,
) -> OffsetDetailResponse | None:
    cp_uid = _effective_offset_counterparty_uid(offset)
    is_proposer = offset.proposer_user_id == current_user.id
    is_counterparty = cp_uid == current_user.id
    if not (is_proposer or is_counterparty):
        return None

    debt_ids = list({p.debt_id for p in offset.payments})
    sums_by_debt = _debt_payment_sums_batch(db, debt_ids)

    owed_items: list[OffsetPaymentItem] = []
    i_owe_items: list[OffsetPaymentItem] = []

    for payment in sorted(offset.payments, key=lambda p: (p.debt.expense.expense_date, p.created_at)):
        debt = payment.debt
        creditor_uid = effective_user_id(debt.creditor_participant)
        direction: Literal["owed_to_me", "i_owe"] = (
            "owed_to_me" if creditor_uid == current_user.id else "i_owe"
        )
        confirmed_paid, _pending = sums_by_debt.get(debt.id, (ZERO, ZERO))
        original = _quantize(debt.original_amount)
        remaining = ZERO if debt.status == DebtStatus.CANCELLED.value else max(ZERO, _quantize(original - confirmed_paid))

        item = OffsetPaymentItem(
            payment_id=payment.id,
            debt_id=debt.id,
            expense_id=debt.expense_id,
            expense_title=debt.expense.title,
            expense_date=debt.expense.expense_date,
            direction=direction,
            amount=_quantize(payment.amount),
            debt_original_amount=original,
            debt_remaining_amount=remaining,
            debt_status=debt.status,
            note=payment.note,
        )
        if direction == "owed_to_me":
            owed_items.append(item)
        else:
            i_owe_items.append(item)

    if offset.counterparty_user is not None:
        cp_name = offset.counterparty_user.display_name
        is_unlinked = False
    elif offset.counterparty_guest is not None and offset.counterparty_guest.linked_user is not None:
        cp_name = offset.counterparty_guest.linked_user.display_name
        is_unlinked = False
    else:
        cp_name = offset.counterparty_guest.display_name if offset.counterparty_guest else "Invitado"
        is_unlinked = True

    peer_display = cp_name if is_proposer else offset.proposer.display_name
    is_pending = offset.status == OffsetStatus.PENDING.value
    summary_before: OffsetBalancePair | None = None
    summary_after: OffsetBalancePair | None = None
    if is_pending:
        summary_before, summary_after = _compute_pending_offset_summaries(
            db,
            offset,
            current_user=current_user,
            is_proposer=is_proposer,
            cp_uid=cp_uid,
            owed_items=owed_items,
            i_owe_items=i_owe_items,
            open_debts=open_debts,
        )

    return OffsetDetailResponse(
        id=offset.id,
        status=offset.status,  # type: ignore[arg-type]
        currency=offset.currency.strip(),
        total_amount=_quantize(offset.total_amount),
        proposer_user_id=offset.proposer_user_id,
        proposer_name=offset.proposer.display_name,
        counterparty_display_name=peer_display,
        is_guest_unlinked=is_unlinked,
        is_proposer=is_proposer,
        can_confirm=is_pending and is_counterparty,
        can_reject=is_pending and is_counterparty,
        can_cancel=is_pending and is_proposer,
        note=offset.note,
        rejection_note=offset.rejection_note,
        created_at=offset.created_at,
        resolved_at=offset.resolved_at,
        owed_to_me_items=owed_items,
        i_owe_items=i_owe_items,
        summary_before=summary_before,
        summary_after=summary_after,
    )


def _offsets_base_query():
    return select(AccountOffset).options(
        joinedload(AccountOffset.proposer),
        joinedload(AccountOffset.counterparty_user),
        joinedload(AccountOffset.counterparty_guest).joinedload(Guest.linked_user),
        joinedload(AccountOffset.payments)
        .joinedload(Payment.debt)
        .joinedload(Debt.expense),
        joinedload(AccountOffset.payments)
        .joinedload(Payment.debt)
        .joinedload(Debt.creditor_participant)
        .joinedload(ExpenseParticipant.guest),
        joinedload(AccountOffset.payments)
        .joinedload(Payment.debt)
        .joinedload(Debt.debtor_participant)
        .joinedload(ExpenseParticipant.guest),
    )


def get_offset_detail(
    db: Session,
    *,
    current_user: Profile,
    offset_id: UUID,
) -> OffsetDetailResponse | None:
    offset = (
        db.execute(_offsets_base_query().where(AccountOffset.id == offset_id))
        .scalars()
        .unique()
        .one_or_none()
    )
    if offset is None:
        return None
    return _build_offset_detail(db, offset, current_user=current_user)


def list_user_offsets(
    db: Session,
    *,
    current_user: Profile,
    status_filter: str | None = None,
    pending_for_me_only: bool = False,
) -> list[OffsetDetailResponse]:
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == current_user.id)
    is_counterparty = or_(
        AccountOffset.counterparty_user_id == current_user.id,
        AccountOffset.counterparty_guest_id.in_(linked_guest_ids),
    )

    stmt = _offsets_base_query()
    if pending_for_me_only:
        stmt = stmt.where(
            AccountOffset.status == OffsetStatus.PENDING.value,
            is_counterparty,
        )
    else:
        stmt = stmt.where(or_(AccountOffset.proposer_user_id == current_user.id, is_counterparty))
        if status_filter:
            stmt = stmt.where(AccountOffset.status == status_filter)

    stmt = stmt.order_by(AccountOffset.created_at.desc())
    offsets = list(db.execute(stmt).scalars().unique().all())

    has_pending = any(off.status == OffsetStatus.PENDING.value for off in offsets)
    open_debts = (
        list_user_debts(db, current_user=current_user, status_filter=DebtStatus.OPEN.value)
        if has_pending
        else None
    )

    items: list[OffsetDetailResponse] = []
    for offset in offsets:
        built = _build_offset_detail(db, offset, current_user=current_user, open_debts=open_debts)
        if built is not None:
            items.append(built)
    return items


def confirm_account_offset(
    db: Session,
    *,
    current_user: Profile,
    offset_id: UUID,
) -> OffsetDetailResponse:
    locked_offset_id = db.execute(
        select(AccountOffset.id).where(AccountOffset.id == offset_id).with_for_update()
    ).scalar_one_or_none()
    if locked_offset_id is None:
        raise OffsetNotFoundError("Cuadre no encontrado")

    offset = (
        db.execute(_offsets_base_query().where(AccountOffset.id == locked_offset_id))
        .scalars()
        .unique()
        .one()
    )
    cp_uid = _effective_offset_counterparty_uid(offset)
    if current_user.id != cp_uid:
        if current_user.id == offset.proposer_user_id:
            raise OffsetForbiddenError("Solo la otra persona puede confirmar este cuadre")
        raise OffsetNotFoundError("Cuadre no encontrado")

    if offset.status != OffsetStatus.PENDING.value:
        raise OffsetConflictError("Este cuadre ya fue procesado")

    debt_ids = sorted({p.debt_id for p in offset.payments}, key=str)
    db.execute(select(Debt.id).where(Debt.id.in_(debt_ids)).order_by(Debt.id).with_for_update()).all()

    sums_by_debt = _debt_payment_sums_batch(db, debt_ids)
    now = datetime.now(UTC)

    # Verify every debt is open and won't overpay
    for payment in offset.payments:
        debt = payment.debt
        if debt.status != DebtStatus.OPEN.value:
            raise OffsetConflictError("Una de las deudas del cuadre ya no está abierta")
        if payment.status != PaymentStatus.PENDING.value:
            raise OffsetConflictError("Los abonos del cuadre ya fueron procesados")
        confirmed_paid, _pending = sums_by_debt.get(debt.id, (ZERO, ZERO))
        if _quantize(confirmed_paid + _quantize(payment.amount)) > _quantize(debt.original_amount):
            raise OffsetConflictError("El cuadre excede el saldo pendiente de una de las deudas")

    for payment in offset.payments:
        debt = payment.debt
        confirmed_paid, _pending = sums_by_debt.get(debt.id, (ZERO, ZERO))
        pay_amt = _quantize(payment.amount)
        payment.status = PaymentStatus.CONFIRMED.value
        payment.confirmed_by = current_user.id
        payment.confirmed_at = now
        if _quantize(confirmed_paid + pay_amt) == _quantize(debt.original_amount):
            debt.status = DebtStatus.SETTLED.value
            debt.settled_at = now

    offset.status = OffsetStatus.CONFIRMED.value
    offset.resolved_by = current_user.id
    offset.resolved_at = now

    db.commit()
    detail = get_offset_detail(db, current_user=current_user, offset_id=offset.id)
    assert detail is not None
    return detail


def reject_account_offset(
    db: Session,
    *,
    current_user: Profile,
    offset_id: UUID,
    rejection_note: str | None = None,
) -> OffsetDetailResponse:
    locked_offset_id = db.execute(
        select(AccountOffset.id).where(AccountOffset.id == offset_id).with_for_update()
    ).scalar_one_or_none()
    if locked_offset_id is None:
        raise OffsetNotFoundError("Cuadre no encontrado")

    offset = (
        db.execute(_offsets_base_query().where(AccountOffset.id == locked_offset_id))
        .scalars()
        .unique()
        .one()
    )
    cp_uid = _effective_offset_counterparty_uid(offset)
    if current_user.id != cp_uid:
        if current_user.id == offset.proposer_user_id:
            raise OffsetForbiddenError("Solo la otra persona puede rechazar este cuadre")
        raise OffsetNotFoundError("Cuadre no encontrado")

    if offset.status != OffsetStatus.PENDING.value:
        raise OffsetConflictError("Este cuadre ya fue procesado")

    now = datetime.now(UTC)
    offset.status = OffsetStatus.REJECTED.value
    offset.rejection_note = rejection_note
    offset.resolved_by = current_user.id
    offset.resolved_at = now

    for payment in offset.payments:
        if payment.status == PaymentStatus.PENDING.value:
            payment.status = PaymentStatus.REJECTED.value
            payment.confirmed_by = current_user.id
            payment.confirmed_at = now
            payment.rejection_note = rejection_note or "Cuadre rechazado"

    db.commit()
    detail = get_offset_detail(db, current_user=current_user, offset_id=offset.id)
    assert detail is not None
    return detail


def cancel_account_offset(
    db: Session,
    *,
    current_user: Profile,
    offset_id: UUID,
) -> OffsetDetailResponse:
    locked_offset_id = db.execute(
        select(AccountOffset.id).where(AccountOffset.id == offset_id).with_for_update()
    ).scalar_one_or_none()
    if locked_offset_id is None:
        raise OffsetNotFoundError("Cuadre no encontrado")

    offset = (
        db.execute(_offsets_base_query().where(AccountOffset.id == locked_offset_id))
        .scalars()
        .unique()
        .one()
    )
    cp_uid = _effective_offset_counterparty_uid(offset)
    if current_user.id != offset.proposer_user_id:
        if current_user.id == cp_uid:
            raise OffsetForbiddenError("Solo quien propuso el cuadre puede cancelarlo")
        raise OffsetNotFoundError("Cuadre no encontrado")

    if offset.status != OffsetStatus.PENDING.value:
        raise OffsetConflictError("Solo se pueden cancelar cuadres pendientes")

    now = datetime.now(UTC)
    offset.status = OffsetStatus.CANCELLED.value
    offset.resolved_by = current_user.id
    offset.resolved_at = now

    for payment in offset.payments:
        if payment.status == PaymentStatus.PENDING.value:
            payment.status = PaymentStatus.REJECTED.value
            payment.confirmed_by = current_user.id
            payment.confirmed_at = now
            payment.rejection_note = "Cuadre cancelado por el solicitante"

    db.commit()
    detail = get_offset_detail(db, current_user=current_user, offset_id=offset.id)
    assert detail is not None
    return detail
