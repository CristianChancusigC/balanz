from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.modules.debts.models import Debt
    from app.modules.guests.models import Guest
    from app.modules.users.models import Profile


class ExpenseType(StrEnum):
    INDIVIDUAL = "individual"
    GROUP = "group"


class ExpenseStatus(StrEnum):
    DRAFT = "draft"
    POSTED = "posted"
    CANCELLED = "cancelled"


class Expense(Base):
    __tablename__ = "expenses"
    __table_args__ = (
        CheckConstraint("expense_type IN ('individual', 'group')", name="expense_type_valid"),
        CheckConstraint("btrim(title) <> ''", name="title_not_blank"),
        CheckConstraint("total_amount > 0", name="total_amount_positive"),
        CheckConstraint(
            "currency = upper(btrim(currency)) AND char_length(btrim(currency)) = 3",
            name="currency_iso3",
        ),
        CheckConstraint("status IN ('draft', 'posted', 'cancelled')", name="status_valid"),
        Index("ix_expenses_created_by", "created_by"),
        Index("ix_expenses_expense_date", "expense_date"),
        Index("ix_expenses_status", "status"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    created_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("profiles.id"),
        nullable=False,
    )
    expense_type: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        CHAR(3),
        nullable=False,
        default="USD",
        server_default=text("'USD'"),
    )
    expense_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default=ExpenseStatus.POSTED.value,
        server_default=text("'posted'"),
    )
    cancelled_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("profiles.id"),
        nullable=True,
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    creator: Mapped["Profile"] = relationship(foreign_keys=[created_by])
    participants: Mapped[list["ExpenseParticipant"]] = relationship(
        back_populates="expense",
        cascade="all, delete-orphan",
    )
    debts: Mapped[list["Debt"]] = relationship(
        back_populates="expense",
        cascade="all, delete-orphan",
    )


class ExpenseParticipant(Base):
    __tablename__ = "expense_participants"
    __table_args__ = (
        CheckConstraint(
            "(user_id IS NOT NULL AND guest_id IS NULL) OR (user_id IS NULL AND guest_id IS NOT NULL)",
            name="exactly_one_identity",
        ),
        CheckConstraint("btrim(display_name_snapshot) <> ''", name="display_name_snapshot_not_blank"),
        CheckConstraint("paid_amount >= 0", name="paid_amount_non_negative"),
        CheckConstraint("share_amount >= 0", name="share_amount_non_negative"),
        Index("ix_expense_participants_expense_id", "expense_id"),
        Index("ix_expense_participants_user_id", "user_id"),
        Index("ix_expense_participants_guest_id", "guest_id"),
        Index(
            "uq_expense_participants_expense_user",
            "expense_id",
            "user_id",
            unique=True,
            postgresql_where=text("user_id IS NOT NULL"),
        ),
        Index(
            "uq_expense_participants_expense_guest",
            "expense_id",
            "guest_id",
            unique=True,
            postgresql_where=text("guest_id IS NOT NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    expense_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("expenses.id"),
        nullable=False,
    )
    user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("profiles.id"),
        nullable=True,
    )
    guest_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("guests.id"),
        nullable=True,
    )
    display_name_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    paid_amount: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        nullable=False,
        default=Decimal("0.00"),
        server_default=text("0"),
    )
    share_amount: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        nullable=False,
        default=Decimal("0.00"),
        server_default=text("0"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    expense: Mapped["Expense"] = relationship(back_populates="participants")
    user: Mapped["Profile | None"] = relationship(foreign_keys=[user_id])
    guest: Mapped["Guest | None"] = relationship(foreign_keys=[guest_id])
