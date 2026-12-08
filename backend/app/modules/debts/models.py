from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, Text, func, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.modules.expenses.models import Expense, ExpenseParticipant
    from app.modules.payments.models import Payment


class DebtStatus(StrEnum):
    OPEN = "open"
    SETTLED = "settled"
    CANCELLED = "cancelled"


class Debt(Base):
    __tablename__ = "debts"
    __table_args__ = (
        CheckConstraint(
            "debtor_participant_id <> creditor_participant_id",
            name="distinct_participants",
        ),
        CheckConstraint("original_amount > 0", name="original_amount_positive"),
        CheckConstraint("status IN ('open', 'settled', 'cancelled')", name="status_valid"),
        Index("ix_debts_expense_id", "expense_id"),
        Index("ix_debts_debtor_participant_id", "debtor_participant_id"),
        Index("ix_debts_creditor_participant_id", "creditor_participant_id"),
        Index("ix_debts_status", "status"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    expense_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("expenses.id"),
        nullable=False,
    )
    debtor_participant_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("expense_participants.id"),
        nullable=False,
    )
    creditor_participant_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("expense_participants.id"),
        nullable=False,
    )
    original_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default=DebtStatus.OPEN.value,
        server_default=text("'open'"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    settled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    expense: Mapped["Expense"] = relationship(back_populates="debts")
    debtor_participant: Mapped["ExpenseParticipant"] = relationship(
        foreign_keys=[debtor_participant_id]
    )
    creditor_participant: Mapped["ExpenseParticipant"] = relationship(
        foreign_keys=[creditor_participant_id]
    )
    payments: Mapped[list["Payment"]] = relationship(back_populates="debt")
