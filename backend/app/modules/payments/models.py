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
    from app.modules.debts.models import Debt
    from app.modules.offsets.models import AccountOffset
    from app.modules.users.models import Profile


class PaymentMethod(StrEnum):
    CASH = "cash"
    TRANSFER = "transfer"
    OTHER = "other"
    OFFSET = "offset"


class PaymentStatus(StrEnum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"


class Payment(Base):
    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint(
            "payment_method IN ('cash', 'transfer', 'other', 'offset')",
            name="payment_method_valid",
        ),
        CheckConstraint(
            "status IN ('pending', 'confirmed', 'rejected')",
            name="status_valid",
        ),
        Index("ix_payments_debt_id", "debt_id"),
        Index("ix_payments_status", "status"),
        Index("ix_payments_submitted_by", "submitted_by"),
        Index("ix_payments_debt_id_status", "debt_id", "status"),
        Index("ix_payments_offset_id", "offset_id"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    debt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("debts.id"),
        nullable=False,
    )
    submitted_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("profiles.id"),
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    payment_method: Mapped[str] = mapped_column(Text, nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default=PaymentStatus.PENDING.value,
        server_default=text("'pending'"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    confirmed_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("profiles.id"),
        nullable=True,
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    rejection_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    offset_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("account_offsets.id"),
        nullable=True,
    )

    debt: Mapped["Debt"] = relationship(back_populates="payments")
    submitter: Mapped["Profile"] = relationship(foreign_keys=[submitted_by])
    confirmer: Mapped["Profile | None"] = relationship(foreign_keys=[confirmed_by])
    offset: Mapped["AccountOffset | None"] = relationship(back_populates="payments")
