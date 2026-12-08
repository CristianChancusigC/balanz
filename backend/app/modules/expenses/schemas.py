from datetime import date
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
