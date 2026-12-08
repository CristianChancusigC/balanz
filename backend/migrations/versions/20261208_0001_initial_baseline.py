"""Initial baseline migration (Phase 0 verification).

Revision ID: 0001_initial_baseline
Revises:
Create Date: 2026-12-08 00:10:00

"""
from collections.abc import Sequence

# revision identifiers, used by Alembic.
revision: str = "0001_initial_baseline"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Phase 0 baseline: validates Alembic upgrade/downgrade against PostgreSQL.
    # Phase 1 will add `profiles` and `sessions`.
    pass


def downgrade() -> None:
    pass
