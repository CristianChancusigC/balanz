from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, aliased, joinedload

from app.modules.debts.models import Debt, DebtStatus
from app.modules.debts.schemas import (
    CounterpartySummary,
    DashboardResponse,
    DebtDetailResponse,
    DebtItemResponse,
    HistoryItemResponse,
    PaymentSummaryResponse,
)
from app.modules.expenses.models import Expense, ExpenseParticipant, ExpenseStatus
from app.modules.guests.models import Guest
from app.modules.payments.models import Payment, PaymentStatus
from app.modules.users.models import Profile, UserRole

ZERO = Decimal("0.00")


def _quantize(amount: Decimal) -> Decimal:
    return amount.quantize(Decimal("0.01"))


def effective_user_id(participant: ExpenseParticipant) -> UUID | None:
    if participant.user_id is not None:
        return participant.user_id
    if participant.guest is not None:
        return participant.guest.linked_user_id
    return None


def _build_counterparty(participant: ExpenseParticipant) -> CounterpartySummary:
    effective_uid = effective_user_id(participant)
    if participant.user is not None:
        current_name = participant.user.display_name
        kind: Literal["user", "guest"] = "user"
        is_unlinked = False
    elif participant.guest is not None and participant.guest.linked_user is not None:
        current_name = participant.guest.linked_user.display_name
        kind = "guest"
        is_unlinked = False
    else:
        current_name = (
            participant.guest.display_name
            if participant.guest is not None
            else participant.display_name_snapshot
        )
        kind = "guest"
        is_unlinked = True

    return CounterpartySummary(
        participant_id=participant.id,
        kind=kind,
        user_id=effective_uid,
        guest_id=participant.guest_id,
        display_name=participant.display_name_snapshot,
        current_display_name=current_name,
        is_guest_unlinked=is_unlinked,
    )


def _load_payment_totals(
    db: Session,
    debt_ids: list[UUID],
) -> dict[UUID, tuple[Decimal, Decimal]]:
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

    totals: dict[UUID, list[Decimal]] = {debt_id: [ZERO, ZERO] for debt_id in debt_ids}
    for debt_id, pay_status, total in rows:
        amount = _quantize(Decimal(total))
        if pay_status == PaymentStatus.CONFIRMED.value:
            totals[debt_id][0] = amount
        elif pay_status == PaymentStatus.PENDING.value:
            totals[debt_id][1] = amount

    return {debt_id: (vals[0], vals[1]) for debt_id, vals in totals.items()}


def _build_debt_item(
    debt: Debt,
    *,
    current_user: Profile,
    confirmed_paid: Decimal,
    pending_amount: Decimal,
) -> DebtItemResponse | None:
    creditor_uid = effective_user_id(debt.creditor_participant)
    debtor_uid = effective_user_id(debt.debtor_participant)

    if creditor_uid == current_user.id:
        direction: Literal["owed_to_me", "i_owe"] = "owed_to_me"
        counterparty = _build_counterparty(debt.debtor_participant)
    elif debtor_uid == current_user.id:
        direction = "i_owe"
        counterparty = _build_counterparty(debt.creditor_participant)
    else:
        return None

    original = _quantize(debt.original_amount)
    if debt.status == DebtStatus.CANCELLED.value:
        remaining = ZERO
    else:
        remaining = max(ZERO, _quantize(original - confirmed_paid))

    is_creator_or_admin = (
        debt.expense.created_by == current_user.id
        or current_user.role == UserRole.ADMIN.value
    )
    can_cancel = (
        is_creator_or_admin
        and debt.expense.status == ExpenseStatus.POSTED.value
        and confirmed_paid == ZERO
        and pending_amount == ZERO
    )

    return DebtItemResponse(
        id=debt.id,
        expense_id=debt.expense_id,
        expense_title=debt.expense.title,
        expense_type=debt.expense.expense_type,
        expense_date=debt.expense.expense_date,
        currency=debt.expense.currency.strip(),
        direction=direction,
        counterparty=counterparty,
        original_amount=original,
        confirmed_paid=confirmed_paid,
        pending_amount=pending_amount,
        remaining_amount=remaining,
        status=debt.status,
        can_cancel_expense=can_cancel,
        created_at=debt.created_at,
        settled_at=debt.settled_at,
    )


