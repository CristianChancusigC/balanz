"""Create account_offsets table and link payments.offset_id.

Revision ID: 0004_account_offsets
Revises: 0003_financial_core_tables
Create Date: 2026-12-08 19:08:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0004_account_offsets"
down_revision: str | Sequence[str] | None = "0003_financial_core_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "account_offsets",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("proposer_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("counterparty_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("counterparty_guest_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("total_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("currency", sa.CHAR(length=3), server_default=sa.text("'USD'"), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'pending'"), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("rejection_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("resolved_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("total_amount > 0", name="ck_account_offsets_total_amount_positive"),
        sa.CheckConstraint(
            "(counterparty_user_id IS NOT NULL AND counterparty_guest_id IS NULL) OR "
            "(counterparty_user_id IS NULL AND counterparty_guest_id IS NOT NULL)",
            name="ck_account_offsets_single_counterparty",
        ),
        sa.CheckConstraint(
            "counterparty_user_id IS NULL OR counterparty_user_id <> proposer_user_id",
            name="ck_account_offsets_distinct_users",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'confirmed', 'rejected', 'cancelled')",
            name="ck_account_offsets_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["proposer_user_id"],
            ["profiles.id"],
            name="fk_account_offsets_proposer_user_id_profiles",
        ),
        sa.ForeignKeyConstraint(
            ["counterparty_user_id"],
            ["profiles.id"],
            name="fk_account_offsets_counterparty_user_id_profiles",
        ),
        sa.ForeignKeyConstraint(
            ["counterparty_guest_id"],
            ["guests.id"],
            name="fk_account_offsets_counterparty_guest_id_guests",
        ),
        sa.ForeignKeyConstraint(
            ["resolved_by"],
            ["profiles.id"],
            name="fk_account_offsets_resolved_by_profiles",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_account_offsets"),
    )
    op.create_index("ix_account_offsets_proposer_user_id", "account_offsets", ["proposer_user_id"])
    op.create_index("ix_account_offsets_counterparty_user_id", "account_offsets", ["counterparty_user_id"])
    op.create_index("ix_account_offsets_counterparty_guest_id", "account_offsets", ["counterparty_guest_id"])
    op.create_index("ix_account_offsets_status", "account_offsets", ["status"])

    op.add_column(
        "payments",
        sa.Column("offset_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_payments_offset_id_account_offsets",
        "payments",
        "account_offsets",
        ["offset_id"],
        ["id"],
    )
    op.create_index("ix_payments_offset_id", "payments", ["offset_id"])

    op.drop_constraint("ck_payments_payment_method_valid", "payments", type_="check")
    op.create_check_constraint(
        "ck_payments_payment_method_valid",
        "payments",
        "payment_method IN ('cash', 'transfer', 'other', 'offset')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_payments_payment_method_valid", "payments", type_="check")
    op.create_check_constraint(
        "ck_payments_payment_method_valid",
        "payments",
        "payment_method IN ('cash', 'transfer', 'other')",
    )

    op.drop_index("ix_payments_offset_id", table_name="payments")
    op.drop_constraint("fk_payments_offset_id_account_offsets", "payments", type_="foreignkey")
    op.drop_column("payments", "offset_id")

    op.drop_index("ix_account_offsets_status", table_name="account_offsets")
    op.drop_index("ix_account_offsets_counterparty_guest_id", table_name="account_offsets")
    op.drop_index("ix_account_offsets_counterparty_user_id", table_name="account_offsets")
    op.drop_index("ix_account_offsets_proposer_user_id", table_name="account_offsets")
    op.drop_table("account_offsets")
