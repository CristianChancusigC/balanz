"""Add manager role to profiles role check constraint.

Revision ID: 0006_add_manager_role
Revises: 0005_recurring_templates
Create Date: 2026-12-14 09:05:00

"""
from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006_add_manager_role"
down_revision: str | Sequence[str] | None = "0005_recurring_templates"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("ck_profiles_role_valid", "profiles", type_="check")
    op.create_check_constraint(
        "ck_profiles_role_valid",
        "profiles",
        "role IN ('admin', 'manager', 'member')",
    )


def downgrade() -> None:
    op.execute("UPDATE profiles SET role = 'member' WHERE role = 'manager'")
    op.drop_constraint("ck_profiles_role_valid", "profiles", type_="check")
    op.create_check_constraint(
        "ck_profiles_role_valid",
        "profiles",
        "role IN ('admin', 'member')",
    )
