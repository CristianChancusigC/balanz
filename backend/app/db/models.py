"""Central registry of SQLAlchemy models for Alembic metadata discovery."""

from app.modules.auth.models import UserSession
from app.modules.users.models import Profile

__all__ = ["Profile", "UserSession"]
