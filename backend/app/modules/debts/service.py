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
    MonthlySpendingItem,
    PaymentSummaryResponse,
    PersonalStatsResponse,
    PersonBalanceSummary,
    TopCounterpartyItem,
)
from app.modules.expenses.models import Expense, ExpenseParticipant, ExpenseStatus, ExpenseType
from app.modules.guests.models import Guest
from app.modules.offsets.models import AccountOffset, OffsetStatus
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

    can_edit_expense = (
        debt.expense.status != ExpenseStatus.CANCELLED.value
        and debt.status == DebtStatus.OPEN.value
        and (debt.expense.created_by == current_user.id or current_user.role == UserRole.ADMIN.value)
    )
    can_edit_amount = (
        can_edit_expense
        and debt.expense.expense_type == ExpenseType.INDIVIDUAL.value
        and debt.status == DebtStatus.OPEN.value
        and confirmed_paid == ZERO
        and pending_amount == ZERO
    )

    ordered_payments = sorted(debt.payments, key=lambda p: p.created_at, reverse=True)
    return DebtDetailResponse(
        **base_item.model_dump(),
        expense_description=debt.expense.description,
        created_by=debt.expense.created_by,
        cancelled_at=debt.expense.cancelled_at,
        can_edit_expense=can_edit_expense,
        can_edit_amount=can_edit_amount,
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
                offset_id=p.offset_id,
            )
            for p in ordered_payments
        ],
    )


def _counterparty_person_key(counterparty: CounterpartySummary) -> str:
    if counterparty.user_id is not None:
        return f"user:{counterparty.user_id}"
    if counterparty.guest_id is not None:
        return f"guest:{counterparty.guest_id}"
    return f"participant:{counterparty.participant_id}"


