from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_same_origin
from app.db.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.schemas import MessageResponse
from app.modules.expenses.schemas import (
    CreateGroupExpenseRequest,
    CreateIndividualExpenseRequest,
    ExpenseMutationResponse,
    GroupExpensePreviewResponse,
    GroupOutingDetailResponse,
    GroupOutingListResponse,
    UpdateExpenseRequest,
    UpdateExpenseResponse,
)
from app.modules.expenses.service import (
    CounterpartyInvalidError,
    CounterpartyNotFoundError,
    ExpenseActionForbiddenError,
    ExpenseAlreadyCancelledError,
    ExpenseAlreadySettledError,
    ExpenseAmountEditForbiddenError,
    ExpenseHasPaymentsError,
    ExpenseNotFoundError,
    GroupExpenseValidationError,
    cancel_expense,
    create_group_expense,
    create_individual_expense,
    get_group_outing_detail,
    list_user_group_outings,
    preview_group_expense,
    update_expense_details,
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
    "/group/preview",
    response_model=GroupExpensePreviewResponse,
    dependencies=[Depends(verify_same_origin)],
)
def post_group_expense_preview(
    payload: CreateGroupExpenseRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> GroupExpensePreviewResponse:
    try:
        return preview_group_expense(db, current_user=current_user, payload=payload)
    except CounterpartyNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except GroupExpenseValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "/group",
    response_model=GroupOutingDetailResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_same_origin)],
)
def post_group_expense(
    payload: CreateGroupExpenseRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> GroupOutingDetailResponse:
    try:
        return create_group_expense(db, current_user=current_user, payload=payload)
    except CounterpartyNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except GroupExpenseValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/group", response_model=GroupOutingListResponse)
def get_my_group_outings(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> GroupOutingListResponse:
    items = list_user_group_outings(db, current_user=current_user)
    return GroupOutingListResponse(items=items, total=len(items))


@router.get("/group/{expense_id}", response_model=GroupOutingDetailResponse)
def get_my_group_outing_detail(
    expense_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> GroupOutingDetailResponse:
    detail = get_group_outing_detail(db, current_user=current_user, expense_id=expense_id)
    if detail is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Salida grupal no encontrada",
        )
    return detail


@router.patch(
    "/{expense_id}",
    response_model=UpdateExpenseResponse,
    dependencies=[Depends(verify_same_origin)],
)
def patch_expense_details(
    expense_id: UUID,
    payload: UpdateExpenseRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> UpdateExpenseResponse:
    try:
        expense = update_expense_details(
            db,
            current_user=current_user,
            expense_id=expense_id,
            payload=payload,
        )
    except ExpenseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Gasto no encontrado",
        ) from exc
    except ExpenseActionForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permiso para editar este gasto",
        ) from exc
    except ExpenseAlreadyCancelledError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede editar un gasto cancelado",
        ) from exc
    except ExpenseAlreadySettledError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede editar un gasto que ya está saldado",
        ) from exc
    except ExpenseAmountEditForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except ExpenseHasPaymentsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede modificar el monto porque la deuda ya tiene abonos pendientes o confirmados",
        ) from exc

    return UpdateExpenseResponse(
        id=expense.id,
        title=expense.title,
        description=expense.description,
        total_amount=expense.total_amount,
        expense_date=expense.expense_date,
        updated_at=expense.updated_at,
    )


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
