from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.modules.debts.models import Debt, DebtStatus
from app.modules.debts.schemas import DebtItemResponse
from app.modules.debts.service import ZERO, effective_user_id, get_user_debt_detail
from app.modules.expenses.models import Expense, ExpenseParticipant, ExpenseStatus, ExpenseType
from app.modules.expenses.schemas import (
    CreateGroupExpenseRequest,
    CreateIndividualExpenseRequest,
    ExpenseMutationResponse,
    GroupExpensePreviewResponse,
    GroupOutingDebtItem,
    GroupOutingDetailResponse,
    GroupOutingSummaryResponse,
    GroupParticipantBreakdown,
    GroupTransferPreview,
    UpdateExpenseRequest,
)
from app.modules.expenses.settlement import (
    SettlementValidationError,
    calculate_group_shares,
    calculate_settlement_transfers,
)
from app.modules.guests.models import Guest
from app.modules.payments.models import Payment, PaymentStatus
from app.modules.users.models import Profile, UserRole


class CounterpartyNotFoundError(Exception):
    pass


class CounterpartyInvalidError(Exception):
    pass


class GroupExpenseValidationError(Exception):
    pass


class ExpenseNotFoundError(Exception):
    pass


class ExpenseActionForbiddenError(Exception):
    pass


class ExpenseAlreadyCancelledError(Exception):
    pass


class ExpenseAlreadySettledError(Exception):
    pass


class ExpenseHasPaymentsError(Exception):
    pass


class ExpenseAmountEditForbiddenError(Exception):
    pass


@dataclass
class _ResolvedGroupParticipant:
    kind: Literal["user", "guest"]
    user_id: UUID | None
    guest_id: UUID | None
    display_name: str
    is_guest_unlinked: bool
    paid_amount: Decimal
    share_amount: Decimal
    balance: Decimal