def _build_people_balances(all_debts: list[DebtItemResponse]) -> list[PersonBalanceSummary]:
    grouped: dict[str, dict] = {}
    for item in all_debts:
        if item.status != DebtStatus.OPEN.value or item.remaining_amount <= ZERO:
            continue
        key = _counterparty_person_key(item.counterparty)
        entry = grouped.get(key)
        if entry is None:
            entry = {
                "person_key": key,
                "display_name": item.counterparty.current_display_name,
                "is_guest_unlinked": item.counterparty.is_guest_unlinked,
                "owed_to_me": ZERO,
                "i_owe": ZERO,
                "open_debts_count": 0,
            }
            grouped[key] = entry
        if item.direction == "owed_to_me":
            entry["owed_to_me"] += item.remaining_amount
        else:
            entry["i_owe"] += item.remaining_amount
        entry["open_debts_count"] += 1

    summaries = [
        PersonBalanceSummary(
            person_key=entry["person_key"],
            display_name=entry["display_name"],
            is_guest_unlinked=entry["is_guest_unlinked"],
            owed_to_me=_quantize(entry["owed_to_me"]),
            i_owe=_quantize(entry["i_owe"]),
            net_balance=_quantize(entry["owed_to_me"] - entry["i_owe"]),
            open_debts_count=entry["open_debts_count"],
        )
        for entry in grouped.values()
    ]
    summaries.sort(key=lambda p: (abs(p.net_balance), p.owed_to_me + p.i_owe), reverse=True)
    return summaries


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

    # Count individual pending payments awaiting confirmation by current_user (as creditor)
    creditor_ep = aliased(ExpenseParticipant)
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == current_user.id)
    pending_confirmations = (
        db.execute(
            select(func.count(Payment.id))
            .join(Debt, Payment.debt_id == Debt.id)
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
        ).scalar_one()
        or 0
    )

    pending_offsets = (
        db.execute(
            select(func.count(AccountOffset.id)).where(
                AccountOffset.status == OffsetStatus.PENDING.value,
                or_(
                    AccountOffset.counterparty_user_id == current_user.id,
                    AccountOffset.counterparty_guest_id.in_(linked_guest_ids),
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
        pending_offsets_count=int(pending_offsets),
        open_debts_count=open_count,
        recent_debts=all_debts[:5],
        people_balances=_build_people_balances(all_debts),
    )


def list_user_history(
    db: Session,
    *,
    current_user: Profile,
    category: Literal["all", "individual", "group"] = "all",
    direction: Literal["owed_to_me", "i_owe"] | None = None,
    status_filter: str | None = None,
    person: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[HistoryItemResponse]:
    stmt, is_debtor, is_creditor = _user_debts_base_query(current_user.id)
    if category != "all":
        stmt = stmt.where(Expense.expense_type == category)
    if direction == "owed_to_me":
        stmt = stmt.where(is_creditor)
    elif direction == "i_owe":
        stmt = stmt.where(is_debtor)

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


def get_user_stats(
    db: Session,
    *,
    current_user: Profile,
    date_from: date | None = None,
    date_to: date | None = None,
) -> PersonalStatsResponse:
    all_debts = list_user_debts(db, current_user=current_user)
    people_balances = _build_people_balances(all_debts)
    balance_by_key = {p.person_key: p for p in people_balances}

    owed_to_me = _quantize(
        sum((d.remaining_amount for d in all_debts if d.status == DebtStatus.OPEN.value and d.direction == "owed_to_me"), ZERO)
    )
    i_owe = _quantize(
        sum((d.remaining_amount for d in all_debts if d.status == DebtStatus.OPEN.value and d.direction == "i_owe"), ZERO)
    )

    # Load all posted expenses where current_user participates (directly or via linked guest)
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == current_user.id)
    my_ep_stmt = (
        select(Expense)
        .join(ExpenseParticipant, ExpenseParticipant.expense_id == Expense.id)
        .where(
            Expense.status == ExpenseStatus.POSTED.value,
            or_(
                ExpenseParticipant.user_id == current_user.id,
                ExpenseParticipant.guest_id.in_(linked_guest_ids),
            ),
        )
        .options(
            joinedload(Expense.participants).joinedload(ExpenseParticipant.user),
            joinedload(Expense.participants)
            .joinedload(ExpenseParticipant.guest)
            .joinedload(Guest.linked_user),
        )
        .order_by(Expense.expense_date.asc(), Expense.created_at.asc())
    )
    if date_from is not None:
        my_ep_stmt = my_ep_stmt.where(Expense.expense_date >= date_from)
    if date_to is not None:
        my_ep_stmt = my_ep_stmt.where(Expense.expense_date <= date_to)

    posted_expenses = list(db.execute(my_ep_stmt).scalars().unique().all())

    total_paid = ZERO
    total_share = ZERO
    group_count = 0
    individual_count = 0
    monthly_map: dict[str, dict] = {}
    interactions: dict[str, dict] = {}

    for expense in posted_expenses:
        my_participant = next(
            (ep for ep in expense.participants if effective_user_id(ep) == current_user.id),
            None,
        )
        if my_participant is None:
            continue

        paid = _quantize(my_participant.paid_amount)
        share = _quantize(my_participant.share_amount)
        total_paid += paid
        total_share += share

        if expense.expense_type == ExpenseType.GROUP.value:
            group_count += 1
        else:
            individual_count += 1

        month_key = expense.expense_date.strftime("%Y-%m")
        m_bucket = monthly_map.get(month_key)
        if m_bucket is None:
            m_bucket = {"personal_share": ZERO, "paid_amount": ZERO, "expenses_count": 0}
            monthly_map[month_key] = m_bucket
        m_bucket["personal_share"] += share
        m_bucket["paid_amount"] += paid
        m_bucket["expenses_count"] += 1

        seen_in_expense: set[str] = set()
        for other in expense.participants:
            if other.id == my_participant.id or effective_user_id(other) == current_user.id:
                continue
            cp = _build_counterparty(other)
            pkey = _counterparty_person_key(cp)
            if pkey in seen_in_expense:
                continue
            seen_in_expense.add(pkey)
            entry = interactions.get(pkey)
            if entry is None:
                entry = {
                    "person_key": pkey,
                    "display_name": cp.current_display_name,
                    "is_guest_unlinked": cp.is_guest_unlinked,
                    "interactions_count": 0,
                }
                interactions[pkey] = entry
            entry["interactions_count"] += 1

    # Confirmed & pending payments involving current_user in period
    debts_stmt, _is_debtor, _is_creditor = _user_debts_base_query(current_user.id)
    debts_stmt = debts_stmt.options(joinedload(Debt.payments))
    debts_with_payments = list(db.execute(debts_stmt).scalars().unique().all())

    confirmed_received = ZERO
    confirmed_sent = ZERO
    pending_payments_count = 0

    for debt in debts_with_payments:
        creditor_uid = effective_user_id(debt.creditor_participant)
        debtor_uid = effective_user_id(debt.debtor_participant)
        is_my_credit = creditor_uid == current_user.id
        is_my_debt = debtor_uid == current_user.id
        if not (is_my_credit or is_my_debt):
            continue

        for payment in debt.payments:
            if payment.status == PaymentStatus.PENDING.value and debt.status == DebtStatus.OPEN.value:
                pending_payments_count += 1
            elif payment.status == PaymentStatus.CONFIRMED.value:
                effective_dt = (payment.confirmed_at or payment.created_at).date()
                if date_from is not None and effective_dt < date_from:
                    continue
                if date_to is not None and effective_dt > date_to:
                    continue
                amt = _quantize(payment.amount)
                if is_my_credit:
                    confirmed_received += amt
                else:
                    confirmed_sent += amt

    monthly_spending = [
        MonthlySpendingItem(
            month=month,
            personal_share=_quantize(bucket["personal_share"]),
            paid_amount=_quantize(bucket["paid_amount"]),
            expenses_count=bucket["expenses_count"],
        )
        for month, bucket in sorted(monthly_map.items())
    ]

    top_counterparties = [
        TopCounterpartyItem(
            person_key=entry["person_key"],
            display_name=entry["display_name"],
            is_guest_unlinked=entry["is_guest_unlinked"],
            interactions_count=entry["interactions_count"],
            open_owed_to_me=(
                balance_by_key[entry["person_key"]].owed_to_me
                if entry["person_key"] in balance_by_key
                else ZERO
            ),
            open_i_owe=(
                balance_by_key[entry["person_key"]].i_owe
                if entry["person_key"] in balance_by_key
                else ZERO
            ),
        )
        for entry in sorted(
            interactions.values(),
            key=lambda x: (-x["interactions_count"], x["display_name"].lower()),
        )[:10]
    ]

    confirmed_received = _quantize(confirmed_received)
    confirmed_sent = _quantize(confirmed_sent)
    return PersonalStatsResponse(
        currency="USD",
        date_from=date_from,
        date_to=date_to,
        owed_to_me_total=owed_to_me,
        i_owe_total=i_owe,
        net_balance=_quantize(owed_to_me - i_owe),
        confirmed_payments_received=confirmed_received,
        confirmed_payments_sent=confirmed_sent,
        confirmed_payments_total=_quantize(confirmed_received + confirmed_sent),
        pending_payments_count=pending_payments_count,
        total_paid_amount=_quantize(total_paid),
        total_personal_share=_quantize(total_share),
        group_outings_count=group_count,
        individual_expenses_count=individual_count,
        monthly_spending=monthly_spending,
        top_counterparties=top_counterparties,
        people_balances=people_balances,
    )
