from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from sqlalchemy import CHAR, CheckConstraint, DateTime, ForeignKey, Index, Numeric, Text, func, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.modules.guests.models import Guest
    from app.modules.payments.models import Payment
    from app.modules.users.models import Profile


class OffsetStatus(StrEnum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


class AccountOffset(Base):
    __tablename__ = "account_offsets"
    __table_args__ = (
        CheckConstraint("total_amount > 0", name="total_amount_positive"),
        CheckConstraint(
            "(counterparty_user_id IS NOT NULL AND counterparty_guest_id IS NULL) OR "
            "(counterparty_user_id IS NULL AND counterparty_guest_id IS NOT NULL)",
            name="single_counterparty",
        ),
        CheckConstraint(
            "counterparty_user_id IS NULL OR counterparty_user_id <> proposer_user_id",
            name="distinct_users",
        ),
        CheckConstraint(
            "status IN ('pending', 'confirmed', 'rejected', 'cancelled')",
            name="status_valid",
        ),
        Index("ix_account_offsets_proposer_user_id", "proposer_user_id"),
        Index("ix_account_offsets_counterparty_user_id", "counterparty_user_id"),
        Index("ix_account_offsets_counterparty_guest_id", "counterparty_guest_id"),
        Index("ix_account_offsets_status", "status"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    proposer_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("profiles.id"),
        nullable=False,
    )
    counterparty_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("profiles.id"),
        nullable=True,
    )
    counterparty_guest_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("guests.id"),
        nullable=True,
    )
    total_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        CHAR(3),
        nullable=False,
        default="USD",
        server_default=text("'USD'"),
    )
    status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default=OffsetStatus.PENDING.value,
        server_default=text("'pending'"),
    )
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    resolved_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("profiles.id"),
        nullable=True,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    proposer: Mapped["Profile"] = relationship(foreign_keys=[proposer_user_id])
    counterparty_user: Mapped["Profile | None"] = relationship(foreign_keys=[counterparty_user_id])
    counterparty_guest: Mapped["Guest | None"] = relationship(foreign_keys=[counterparty_guest_id])
    resolver: Mapped["Profile | None"] = relationship(foreign_keys=[resolved_by])
    payments: Mapped[list["Payment"]] = relationship(back_populates="offset")