def _user_debts_base_query(user_id: UUID):
    debtor_ep = aliased(ExpenseParticipant)
    creditor_ep = aliased(ExpenseParticipant)
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == user_id)

    is_debtor = or_(
        debtor_ep.user_id == user_id,
        debtor_ep.guest_id.in_(linked_guest_ids),
    )
    is_creditor = or_(
        creditor_ep.user_id == user_id,
        creditor_ep.guest_id.in_(linked_guest_ids),
    )

    stmt = (
        select(Debt)
        .join(Expense, Debt.expense_id == Expense.id)
        .join(debtor_ep, Debt.debtor_participant_id == debtor_ep.id)
        .join(creditor_ep, Debt.creditor_participant_id == creditor_ep.id)
        .where(or_(is_debtor, is_creditor))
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
        .order_by(Expense.expense_date.desc(), Debt.created_at.desc())
    )
    return stmt, is_debtor, is_creditor


def list_user_debts(
    db: Session,
    *,
    current_user: Profile,
    direction: Literal["owed_to_me", "i_owe"] | None = None,
    status_filter: str | None = None,
    expense_type: str | None = None,
    search: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int | None = None,
) -> list[DebtItemResponse]:
    stmt, is_debtor, is_creditor = _user_debts_base_query(current_user.id)

    if direction == "owed_to_me":
        stmt = stmt.where(is_creditor)
    elif direction == "i_owe":
        stmt = stmt.where(is_debtor)

    if status_filter:
        stmt = stmt.where(Debt.status == status_filter)

    if expense_type:
        stmt = stmt.where(Expense.expense_type == expense_type)

    if date_from is not None:
        stmt = stmt.where(Expense.expense_date >= date_from)
    if date_to is not None:
        stmt = stmt.where(Expense.expense_date <= date_to)

    debts = list(db.execute(stmt).scalars().unique().all())
    totals = _load_payment_totals(db, [d.id for d in debts])

    items: list[DebtItemResponse] = []
    search_lower = search.strip().lower() if search and search.strip() else None

    for debt in debts:
        confirmed_paid, pending_amount = totals.get(debt.id, (ZERO, ZERO))
        item = _build_debt_item(
            debt,
            current_user=current_user,
            confirmed_paid=confirmed_paid,
            pending_amount=pending_amount,
        )
        if item is None:
            continue
        if search_lower:
            haystack = (
                f"{item.expense_title} "
                f"{item.counterparty.display_name} "
                f"{item.counterparty.current_display_name}"
            ).lower()
            if search_lower not in haystack:
                continue
        items.append(item)

    if limit is not None:
        return items[:limit]
    return items


def get_user_debt_detail(
    db: Session,
    *,
    current_user: Profile,
    debt_id: UUID,
) -> DebtDetailResponse | None:
    stmt, _is_debtor, _is_creditor = _user_debts_base_query(current_user.id)
    stmt = stmt.where(Debt.id == debt_id).options(
        joinedload(Debt.payments).joinedload(Payment.submitter),
        joinedload(Debt.payments).joinedload(Payment.confirmer),
    )

    debt = db.execute(stmt).scalars().unique().one_or_none()
    if debt is None:
        return None

    totals = _load_payment_totals(db, [debt.id])
    confirmed_paid, pending_amount = totals.get(debt.id, (ZERO, ZERO))
    base_item = _build_debt_item(
        debt,
        current_user=current_user,
        confirmed_paid=confirmed_paid,
        pending_amount=pending_amount,
    )
    if base_item is None:
        return None

    available_to_propose = (
        max(ZERO, _quantize(base_item.remaining_amount - pending_amount))
        if base_item.status == DebtStatus.OPEN.value
        else ZERO
    )
    is_guest_external_mode = (
        base_item.direction == "owed_to_me" and base_item.counterparty.is_guest_unlinked
    )
    can_submit_payment = (
        base_item.status == DebtStatus.OPEN.value
        and available_to_propose > ZERO
        and (base_item.direction == "i_owe" or is_guest_external_mode)
    )

    ordered_payments = sorted(debt.payments, key=lambda p: p.created_at, reverse=True)
    return DebtDetailResponse(
        **base_item.model_dump(),
        expense_description=debt.expense.description,
        created_by=debt.expense.created_by,
        cancelled_at=debt.expense.cancelled_at,
        available_to_propose=available_to_propose,
        can_submit_payment=can_submit_payment,
        is_guest_external_payment_mode=is_guest_external_mode,
        payments=[
            PaymentSummaryResponse(
                id=p.id,
                amount=_quantize(p.amount),
                payment_method=p.payment_method,
                note=p.note,
                status=p.status,
                submitted_by=p.submitted_by,
                submitted_by_name=p.submitter.display_name if p.submitter else None,
                created_at=p.created_at,
                confirmed_by=p.confirmed_by,
                confirmed_by_name=p.confirmer.display_name if p.confirmer else None,
                confirmed_at=p.confirmed_at,
                rejection_note=p.rejection_note,
            )
            for p in ordered_payments
        ],
    )