def _quantize(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"))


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


def _resolve_group_participants(
    db: Session,
    *,
    current_user: Profile,
    payload: CreateGroupExpenseRequest,
) -> tuple[Decimal, list[_ResolvedGroupParticipant], list[tuple[int, int, Decimal]]]:
    seen_users: set[UUID] = set()
    seen_guests: set[UUID] = set()
    resolved_identities: list[tuple[Literal["user", "guest"], UUID | None, UUID | None, str, bool]] = []
    paid_amounts: list[Decimal] = []

    includes_current_user = False

    for entry in payload.participants:
        if entry.kind == "user":
            profile = db.execute(select(Profile).where(Profile.id == entry.id)).scalar_one_or_none()
            if profile is None:
                raise CounterpartyNotFoundError("Uno de los usuarios seleccionados no existe")
            if not profile.is_active:
                raise GroupExpenseValidationError(
                    f"La cuenta de {profile.display_name} está inactiva"
                )
            if profile.id in seen_users:
                raise GroupExpenseValidationError("No puedes agregar a la misma persona dos veces")
            seen_users.add(profile.id)
            if profile.id == current_user.id:
                includes_current_user = True
            resolved_identities.append(("user", profile.id, None, profile.display_name, False))
        else:
            guest = db.execute(
                select(Guest).options(joinedload(Guest.linked_user)).where(Guest.id == entry.id)
            ).scalar_one_or_none()
            if guest is None:
                raise CounterpartyNotFoundError("Uno de los invitados seleccionados no existe")
            if current_user.role != UserRole.ADMIN.value and guest.created_by != current_user.id:
                raise CounterpartyNotFoundError("Uno de los invitados seleccionados no existe")

            if guest.linked_user_id is not None:
                if guest.linked_user is None or not guest.linked_user.is_active:
                    raise GroupExpenseValidationError(
                        f"La cuenta vinculada al invitado {guest.display_name} está inactiva"
                    )
                if guest.linked_user_id in seen_users:
                    raise GroupExpenseValidationError("No puedes agregar a la misma persona dos veces")
                seen_users.add(guest.linked_user_id)
                if guest.linked_user_id == current_user.id:
                    includes_current_user = True
                resolved_identities.append(
                    ("user", guest.linked_user_id, None, guest.linked_user.display_name, False)
                )
            else:
                if guest.id in seen_guests:
                    raise GroupExpenseValidationError("No puedes agregar al mismo invitado dos veces")
                seen_guests.add(guest.id)
                resolved_identities.append(("guest", None, guest.id, guest.display_name, True))

        paid_amounts.append(_quantize(entry.paid_amount))

    if not includes_current_user:
        raise GroupExpenseValidationError("Debes incluirte como participante en la salida grupal")

    total_amount = _quantize(sum(paid_amounts, ZERO))
    if total_amount <= ZERO:
        raise GroupExpenseValidationError(
            "La suma de aportaciones debe ser mayor que cero"
        )

    try:
        shares = calculate_group_shares(
            total_amount=total_amount,
            split_mode=payload.split_mode,
            participant_count=len(resolved_identities),
            custom_shares=[p.share_amount for p in payload.participants],
            percentages=[p.share_percentage for p in payload.participants],
        )
    except SettlementValidationError as exc:
        raise GroupExpenseValidationError(str(exc)) from exc

    resolved: list[_ResolvedGroupParticipant] = []
    balances: list[Decimal] = []
    for (kind, uid, gid, name, is_unlinked), paid, share in zip(
        resolved_identities, paid_amounts, shares, strict=True
    ):
        bal = _quantize(paid - share)
        balances.append(bal)
        resolved.append(
            _ResolvedGroupParticipant(
                kind=kind,
                user_id=uid,
                guest_id=gid,
                display_name=name,
                is_guest_unlinked=is_unlinked,
                paid_amount=paid,
                share_amount=share,
                balance=bal,
            )
        )

    transfers = calculate_settlement_transfers(balances)
    return total_amount, resolved, transfers


def preview_group_expense(
    db: Session,
    *,
    current_user: Profile,
    payload: CreateGroupExpenseRequest,
) -> GroupExpensePreviewResponse:
    total_amount, resolved, transfers = _resolve_group_participants(
        db,
        current_user=current_user,
        payload=payload,
    )

    return GroupExpensePreviewResponse(
        total_amount=total_amount,
        currency=payload.currency,
        split_mode=payload.split_mode,
        participants=[
            GroupParticipantBreakdown(
                participant_id=None,
                kind=p.kind,
                user_id=p.user_id,
                guest_id=p.guest_id,
                display_name=p.display_name,
                current_display_name=p.display_name,
                is_guest_unlinked=p.is_guest_unlinked,
                paid_amount=p.paid_amount,
                share_amount=p.share_amount,
                balance=p.balance,
            )
            for p in resolved
        ],
        transfers=[
            GroupTransferPreview(
                debtor_display_name=resolved[d_idx].display_name,
                creditor_display_name=resolved[c_idx].display_name,
                debtor_kind=resolved[d_idx].kind,
                creditor_kind=resolved[c_idx].kind,
                amount=amount,
            )
            for d_idx, c_idx, amount in transfers
        ],
    )


def create_group_expense(
    db: Session,
    *,
    current_user: Profile,
    payload: CreateGroupExpenseRequest,
) -> GroupOutingDetailResponse:
    total_amount, resolved, transfers = _resolve_group_participants(
        db,
        current_user=current_user,
        payload=payload,
    )

    expense = Expense(
        created_by=current_user.id,
        expense_type=ExpenseType.GROUP.value,
        title=payload.title,
        description=payload.description,
        total_amount=total_amount,
        currency=payload.currency,
        expense_date=payload.expense_date,
        status=ExpenseStatus.POSTED.value,
    )
    db.add(expense)
    db.flush()

    db_participants: list[ExpenseParticipant] = []
    for p in resolved:
        ep = ExpenseParticipant(
            expense_id=expense.id,
            user_id=p.user_id,
            guest_id=p.guest_id,
            display_name_snapshot=p.display_name,
            paid_amount=p.paid_amount,
            share_amount=p.share_amount,
        )
        db.add(ep)
        db_participants.append(ep)
    db.flush()

    for debtor_idx, creditor_idx, amount in transfers:
        db.add(
            Debt(
                expense_id=expense.id,
                debtor_participant_id=db_participants[debtor_idx].id,
                creditor_participant_id=db_participants[creditor_idx].id,
                original_amount=amount,
                status=DebtStatus.OPEN.value,
            )
        )

    db.commit()

    detail = get_group_outing_detail(db, current_user=current_user, expense_id=expense.id)
    assert detail is not None
    return detail


def _participant_current_name(ep: ExpenseParticipant) -> tuple[str, bool]:
    if ep.user is not None:
        return ep.user.display_name, False
    if ep.guest is not None and ep.guest.linked_user is not None:
        return ep.guest.linked_user.display_name, False
    if ep.guest is not None:
        return ep.guest.display_name, True
    return ep.display_name_snapshot, True


def list_user_group_outings(
    db: Session,
    *,
    current_user: Profile,
) -> list[GroupOutingSummaryResponse]:
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == current_user.id)
    my_expense_ids = select(ExpenseParticipant.expense_id).where(
        or_(
            ExpenseParticipant.user_id == current_user.id,
            ExpenseParticipant.guest_id.in_(linked_guest_ids),
        )
    )

    expenses = (
        db.execute(
            select(Expense)
            .where(
                Expense.expense_type == ExpenseType.GROUP.value,
                Expense.id.in_(my_expense_ids),
            )
            .options(
                joinedload(Expense.participants).joinedload(ExpenseParticipant.guest),
                joinedload(Expense.debts),
            )
            .order_by(Expense.expense_date.desc(), Expense.created_at.desc())
        )
        .scalars()
        .unique()
        .all()
    )

    summaries: list[GroupOutingSummaryResponse] = []
    for exp in expenses:
        my_paid = ZERO
        my_share = ZERO
        for p in exp.participants:
            if effective_user_id(p) == current_user.id:
                my_paid = _quantize(p.paid_amount)
                my_share = _quantize(p.share_amount)
                break

        open_debts = sum(1 for d in exp.debts if d.status == DebtStatus.OPEN.value)
        summaries.append(
            GroupOutingSummaryResponse(
                id=exp.id,
                title=exp.title,
                description=exp.description,
                total_amount=_quantize(exp.total_amount),
                currency=exp.currency.strip(),
                expense_date=exp.expense_date,
                status=exp.status,
                created_by=exp.created_by,
                participant_count=len(exp.participants),
                debts_count=len(exp.debts),
                open_debts_count=open_debts,
                my_paid_amount=my_paid,
                my_share_amount=my_share,
                my_balance=_quantize(my_paid - my_share),
                created_at=exp.created_at,
            )
        )
    return summaries


