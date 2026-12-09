"""Create recurring_templates table for reusable expense drafts.

Revision ID: 0005_recurring_templates
Revises: 0004_account_offsets
Create Date: 2026-12-08 20:15:00

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0005_recurring_templates"
down_revision: str | Sequence[str] | None = "0004_account_offsets"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "recurring_templates",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("expense_type", sa.Text(), nullable=False),
        sa.Column("currency", sa.CHAR(length=3), server_default=sa.text("'USD'"), nullable=False),
        sa.Column("frequency", sa.Text(), server_default=sa.text("'monthly'"), nullable=False),
        sa.Column("next_due_date", sa.Date(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("template_data", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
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
            name="ck_recurring_templates_expense_type_valid",
        ),
        sa.CheckConstraint(
            "frequency IN ('weekly', 'biweekly', 'monthly', 'custom')",
            name="ck_recurring_templates_frequency_valid",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["profiles.id"],
            name="fk_recurring_templates_created_by_profiles",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_recurring_templates"),
    )
    op.create_index("ix_recurring_templates_created_by", "recurring_templates", ["created_by"])
    op.create_index("ix_recurring_templates_is_active", "recurring_templates", ["is_active"])


def downgrade() -> None:
    op.drop_index("ix_recurring_templates_is_active", table_name="recurring_templates")
    op.drop_index("ix_recurring_templates_created_by", table_name="recurring_templates")
    op.drop_table("recurring_templates")