def get_user_dashboard(db: Session, *, current_user: Profile) -> DashboardResponse:
    all_debts = list_user_debts(db, current_user=current_user)

    owed_to_me = ZERO
    i_owe = ZERO
    open_count = 0

    for item in all_debts:
        if item.status == DebtStatus.OPEN.value:
            open_count += 1
            if item.direction == "owed_to_me":
                owed_to_me += item.remaining_amount
            else:
                i_owe += item.remaining_amount

    # Count pending payments awaiting confirmation by current_user (as creditor)
    creditor_ep = aliased(ExpenseParticipant)
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == current_user.id)
    pending_confirmations = (
        db.execute(
            select(func.count(Payment.id))
            .join(Debt, Payment.debt_id == Debt.id)
            .join(creditor_ep, Debt.creditor_participant_id == creditor_ep.id)
            .where(
                Payment.status == PaymentStatus.PENDING.value,
                Debt.status == DebtStatus.OPEN.value,
                or_(
                    creditor_ep.user_id == current_user.id,
                    creditor_ep.guest_id.in_(linked_guest_ids),
                ),
            )
        ).scalar_one()
        or 0
    )

    owed_to_me = _quantize(owed_to_me)
    i_owe = _quantize(i_owe)
    return DashboardResponse(
        currency="USD",
        owed_to_me_total=owed_to_me,
        i_owe_total=i_owe,
        net_balance=_quantize(owed_to_me - i_owe),
        pending_confirmations_count=int(pending_confirmations),
        open_debts_count=open_count,
        recent_debts=all_debts[:5],
    )


def list_user_history(
    db: Session,
    *,
    current_user: Profile,
    category: Literal["all", "individual", "group"] = "all",
    status_filter: str | None = None,
    person: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[HistoryItemResponse]:
    stmt, _is_debtor, _is_creditor = _user_debts_base_query(current_user.id)
    if category != "all":
        stmt = stmt.where(Expense.expense_type == category)

    stmt = stmt.options(joinedload(Debt.payments))
    debts = list(db.execute(stmt).scalars().unique().all())
    totals = _load_payment_totals(db, [d.id for d in debts])

    person_lower = person.strip().lower() if person and person.strip() else None
    history: list[HistoryItemResponse] = []

    for debt in debts:
        confirmed_paid, pending_amount = totals.get(debt.id, (ZERO, ZERO))
        item = _build_debt_item(
            debt,
            current_user=current_user,
            confirmed_paid=confirmed_paid,
            pending_amount=pending_amount,
        )
        if item is None:
            continue

        if person_lower:
            names = f"{item.counterparty.display_name} {item.counterparty.current_display_name}".lower()
            if person_lower not in names:
                continue

        # Debt event
        debt_matches_status = status_filter is None or item.status == status_filter
        debt_matches_dates = (date_from is None or item.expense_date >= date_from) and (
            date_to is None or item.expense_date <= date_to
        )
        if debt_matches_status and debt_matches_dates:
            history.append(
                HistoryItemResponse(
                    event_type="debt",
                    debt_id=item.id,
                    expense_id=item.expense_id,
                    expense_type=item.expense_type,
                    title=item.expense_title,
                    event_date=item.expense_date,
                    currency=item.currency,
                    direction=item.direction,
                    counterparty=item.counterparty,
                    original_amount=item.original_amount,
                    confirmed_paid=item.confirmed_paid,
                    pending_amount=item.pending_amount,
                    remaining_amount=item.remaining_amount,
                    status=item.status,
                    created_at=item.created_at,
                )
            )

        # Payment events on this debt
        for payment in debt.payments:
            payment_date = payment.created_at.date()
            pay_matches_status = status_filter is None or payment.status == status_filter
            pay_matches_dates = (date_from is None or payment_date >= date_from) and (
                date_to is None or payment_date <= date_to
            )
            if not (pay_matches_status and pay_matches_dates):
                continue

            pay_amount = _quantize(payment.amount)
            history.append(
                HistoryItemResponse(
                    event_type="payment",
                    debt_id=item.id,
                    expense_id=item.expense_id,
                    payment_id=payment.id,
                    expense_type=item.expense_type,
                    title=f"Abono · {item.expense_title}",
                    event_date=payment_date,
                    currency=item.currency,
                    direction=item.direction,
                    counterparty=item.counterparty,
                    original_amount=pay_amount,
                    confirmed_paid=item.confirmed_paid,
                    pending_amount=item.pending_amount,
                    remaining_amount=item.remaining_amount,
                    payment_method=payment.payment_method,
                    note=payment.note,
                    rejection_note=payment.rejection_note,
                    status=payment.status,
                    created_at=payment.created_at,
                )
            )

    history.sort(key=lambda h: (h.event_date, h.created_at), reverse=True)
    return history