def get_group_outing_detail(
    db: Session,
    *,
    current_user: Profile,
    expense_id: UUID,
) -> GroupOutingDetailResponse | None:
    linked_guest_ids = select(Guest.id).where(Guest.linked_user_id == current_user.id)
    my_expense_ids = select(ExpenseParticipant.expense_id).where(
        ExpenseParticipant.expense_id == expense_id,
        or_(
            ExpenseParticipant.user_id == current_user.id,
            ExpenseParticipant.guest_id.in_(linked_guest_ids),
        ),
    )

    exp = (
        db.execute(
            select(Expense)
            .where(
                Expense.id == expense_id,
                Expense.expense_type == ExpenseType.GROUP.value,
                Expense.id.in_(my_expense_ids),
            )
            .options(
                joinedload(Expense.participants).joinedload(ExpenseParticipant.user),
                joinedload(Expense.participants)
                .joinedload(ExpenseParticipant.guest)
                .joinedload(Guest.linked_user),
                joinedload(Expense.debts),
            )
        )
        .scalars()
        .unique()
        .one_or_none()
    )
    if exp is None:
        return None

    participant_by_id = {p.id: p for p in exp.participants}
    debt_ids = [d.id for d in exp.debts]

    payment_totals: dict[UUID, list[Decimal]] = {d_id: [ZERO, ZERO] for d_id in debt_ids}
    if debt_ids:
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
        for d_id, pay_status, total in rows:
            amount = _quantize(Decimal(total))
            if pay_status == PaymentStatus.CONFIRMED.value:
                payment_totals[d_id][0] = amount
            elif pay_status == PaymentStatus.PENDING.value:
                payment_totals[d_id][1] = amount

    has_blocking_payments = any(
        confirmed > ZERO or pending > ZERO for confirmed, pending in payment_totals.values()
    )
    is_creator_or_admin = (
        exp.created_by == current_user.id or current_user.role == UserRole.ADMIN.value
    )
    can_cancel = (
        is_creator_or_admin
        and exp.status == ExpenseStatus.POSTED.value
        and not has_blocking_payments
    )
    all_debts_settled = bool(exp.debts) and all(
        d.status == DebtStatus.SETTLED.value for d in exp.debts
    )
    can_edit = (
        is_creator_or_admin
        and exp.status != ExpenseStatus.CANCELLED.value
        and not all_debts_settled
    )

    participant_items: list[GroupParticipantBreakdown] = []
    for ep in sorted(exp.participants, key=lambda item: item.created_at):
        current_name, is_unlinked = _participant_current_name(ep)
        paid = _quantize(ep.paid_amount)
        share = _quantize(ep.share_amount)
        participant_items.append(
            GroupParticipantBreakdown(
                participant_id=ep.id,
                kind="user" if ep.user_id is not None else "guest",
                user_id=effective_user_id(ep),
                guest_id=ep.guest_id,
                display_name=ep.display_name_snapshot,
                current_display_name=current_name,
                is_guest_unlinked=is_unlinked,
                paid_amount=paid,
                share_amount=share,
                balance=_quantize(paid - share),
            )
        )

    debt_items: list[GroupOutingDebtItem] = []
    for d in sorted(exp.debts, key=lambda item: item.created_at):
        debtor_ep = participant_by_id[d.debtor_participant_id]
        creditor_ep = participant_by_id[d.creditor_participant_id]
        debtor_name, debtor_unlinked = _participant_current_name(debtor_ep)
        creditor_name, creditor_unlinked = _participant_current_name(creditor_ep)
        confirmed, pending = payment_totals.get(d.id, [ZERO, ZERO])
        original = _quantize(d.original_amount)
        remaining = ZERO if d.status == DebtStatus.CANCELLED.value else max(ZERO, _quantize(original - confirmed))

        debtor_uid = effective_user_id(debtor_ep)
        creditor_uid = effective_user_id(creditor_ep)
        my_direction: Literal["owed_to_me", "i_owe"] | None = None
        if creditor_uid == current_user.id:
            my_direction = "owed_to_me"
        elif debtor_uid == current_user.id:
            my_direction = "i_owe"

        debt_items.append(
            GroupOutingDebtItem(
                id=d.id,
                debtor_display_name=debtor_name,
                creditor_display_name=creditor_name,
                debtor_is_guest_unlinked=debtor_unlinked,
                creditor_is_guest_unlinked=creditor_unlinked,
                original_amount=original,
                confirmed_paid=confirmed,
                pending_amount=pending,
                remaining_amount=remaining,
                status=d.status,
                is_involving_me=my_direction is not None,
                my_direction=my_direction,
            )
        )

    return GroupOutingDetailResponse(
        id=exp.id,
        title=exp.title,
        description=exp.description,
        total_amount=_quantize(exp.total_amount),
        currency=exp.currency.strip(),
        expense_date=exp.expense_date,
        status=exp.status,
        created_by=exp.created_by,
        cancelled_at=exp.cancelled_at,
        can_cancel_expense=can_cancel,
        can_edit_expense=can_edit,
        participants=participant_items,
        debts=debt_items,
        created_at=exp.created_at,
    )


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

    amount = _quantize(payload.amount)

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


