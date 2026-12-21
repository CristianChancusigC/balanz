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
    offset_id: UUID | None = None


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
    can_edit_expense: bool = False
    can_edit_amount: bool = False
    available_to_propose: Decimal
    can_submit_payment: bool
    is_guest_external_payment_mode: bool
    payments: list[PaymentSummaryResponse]


class DebtListResponse(BaseModel):
    items: list[DebtItemResponse]
    total: int


class PersonBalanceSummary(BaseModel):
    person_key: str
    display_name: str
    is_guest_unlinked: bool
    owed_to_me: Decimal
    i_owe: Decimal
    net_balance: Decimal
    open_debts_count: int


class DashboardResponse(BaseModel):
    currency: str
    owed_to_me_total: Decimal
    i_owe_total: Decimal
    net_balance: Decimal
    pending_confirmations_count: int
    pending_offsets_count: int = 0
    open_debts_count: int
    recent_debts: list[DebtItemResponse]
    people_balances: list[PersonBalanceSummary] = []


class MonthlySpendingItem(BaseModel):
    month: str
    personal_share: Decimal
    paid_amount: Decimal
    expenses_count: int


class TopCounterpartyItem(BaseModel):
    person_key: str
    display_name: str
    is_guest_unlinked: bool
    interactions_count: int
    open_owed_to_me: Decimal
    open_i_owe: Decimal


class PersonalStatsResponse(BaseModel):
    currency: str
    date_from: date | None
    date_to: date | None
    owed_to_me_total: Decimal
    i_owe_total: Decimal
    net_balance: Decimal
    confirmed_payments_received: Decimal
    confirmed_payments_sent: Decimal
    confirmed_payments_total: Decimal
    pending_payments_count: int
    total_paid_amount: Decimal
    total_personal_share: Decimal
    group_outings_count: int
    individual_expenses_count: int
    monthly_spending: list[MonthlySpendingItem]
    top_counterparties: list[TopCounterpartyItem]
    people_balances: list[PersonBalanceSummary]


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
    page: int = 1
    page_size: int = 20
    total_pages: int = 1
    has_next: bool = False
    has_prev: bool = False
