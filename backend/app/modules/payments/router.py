from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_same_origin
from app.db.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.payments.schemas import (
    BulkConfirmPaymentsRequest,
    BulkConfirmPaymentsResponse,
    BulkPaymentResponse,
    CreateBulkPaymentRequest,
    CreatePaymentRequest,
    PaymentMutationResponse,
    PendingConfirmationListResponse,
    RejectPaymentRequest,
)
from app.modules.payments.service import (
    PaymentActionForbiddenError,
    PaymentResourceNotFoundError,
    PaymentStateConflictError,
    confirm_bulk_payments,
    confirm_payment,
    list_pending_confirmations,
    reject_payment,
    submit_bulk_payment,
    submit_payment,
)
from app.modules.users.models import Profile

debt_payments_router = APIRouter(prefix="/api/debts", tags=["payments"])
payments_router = APIRouter(prefix="/api/payments", tags=["payments"])


@debt_payments_router.post(
    "/{debt_id}/payments",
    response_model=PaymentMutationResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_same_origin)],
)
def post_debt_payment(
    debt_id: UUID,
    payload: CreatePaymentRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> PaymentMutationResponse:
    try:
        return submit_payment(db, current_user=current_user, debt_id=debt_id, payload=payload)
    except PaymentResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except PaymentActionForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except PaymentStateConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@payments_router.get("/pending-confirmations", response_model=PendingConfirmationListResponse)
def get_pending_confirmations(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> PendingConfirmationListResponse:
    items = list_pending_confirmations(db, current_user=current_user)
    return PendingConfirmationListResponse(items=items, total=len(items))


@payments_router.post(
    "/bulk",
    response_model=BulkPaymentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_same_origin)],
)
def post_bulk_payment(
    payload: CreateBulkPaymentRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> BulkPaymentResponse:
    try:
        return submit_bulk_payment(db, current_user=current_user, payload=payload)
    except PaymentResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except PaymentActionForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except PaymentStateConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@payments_router.post(
    "/confirm-bulk",
    response_model=BulkConfirmPaymentsResponse,
    dependencies=[Depends(verify_same_origin)],
)
def post_confirm_bulk_payments(
    payload: BulkConfirmPaymentsRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> BulkConfirmPaymentsResponse:
    try:
        return confirm_bulk_payments(
            db,
            current_user=current_user,
            payment_ids=payload.payment_ids,
        )
    except PaymentResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except PaymentActionForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except PaymentStateConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@payments_router.post(
    "/{payment_id}/confirm",
    response_model=PaymentMutationResponse,
    dependencies=[Depends(verify_same_origin)],
)
def post_confirm_payment(
    payment_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> PaymentMutationResponse:
    try:
        return confirm_payment(db, current_user=current_user, payment_id=payment_id)
    except PaymentResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except PaymentActionForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except PaymentStateConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@payments_router.post(
    "/{payment_id}/reject",
    response_model=PaymentMutationResponse,
    dependencies=[Depends(verify_same_origin)],
)
def post_reject_payment(
    payment_id: UUID,
    payload: RejectPaymentRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> PaymentMutationResponse:
    try:
        return reject_payment(
            db,
            current_user=current_user,
            payment_id=payment_id,
            rejection_note=payload.rejection_note,
        )
    except PaymentResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except PaymentActionForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except PaymentStateConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
