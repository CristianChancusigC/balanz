from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class RecurringParticipantTemplate(BaseModel):
    kind: Literal["user", "guest"]
    id: UUID
    paid_amount: str = "0.00"
    share_amount: str | None = None
    share_percentage: str | None = None


class RecurringTemplateData(BaseModel):
    # Individual fields
    amount: Decimal | None = None
    counterparty_type: Literal["user", "guest"] | None = None
    counterparty_id: UUID | None = None
    payer: Literal["me", "counterparty"] | None = None

    # Group fields
    total_bill: Decimal | None = None
    payment_mode: Literal["single", "multiple"] | None = None
    single_payer_kind: Literal["user", "guest"] | None = None
    single_payer_id: UUID | None = None
    split_mode: Literal["equal", "custom", "percentage"] | None = None
    participants: list[RecurringParticipantTemplate] | None = None


class CreateRecurringTemplateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    expense_type: Literal["individual", "group"]
    currency: str = Field(default="USD", min_length=3, max_length=3)
    frequency: Literal["weekly", "biweekly", "monthly", "custom"] = "monthly"
    next_due_date: date | None = None
    template_data: RecurringTemplateData

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El concepto es obligatorio")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("currency")
    @classmethod
    def clean_currency(cls, value: str) -> str:
        return value.strip().upper()


class UpdateRecurringTemplateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    frequency: Literal["weekly", "biweekly", "monthly", "custom"] | None = None
    next_due_date: date | None = None
    is_active: bool | None = None
    template_data: RecurringTemplateData | None = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El concepto no puede estar vacío")
        return cleaned


class RecurringTemplateResponse(BaseModel):
    id: UUID
    title: str
    description: str | None
    expense_type: Literal["individual", "group"]
    currency: str
    frequency: Literal["weekly", "biweekly", "monthly", "custom"]
    next_due_date: date | None
    is_active: bool
    template_data: dict[str, Any]
    last_used_at: datetime | None
    created_at: datetime
    updated_at: datetime


class RecurringTemplateListResponse(BaseModel):
    items: list[RecurringTemplateResponse]
    total: int