def update_expense_details(
    db: Session,
    *,
    current_user: Profile,
    expense_id: UUID,
    payload: UpdateExpenseRequest,
) -> Expense:
    expense = db.execute(
        select(Expense)
        .options(joinedload(Expense.participants), joinedload(Expense.debts))
        .where(Expense.id == expense_id)
    ).scalars().unique().one_or_none()
    if expense is None:
        raise ExpenseNotFoundError

    is_allowed = (
        expense.created_by == current_user.id or current_user.role == UserRole.ADMIN.value
    )
    if not is_allowed:
        raise ExpenseActionForbiddenError

    if expense.status == ExpenseStatus.CANCELLED.value:
        raise ExpenseAlreadyCancelledError

    if expense.debts and all(d.status == DebtStatus.SETTLED.value for d in expense.debts):
        raise ExpenseAlreadySettledError

    changed = False
    if (
        "title" in payload.model_fields_set
        and payload.title is not None
        and payload.title != expense.title
    ):
        expense.title = payload.title
        changed = True

    if "description" in payload.model_fields_set and payload.description != expense.description:
        expense.description = payload.description
        changed = True

    if (
        "expense_date" in payload.model_fields_set
        and payload.expense_date is not None
        and payload.expense_date != expense.expense_date
    ):
        expense.expense_date = payload.expense_date
        changed = True

    new_amount = (
        _quantize(payload.amount)
        if ("amount" in payload.model_fields_set and payload.amount is not None)
        else None
    )
    wants_amount_change = new_amount is not None and new_amount != _quantize(expense.total_amount)
    wants_payer_swap = bool(payload.swap_payer)

    if wants_amount_change or wants_payer_swap:
        if expense.expense_type != ExpenseType.INDIVIDUAL.value:
            raise ExpenseAmountEditForbiddenError(
                "El monto o pagador de una salida grupal no se puede editar directamente"
            )

        debt = db.execute(
            select(Debt).where(Debt.expense_id == expense.id).with_for_update()
        ).scalar_one_or_none()
        if debt is None or debt.status != DebtStatus.OPEN.value:
            raise ExpenseHasPaymentsError

        blocking_payment = db.execute(
            select(Payment.id).where(
                Payment.debt_id == debt.id,
                Payment.status.in_([PaymentStatus.PENDING.value, PaymentStatus.CONFIRMED.value]),
            )
        ).first()
        if blocking_payment is not None:
            raise ExpenseHasPaymentsError

        if wants_payer_swap:
            debt.debtor_participant_id, debt.creditor_participant_id = (
                debt.creditor_participant_id,
                debt.debtor_participant_id,
            )

        final_amount = new_amount if new_amount is not None else _quantize(expense.total_amount)
        expense.total_amount = final_amount
        debt.original_amount = final_amount
        debt.updated_at = datetime.now(UTC)

        for ep in expense.participants:
            if ep.id == debt.creditor_participant_id:
                ep.paid_amount = final_amount
                ep.share_amount = ZERO
            elif ep.id == debt.debtor_participant_id:
                ep.paid_amount = ZERO
                ep.share_amount = final_amount

        changed = True

    if changed:
        expense.updated_at = datetime.now(UTC)
        db.commit()
        db.refresh(expense)

    return expense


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
