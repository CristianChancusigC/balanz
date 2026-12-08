from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class CounterpartySummary(BaseModel):
    participant_id: UUID
    kind: Literal["user", "guest"]
    user_id: UUID | None
    guest_id: UUID | None
    display_name: str
    current_display_name: str
    is_guest_unlinked: bool


class PaymentSummaryResponse(BaseModel):
    id: UUID
    amount: Decimal
    payment_method: str
    note: str | None
    status: str
    submitted_by: UUID
    submitted_by_name: str | None = None
    created_at: datetime
    confirmed_by: UUID | None
    confirmed_by_name: str | None = None
    confirmed_at: datetime | None
    rejection_note: str | None


class DebtItemResponse(BaseModel):
    id: UUID
    expense_id: UUID
    expense_title: str
    expense_type: str
    expense_date: date
    currency: str
    direction: Literal["owed_to_me", "i_owe"]
    counterparty: CounterpartySummary
    original_amount: Decimal
    confirmed_paid: Decimal
    pending_amount: Decimal
    remaining_amount: Decimal
    status: str
    can_cancel_expense: bool
    created_at: datetime
    settled_at: datetime | None


class DebtDetailResponse(DebtItemResponse):
    expense_description: str | None
    created_by: UUID
    cancelled_at: datetime | None
    available_to_propose: Decimal
    can_submit_payment: bool
    is_guest_external_payment_mode: bool
    payments: list[PaymentSummaryResponse]


class DebtListResponse(BaseModel):
    items: list[DebtItemResponse]
    total: int


class DashboardResponse(BaseModel):
    currency: str
    owed_to_me_total: Decimal
    i_owe_total: Decimal
    net_balance: Decimal
    pending_confirmations_count: int
    open_debts_count: int
    recent_debts: list[DebtItemResponse]


class HistoryItemResponse(BaseModel):
    event_type: Literal["debt", "payment"]
    debt_id: UUID
    expense_id: UUID
    payment_id: UUID | None = None
    expense_type: str
    title: str
    event_date: date
    currency: str
    direction: Literal["owed_to_me", "i_owe"]
    counterparty: CounterpartySummary
    original_amount: Decimal
    confirmed_paid: Decimal
    pending_amount: Decimal
    remaining_amount: Decimal
    payment_method: str | None = None
    note: str | None = None
    rejection_note: str | None = None
    status: str
    created_at: datetime


class HistoryListResponse(BaseModel):
    items: list[HistoryItemResponse]
    total: int
