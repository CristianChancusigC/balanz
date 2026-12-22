from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class OffsetCandidateDebt(BaseModel):
    debt_id: UUID
    expense_id: UUID
    expense_title: str
    expense_date: date
    original_amount: Decimal
    remaining_amount: Decimal
    available_amount: Decimal


class OffsetCandidateSummary(BaseModel):
    counterparty_kind: Literal["user", "guest"]
    counterparty_id: UUID
    display_name: str
    is_guest_unlinked: bool
    currency: str
    owed_to_me_available: Decimal
    i_owe_available: Decimal
    max_offset_amount: Decimal
    owed_to_me_debts: list[OffsetCandidateDebt]
    i_owe_debts: list[OffsetCandidateDebt]


class OffsetCandidateListResponse(BaseModel):
    items: list[OffsetCandidateSummary]
    total: int


class OffsetPreviewRequest(BaseModel):
    counterparty_kind: Literal["user", "guest"]
    counterparty_id: UUID
    owed_to_me_debt_ids: list[UUID] | None = None
    i_owe_debt_ids: list[UUID] | None = None


class CreateOffsetRequest(OffsetPreviewRequest):
    note: str | None = Field(default=None, max_length=300)

    @field_validator("note")
    @classmethod
    def normalize_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class RejectOffsetRequest(BaseModel):
    rejection_note: str | None = Field(default=None, max_length=300)

    @field_validator("rejection_note")
    @classmethod
    def normalize_rejection_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class OffsetDebtAllocation(BaseModel):
    debt_id: UUID
    expense_id: UUID
    expense_title: str
    expense_date: date
    remaining_before: Decimal
    offset_amount: Decimal
    remaining_after: Decimal
    will_settle: bool


class OffsetBalancePair(BaseModel):
    owed_to_me: Decimal
    i_owe: Decimal


class OffsetPreviewResponse(BaseModel):
    counterparty_kind: Literal["user", "guest"]
    counterparty_id: UUID
    counterparty_display_name: str
    is_guest_unlinked: bool
    requires_confirmation: bool
    currency: str
    offset_amount: Decimal
    owed_to_me_allocations: list[OffsetDebtAllocation]
    i_owe_allocations: list[OffsetDebtAllocation]
    summary_before: OffsetBalancePair
    summary_after: OffsetBalancePair


class OffsetPaymentItem(BaseModel):
    payment_id: UUID
    debt_id: UUID
    expense_id: UUID
    expense_title: str
    expense_date: date
    direction: Literal["owed_to_me", "i_owe"]
    amount: Decimal
    debt_original_amount: Decimal
    debt_remaining_amount: Decimal
    debt_status: str
    note: str | None


class OffsetDetailResponse(BaseModel):
    id: UUID
    status: Literal["pending", "confirmed", "rejected", "cancelled"]
    currency: str
    total_amount: Decimal
    proposer_user_id: UUID
    proposer_name: str
    counterparty_display_name: str
    is_guest_unlinked: bool
    is_proposer: bool
    can_confirm: bool
    can_reject: bool
    can_cancel: bool
    note: str | None
    rejection_note: str | None
    created_at: datetime
    resolved_at: datetime | None
    owed_to_me_items: list[OffsetPaymentItem]
    i_owe_items: list[OffsetPaymentItem]
    summary_before: OffsetBalancePair | None = None
    summary_after: OffsetBalancePair | None = None


class OffsetListResponse(BaseModel):
    items: list[OffsetDetailResponse]
    total: int
