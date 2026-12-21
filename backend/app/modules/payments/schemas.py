from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.modules.debts.schemas import DebtDetailResponse, PaymentSummaryResponse
from app.modules.payments.models import PaymentMethod


class CreatePaymentRequest(BaseModel):
    amount: Decimal = Field(gt=Decimal(0), le=Decimal("9999999999.99"), decimal_places=2)
    payment_method: PaymentMethod
    note: str | None = Field(default=None, max_length=300)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class CreateBulkPaymentRequest(BaseModel):
    counterparty_kind: Literal["user", "guest"]
    counterparty_id: UUID
    direction: Literal["i_owe", "owed_to_me"] = "i_owe"
    payment_method: Literal["cash", "transfer", "other"] = "transfer"
    amount: Decimal | None = Field(
        default=None,
        gt=Decimal(0),
        le=Decimal("9999999999.99"),
        decimal_places=2,
    )
    note: str | None = Field(default=None, max_length=300)
    debt_ids: list[UUID] | None = Field(default=None, max_length=100)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class BulkPaymentAllocatedItem(BaseModel):
    debt_id: UUID
    expense_title: str
    payment_id: UUID
    amount: Decimal
    debt_status: str


class BulkPaymentResponse(BaseModel):
    total_amount: Decimal
    currency: str
    payments_count: int
    settled_debts_count: int
    status: str
    items: list[BulkPaymentAllocatedItem]


class BulkConfirmPaymentsRequest(BaseModel):
    payment_ids: list[UUID] = Field(min_length=1, max_length=100)


class BulkConfirmPaymentsResponse(BaseModel):
    confirmed_count: int
    settled_debts_count: int
    total_amount: Decimal
    currency: str


class RejectPaymentRequest(BaseModel):
    rejection_note: str | None = Field(default=None, max_length=300)

    @field_validator("rejection_note")
    @classmethod
    def clean_rejection_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class PaymentMutationResponse(BaseModel):
    payment: PaymentSummaryResponse
    debt: DebtDetailResponse


class PendingConfirmationItem(BaseModel):
    payment_id: UUID
    debt_id: UUID
    expense_id: UUID
    expense_title: str
    currency: str
    amount: Decimal
    payment_method: str
    note: str | None
    submitted_by: UUID
    submitted_by_name: str
    debtor_name: str
    debt_original_amount: Decimal
    debt_remaining_amount: Decimal
    created_at: datetime


class PendingConfirmationListResponse(BaseModel):
    items: list[PendingConfirmationItem]
    total: int
