"""Central registry of SQLAlchemy models for Alembic metadata discovery."""

from app.modules.auth.models import UserSession
from app.modules.debts.models import Debt
from app.modules.expenses.models import Expense, ExpenseParticipant
from app.modules.guests.models import Guest
from app.modules.offsets.models import AccountOffset
from app.modules.payments.models import Payment
from app.modules.recurring.models import RecurringTemplate
from app.modules.users.models import Profile

__all__ = [
    "AccountOffset",
    "Debt",
    "Expense",
    "ExpenseParticipant",
    "Guest",
    "Payment",
    "Profile",
    "RecurringTemplate",
    "UserSession",
]
