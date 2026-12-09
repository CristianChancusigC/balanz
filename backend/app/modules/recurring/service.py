import calendar
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.recurring.models import RecurringFrequency, RecurringTemplate
from app.modules.recurring.schemas import (
    CreateRecurringTemplateRequest,
    RecurringTemplateData,
    RecurringTemplateResponse,
    UpdateRecurringTemplateRequest,
)
from app.modules.users.models import Profile


class RecurringValidationError(Exception):
    pass


class RecurringNotFoundError(Exception):
    pass


def _validate_template_data(expense_type: str, data: RecurringTemplateData) -> dict:
    if expense_type == "individual":
        if data.amount is None or data.amount <= Decimal(0):
            raise RecurringValidationError("Ingresa un monto positivo para la plantilla individual")
        if data.counterparty_type not in ("user", "guest") or data.counterparty_id is None:
            raise RecurringValidationError("Selecciona la persona con la que compartes el gasto")
        payer = data.payer or "me"
        return {
            "amount": f"{data.amount.quantize(Decimal('0.01')):.2f}",
            "counterparty_type": data.counterparty_type,
            "counterparty_id": str(data.counterparty_id),
            "payer": payer,
        }

    # group template
    if not data.participants or len(data.participants) < 2:
        raise RecurringValidationError("Una plantilla grupal requiere al menos 2 participantes")
    total_bill = data.total_bill
    if total_bill is not None and total_bill <= Decimal(0):
        raise RecurringValidationError("El total de la factura debe ser mayor que cero")

    return {
        "total_bill": (
            f"{total_bill.quantize(Decimal('0.01')):.2f}" if total_bill is not None else None
        ),
        "payment_mode": data.payment_mode or "single",
        "single_payer_kind": data.single_payer_kind,
        "single_payer_id": str(data.single_payer_id) if data.single_payer_id else None,
        "split_mode": data.split_mode or "equal",
        "participants": [
            {
                "kind": p.kind,
                "id": str(p.id),
                "paid_amount": p.paid_amount,
                "share_amount": p.share_amount,
                "share_percentage": p.share_percentage,
            }
            for p in data.participants
        ],
    }


def _advance_due_date(current: date | None, frequency: str) -> date | None:
    if current is None:
        return None
    if frequency == RecurringFrequency.WEEKLY.value:
        return current + timedelta(days=7)
    if frequency == RecurringFrequency.BIWEEKLY.value:
        return current + timedelta(days=14)
    if frequency == RecurringFrequency.MONTHLY.value:
        year = current.year + (1 if current.month == 12 else 0)
        month = 1 if current.month == 12 else current.month + 1
        max_day = calendar.monthrange(year, month)[1]
        return date(year, month, min(current.day, max_day))
    return current


def _to_response(template: RecurringTemplate) -> RecurringTemplateResponse:
    return RecurringTemplateResponse(
        id=template.id,
        title=template.title,
        description=template.description,
        expense_type=template.expense_type,  # type: ignore[arg-type]
        currency=template.currency.strip(),
        frequency=template.frequency,  # type: ignore[arg-type]
        next_due_date=template.next_due_date,
        is_active=template.is_active,
        template_data=template.template_data,
        last_used_at=template.last_used_at,
        created_at=template.created_at,
        updated_at=template.updated_at,
    )


def list_recurring_templates(
    db: Session,
    *,
    current_user: Profile,
    include_inactive: bool = True,
) -> list[RecurringTemplateResponse]:
    stmt = select(RecurringTemplate).where(RecurringTemplate.created_by == current_user.id)
    if not include_inactive:
        stmt = stmt.where(RecurringTemplate.is_active.is_(True))
    stmt = stmt.order_by(
        RecurringTemplate.is_active.desc(),
        RecurringTemplate.next_due_date.asc().nulls_last(),
        RecurringTemplate.created_at.desc(),
    )
    rows = list(db.execute(stmt).scalars().all())
    return [_to_response(r) for r in rows]


def get_recurring_template(
    db: Session,
    *,
    current_user: Profile,
    template_id: UUID,
) -> RecurringTemplateResponse | None:
    row = db.execute(
        select(RecurringTemplate).where(
            RecurringTemplate.id == template_id,
            RecurringTemplate.created_by == current_user.id,
        )
    ).scalar_one_or_none()
    return _to_response(row) if row is not None else None


def create_recurring_template(
    db: Session,
    *,
    current_user: Profile,
    payload: CreateRecurringTemplateRequest,
) -> RecurringTemplateResponse:
    serialized_data = _validate_template_data(payload.expense_type, payload.template_data)
    template = RecurringTemplate(
        created_by=current_user.id,
        title=payload.title,
        description=payload.description,
        expense_type=payload.expense_type,
        currency=payload.currency,
        frequency=payload.frequency,
        next_due_date=payload.next_due_date,
        is_active=True,
        template_data=serialized_data,
    )
    db.add(template)
    db.commit()
    db.refresh(template)
    return _to_response(template)


def update_recurring_template(
    db: Session,
    *,
    current_user: Profile,
    template_id: UUID,
    payload: UpdateRecurringTemplateRequest,
) -> RecurringTemplateResponse:
    template = db.execute(
        select(RecurringTemplate).where(
            RecurringTemplate.id == template_id,
            RecurringTemplate.created_by == current_user.id,
        )
    ).scalar_one_or_none()
    if template is None:
        raise RecurringNotFoundError("Plantilla no encontrada")

    if payload.title is not None:
        template.title = payload.title
    if "description" in payload.model_fields_set:
        template.description = payload.description.strip() if payload.description else None
    if payload.frequency is not None:
        template.frequency = payload.frequency
    if "next_due_date" in payload.model_fields_set:
        template.next_due_date = payload.next_due_date
    if payload.is_active is not None:
        template.is_active = payload.is_active
    if payload.template_data is not None:
        template.template_data = _validate_template_data(template.expense_type, payload.template_data)

    template.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(template)
    return _to_response(template)


def delete_recurring_template(
    db: Session,
    *,
    current_user: Profile,
    template_id: UUID,
) -> None:
    template = db.execute(
        select(RecurringTemplate).where(
            RecurringTemplate.id == template_id,
            RecurringTemplate.created_by == current_user.id,
        )
    ).scalar_one_or_none()
    if template is None:
        raise RecurringNotFoundError("Plantilla no encontrada")

    db.delete(template)
    db.commit()


def mark_recurring_template_used(
    db: Session,
    *,
    current_user: Profile,
    template_id: UUID,
) -> RecurringTemplateResponse:
    template = db.execute(
        select(RecurringTemplate).where(
            RecurringTemplate.id == template_id,
            RecurringTemplate.created_by == current_user.id,
        )
    ).scalar_one_or_none()
    if template is None:
        raise RecurringNotFoundError("Plantilla no encontrada")

    now = datetime.now(UTC)
    template.last_used_at = now
    base_date = template.next_due_date or now.date()
    template.next_due_date = _advance_due_date(base_date, template.frequency)
    template.updated_at = now

    db.commit()
    db.refresh(template)
    return _to_response(template)
