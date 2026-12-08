"""Create core financial tables: guests, expenses, expense_participants, debts, payments.

Revision ID: 0003_financial_core_tables
Revises: 0002_profiles_and_sessions
Create Date: 2026-12-08 14:55:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0003_financial_core_tables"
down_revision: str | Sequence[str] | None = "0002_profiles_and_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "guests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("display_name", sa.Text(), nullable=False),
        sa.Column("linked_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("linked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("btrim(display_name) <> ''", name="ck_guests_display_name_not_blank"),
        sa.ForeignKeyConstraint(["created_by"], ["profiles.id"], name="fk_guests_created_by_profiles"),
        sa.ForeignKeyConstraint(
            ["linked_user_id"],
            ["profiles.id"],
            name="fk_guests_linked_user_id_profiles",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_guests"),
    )
    op.create_index("ix_guests_created_by", "guests", ["created_by"], unique=False)
    op.create_index(
        "uq_guests_linked_user_id",
        "guests",
        ["linked_user_id"],
        unique=True,
        postgresql_where=sa.text("linked_user_id IS NOT NULL"),
    )

    op.create_table(
        "expenses",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("expense_type", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("total_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("currency", sa.CHAR(length=3), server_default=sa.text("'USD'"), nullable=False),
        sa.Column("expense_date", sa.Date(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'posted'"), nullable=False),
        sa.Column("cancelled_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "expense_type IN ('individual', 'group')",
            name="ck_expenses_expense_type_valid",
        ),
        sa.CheckConstraint("btrim(title) <> ''", name="ck_expenses_title_not_blank"),
        sa.CheckConstraint("total_amount > 0", name="ck_expenses_total_amount_positive"),
        sa.CheckConstraint(
            "currency = upper(btrim(currency)) AND char_length(btrim(currency)) = 3",
            name="ck_expenses_currency_iso3",
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'posted', 'cancelled')",
            name="ck_expenses_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["cancelled_by"],
            ["profiles.id"],
            name="fk_expenses_cancelled_by_profiles",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["profiles.id"],
            name="fk_expenses_created_by_profiles",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_expenses"),
    )
    op.create_index("ix_expenses_created_by", "expenses", ["created_by"], unique=False)
    op.create_index("ix_expenses_expense_date", "expenses", ["expense_date"], unique=False)
    op.create_index("ix_expenses_status", "expenses", ["status"], unique=False)

    op.create_table(
        "expense_participants",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("expense_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("guest_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("display_name_snapshot", sa.Text(), nullable=False),
        sa.Column(
            "paid_amount",
            sa.Numeric(precision=12, scale=2),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "share_amount",
            sa.Numeric(precision=12, scale=2),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(user_id IS NOT NULL AND guest_id IS NULL) OR (user_id IS NULL AND guest_id IS NOT NULL)",
            name="ck_expense_participants_exactly_one_identity",
        ),
        sa.CheckConstraint(
            "btrim(display_name_snapshot) <> ''",
            name="ck_expense_participants_display_name_snapshot_not_blank",
        ),
        sa.CheckConstraint(
            "paid_amount >= 0",
            name="ck_expense_participants_paid_amount_non_negative",
        ),
        sa.CheckConstraint(
            "share_amount >= 0",
            name="ck_expense_participants_share_amount_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["expense_id"],
            ["expenses.id"],
            name="fk_expense_participants_expense_id_expenses",
        ),
        sa.ForeignKeyConstraint(
            ["guest_id"],
            ["guests.id"],
            name="fk_expense_participants_guest_id_guests",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["profiles.id"],
            name="fk_expense_participants_user_id_profiles",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_expense_participants"),
    )
    op.create_index(
        "ix_expense_participants_expense_id",
        "expense_participants",
        ["expense_id"],
        unique=False,
    )
    op.create_index(
        "ix_expense_participants_guest_id",
        "expense_participants",
        ["guest_id"],
        unique=False,
    )
    op.create_index(
        "ix_expense_participants_user_id",
        "expense_participants",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "uq_expense_participants_expense_guest",
        "expense_participants",
        ["expense_id", "guest_id"],
        unique=True,
        postgresql_where=sa.text("guest_id IS NOT NULL"),
    )
    op.create_index(
        "uq_expense_participants_expense_user",
        "expense_participants",
        ["expense_id", "user_id"],
        unique=True,
        postgresql_where=sa.text("user_id IS NOT NULL"),
    )

    op.create_table(
        "debts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("expense_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("debtor_participant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("creditor_participant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("original_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'open'"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("settled_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "debtor_participant_id <> creditor_participant_id",
            name="ck_debts_distinct_participants",
        ),
        sa.CheckConstraint("original_amount > 0", name="ck_debts_original_amount_positive"),
        sa.CheckConstraint(
            "status IN ('open', 'settled', 'cancelled')",
            name="ck_debts_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["creditor_participant_id"],
            ["expense_participants.id"],
            name="fk_debts_creditor_participant_id_expense_participants",
        ),
        sa.ForeignKeyConstraint(
            ["debtor_participant_id"],
            ["expense_participants.id"],
            name="fk_debts_debtor_participant_id_expense_participants",
        ),
        sa.ForeignKeyConstraint(
            ["expense_id"],
            ["expenses.id"],
            name="fk_debts_expense_id_expenses",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_debts"),
    )
    op.create_index(
        "ix_debts_creditor_participant_id",
        "debts",
        ["creditor_participant_id"],
        unique=False,
    )
    op.create_index(
        "ix_debts_debtor_participant_id",
        "debts",
        ["debtor_participant_id"],
        unique=False,
    )
    op.create_index("ix_debts_expense_id", "debts", ["expense_id"], unique=False)
    op.create_index("ix_debts_status", "debts", ["status"], unique=False)

    op.create_table(
        "payments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("debt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("submitted_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("payment_method", sa.Text(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'pending'"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("confirmed_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rejection_note", sa.Text(), nullable=True),
        sa.CheckConstraint("amount > 0", name="ck_payments_amount_positive"),
        sa.CheckConstraint(
            "payment_method IN ('cash', 'transfer', 'other')",
            name="ck_payments_payment_method_valid",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'confirmed', 'rejected')",
            name="ck_payments_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["confirmed_by"],
            ["profiles.id"],
            name="fk_payments_confirmed_by_profiles",
        ),
        sa.ForeignKeyConstraint(
            ["debt_id"],
            ["debts.id"],
            name="fk_payments_debt_id_debts",
        ),
        sa.ForeignKeyConstraint(
            ["submitted_by"],
            ["profiles.id"],
            name="fk_payments_submitted_by_profiles",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_payments"),
    )
    op.create_index("ix_payments_debt_id", "payments", ["debt_id"], unique=False)
    op.create_index("ix_payments_debt_id_status", "payments", ["debt_id", "status"], unique=False)
    op.create_index("ix_payments_status", "payments", ["status"], unique=False)
    op.create_index("ix_payments_submitted_by", "payments", ["submitted_by"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_payments_submitted_by", table_name="payments")
    op.drop_index("ix_payments_status", table_name="payments")
    op.drop_index("ix_payments_debt_id_status", table_name="payments")
    op.drop_index("ix_payments_debt_id", table_name="payments")
    op.drop_table("payments")

    op.drop_index("ix_debts_status", table_name="debts")
    op.drop_index("ix_debts_expense_id", table_name="debts")
    op.drop_index("ix_debts_debtor_participant_id", table_name="debts")
    op.drop_index("ix_debts_creditor_participant_id", table_name="debts")
    op.drop_table("debts")

    op.drop_index("uq_expense_participants_expense_user", table_name="expense_participants")
    op.drop_index("uq_expense_participants_expense_guest", table_name="expense_participants")
    op.drop_index("ix_expense_participants_user_id", table_name="expense_participants")
    op.drop_index("ix_expense_participants_guest_id", table_name="expense_participants")
    op.drop_index("ix_expense_participants_expense_id", table_name="expense_participants")
    op.drop_table("expense_participants")

    op.drop_index("ix_expenses_status", table_name="expenses")
    op.drop_index("ix_expenses_expense_date", table_name="expenses")
    op.drop_index("ix_expenses_created_by", table_name="expenses")
    op.drop_table("expenses")

    op.drop_index("uq_guests_linked_user_id", table_name="guests")
    op.drop_index("ix_guests_created_by", table_name="guests")
    op.drop_table("guests")
