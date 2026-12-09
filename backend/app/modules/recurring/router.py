from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_same_origin
from app.db.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.recurring.schemas import (
    CreateRecurringTemplateRequest,
    RecurringTemplateListResponse,
    RecurringTemplateResponse,
    UpdateRecurringTemplateRequest,
)
from app.modules.recurring.service import (
    RecurringNotFoundError,
    RecurringValidationError,
    create_recurring_template,
    delete_recurring_template,
    get_recurring_template,
    list_recurring_templates,
    mark_recurring_template_used,
    update_recurring_template,
)
from app.modules.users.models import Profile

router = APIRouter(prefix="/api/recurring", tags=["recurring"])


@router.get("", response_model=RecurringTemplateListResponse)
def list_my_recurring_templates(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    include_inactive: Annotated[bool, Query()] = True,
) -> RecurringTemplateListResponse:
    items = list_recurring_templates(
        db,
        current_user=current_user,
        include_inactive=include_inactive,
    )
    return RecurringTemplateListResponse(items=items, total=len(items))


@router.get("/{template_id}", response_model=RecurringTemplateResponse)
def get_my_recurring_template(
    template_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> RecurringTemplateResponse:
    item = get_recurring_template(db, current_user=current_user, template_id=template_id)
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Plantilla no encontrada",
        )
    return item


@router.post(
    "",
    response_model=RecurringTemplateResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_same_origin)],
)
def create_my_recurring_template(
    payload: CreateRecurringTemplateRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> RecurringTemplateResponse:
    try:
        return create_recurring_template(db, current_user=current_user, payload=payload)
    except RecurringValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.patch(
    "/{template_id}",
    response_model=RecurringTemplateResponse,
    dependencies=[Depends(verify_same_origin)],
)
def update_my_recurring_template(
    template_id: UUID,
    payload: UpdateRecurringTemplateRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> RecurringTemplateResponse:
    try:
        return update_recurring_template(
            db,
            current_user=current_user,
            template_id=template_id,
            payload=payload,
        )
    except RecurringNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except RecurringValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete(
    "/{template_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_same_origin)],
)
def delete_my_recurring_template(
    template_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    try:
        delete_recurring_template(db, current_user=current_user, template_id=template_id)
    except RecurringNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/{template_id}/mark-used",
    response_model=RecurringTemplateResponse,
    dependencies=[Depends(verify_same_origin)],
)
def mark_template_used(
    template_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> RecurringTemplateResponse:
    try:
        return mark_recurring_template_used(db, current_user=current_user, template_id=template_id)
    except RecurringNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
