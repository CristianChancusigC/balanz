from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_same_origin
from app.db.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.offsets.schemas import (
    CreateOffsetRequest,
    OffsetCandidateListResponse,
    OffsetDetailResponse,
    OffsetListResponse,
    OffsetPreviewRequest,
    OffsetPreviewResponse,
    RejectOffsetRequest,
)
from app.modules.offsets.service import (
    OffsetConflictError,
    OffsetForbiddenError,
    OffsetNotFoundError,
    OffsetValidationError,
    cancel_account_offset,
    confirm_account_offset,
    create_account_offset,
    get_offset_detail,
    list_offset_candidates,
    list_user_offsets,
    preview_account_offset,
    reject_account_offset,
)
from app.modules.users.models import Profile

router = APIRouter(prefix="/api/offsets", tags=["offsets"])


@router.get("/candidates", response_model=OffsetCandidateListResponse)
def get_offset_candidates(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    counterparty_kind: Annotated[Literal["user", "guest"] | None, Query()] = None,
    counterparty_id: Annotated[UUID | None, Query()] = None,
) -> OffsetCandidateListResponse:
    items = list_offset_candidates(
        db,
        current_user=current_user,
        counterparty_kind=counterparty_kind,
        counterparty_id=counterparty_id,
    )
    return OffsetCandidateListResponse(items=items, total=len(items))


@router.post("/preview", response_model=OffsetPreviewResponse)
def preview_offset(
    payload: OffsetPreviewRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> OffsetPreviewResponse:
    try:
        return preview_account_offset(db, current_user=current_user, payload=payload)
    except OffsetValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "",
    response_model=OffsetDetailResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_same_origin)],
)
def create_offset(
    payload: CreateOffsetRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> OffsetDetailResponse:
    try:
        return create_account_offset(db, current_user=current_user, payload=payload)
    except OffsetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OffsetValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except OffsetConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get("/pending-confirmations", response_model=OffsetListResponse)
def get_pending_offset_confirmations(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> OffsetListResponse:
    items = list_user_offsets(db, current_user=current_user, pending_for_me_only=True)
    return OffsetListResponse(items=items, total=len(items))


@router.get("", response_model=OffsetListResponse)
def get_my_offsets(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    offset_status: Annotated[
        Literal["pending", "confirmed", "rejected", "cancelled"] | None,
        Query(alias="status"),
    ] = None,
) -> OffsetListResponse:
    items = list_user_offsets(db, current_user=current_user, status_filter=offset_status)
    return OffsetListResponse(items=items, total=len(items))


@router.get("/{offset_id}", response_model=OffsetDetailResponse)
def get_my_offset_detail(
    offset_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> OffsetDetailResponse:
    detail = get_offset_detail(db, current_user=current_user, offset_id=offset_id)
    if detail is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cuadre no encontrado")
    return detail


@router.post(
    "/{offset_id}/confirm",
    response_model=OffsetDetailResponse,
    dependencies=[Depends(verify_same_origin)],
)
def confirm_offset(
    offset_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> OffsetDetailResponse:
    try:
        return confirm_account_offset(db, current_user=current_user, offset_id=offset_id)
    except OffsetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OffsetForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except OffsetConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/{offset_id}/reject",
    response_model=OffsetDetailResponse,
    dependencies=[Depends(verify_same_origin)],
)
def reject_offset(
    offset_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    payload: RejectOffsetRequest | None = None,
) -> OffsetDetailResponse:
    try:
        return reject_account_offset(
            db,
            current_user=current_user,
            offset_id=offset_id,
            rejection_note=payload.rejection_note if payload else None,
        )
    except OffsetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OffsetForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except OffsetConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/{offset_id}/cancel",
    response_model=OffsetDetailResponse,
    dependencies=[Depends(verify_same_origin)],
)
def cancel_offset(
    offset_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> OffsetDetailResponse:
    try:
        return cancel_account_offset(db, current_user=current_user, offset_id=offset_id)
    except OffsetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except OffsetForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except OffsetConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
