from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_same_origin
from app.db.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.schemas import MessageResponse
from app.modules.expenses.schemas import CreateIndividualExpenseRequest, ExpenseMutationResponse
from app.modules.expenses.service import (
    CounterpartyInvalidError,
    CounterpartyNotFoundError,
    ExpenseActionForbiddenError,
    ExpenseAlreadyCancelledError,
    ExpenseHasPaymentsError,
    ExpenseNotFoundError,
    cancel_expense,
    create_individual_expense,
)
from app.modules.users.models import Profile

router = APIRouter(prefix="/api/expenses", tags=["expenses"])


@router.post(
    "/individual",
    response_model=ExpenseMutationResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_same_origin)],
)
def post_individual_expense(
    payload: CreateIndividualExpenseRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> ExpenseMutationResponse:
    try:
        return create_individual_expense(db, current_user=current_user, payload=payload)
    except CounterpartyNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except CounterpartyInvalidError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.post(
    "/{expense_id}/cancel",
    response_model=MessageResponse,
    dependencies=[Depends(verify_same_origin)],
)
def post_cancel_expense(
    expense_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    try:
        cancel_expense(db, current_user=current_user, expense_id=expense_id)
    except ExpenseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Gasto no encontrado",
        ) from exc
    except ExpenseActionForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permiso para cancelar este gasto",
        ) from exc
    except ExpenseAlreadyCancelledError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El gasto ya fue cancelado",
        ) from exc
    except ExpenseHasPaymentsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede cancelar un gasto que tiene abonos pendientes o confirmados",
        ) from exc

    return MessageResponse(detail="Gasto cancelado correctamente")
