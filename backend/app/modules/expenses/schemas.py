from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.modules.debts.schemas import DebtItemResponse


class CreateIndividualExpenseRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    amount: Decimal = Field(gt=Decimal(0), le=Decimal("9999999999.99"), decimal_places=2)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    expense_date: date
    counterparty_type: Literal["user", "guest"]
    counterparty_id: UUID
    payer: Literal["me", "counterparty"]

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El concepto del gasto no puede estar vacío")
        return cleaned

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise ValueError("La moneda debe ser un código ISO de 3 letras (ej. USD)")
        return cleaned


class ExpenseMutationResponse(BaseModel):
    expense_id: UUID
    status: str
    debt: DebtItemResponse


class UpdateExpenseRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    amount: Decimal | None = Field(
        default=None,
        gt=Decimal(0),
        le=Decimal("9999999999.99"),
        decimal_places=2,
    )
    expense_date: date | None = None
    swap_payer: bool = False

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El concepto del gasto no puede estar vacío")
        return cleaned

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UpdateExpenseResponse(BaseModel):
    id: UUID
    title: str
    description: str | None
    total_amount: Decimal
    expense_date: date
    updated_at: datetime


class GroupParticipantInput(BaseModel):
    kind: Literal["user", "guest"]
    id: UUID
    paid_amount: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal(0),
        le=Decimal("9999999999.99"),
        decimal_places=2,
    )
    share_amount: Decimal | None = Field(
        default=None,
        ge=Decimal(0),
        le=Decimal("9999999999.99"),
        decimal_places=2,
    )
    share_percentage: Decimal | None = Field(
        default=None,
        ge=Decimal(0),
        le=Decimal(100),
        decimal_places=2,
    )


class CreateGroupExpenseRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    expense_date: date
    split_mode: Literal["equal", "custom", "percentage"]
    participants: list[GroupParticipantInput] = Field(min_length=2, max_length=50)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El nombre de la salida no puede estar vacío")
        return cleaned

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise ValueError("La moneda debe ser un código ISO de 3 letras (ej. USD)")
        return cleaned


class GroupParticipantBreakdown(BaseModel):
    participant_id: UUID | None = None
    kind: Literal["user", "guest"]
    user_id: UUID | None
    guest_id: UUID | None
    display_name: str
    current_display_name: str
    is_guest_unlinked: bool
    paid_amount: Decimal
    share_amount: Decimal
    balance: Decimal


class GroupTransferPreview(BaseModel):
    debtor_display_name: str
    creditor_display_name: str
    debtor_kind: Literal["user", "guest"]
    creditor_kind: Literal["user", "guest"]
    amount: Decimal


class GroupExpensePreviewResponse(BaseModel):
    total_amount: Decimal
    currency: str
    split_mode: str
    participants: list[GroupParticipantBreakdown]
    transfers: list[GroupTransferPreview]


class GroupOutingDebtItem(BaseModel):
    id: UUID
    debtor_display_name: str
    creditor_display_name: str
    debtor_is_guest_unlinked: bool
    creditor_is_guest_unlinked: bool
    original_amount: Decimal
    confirmed_paid: Decimal
    pending_amount: Decimal
    remaining_amount: Decimal
    status: str
    is_involving_me: bool
    my_direction: Literal["owed_to_me", "i_owe"] | None = None


class GroupOutingSummaryResponse(BaseModel):
    id: UUID
    title: str
    description: str | None
    total_amount: Decimal
    currency: str
    expense_date: date
    status: str
    created_by: UUID
    participant_count: int
    debts_count: int
    open_debts_count: int
    my_paid_amount: Decimal
    my_share_amount: Decimal
    my_balance: Decimal
    created_at: datetime


class GroupOutingListResponse(BaseModel):
    items: list[GroupOutingSummaryResponse]
    total: int


class GroupOutingDetailResponse(BaseModel):
    id: UUID
    title: str
    description: str | None
    total_amount: Decimal
    currency: str
    expense_date: date
    status: str
    created_by: UUID
    cancelled_at: datetime | None
    can_cancel_expense: bool
    can_edit_expense: bool = False
    participants: list[GroupParticipantBreakdown]
    debts: list[GroupOutingDebtItem]
    created_at: datetime
