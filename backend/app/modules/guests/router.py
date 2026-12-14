from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_same_origin
from app.db.session import get_db
from app.modules.auth.dependencies import get_current_user, require_manager_or_admin
from app.modules.guests.models import Guest
from app.modules.guests.schemas import (
    AdminLinkGuestRequest,
    CreateGuestRequest,
    GuestListResponse,
    GuestResponse,
)
from app.modules.guests.service import (
    GuestAlreadyLinkedError,
    GuestNotFoundError,
    GuestProfileExpenseConflictError,
    ProfileAlreadyLinkedError,
    TargetProfileInactiveError,
    TargetProfileNotFoundError,
    TargetProfileRoleForbiddenError,
    create_guest,
    link_guest_to_user,
    list_visible_guests,
)
from app.modules.users.models import Profile

router = APIRouter(prefix="/api/guests", tags=["guests"])
admin_router = APIRouter(
    prefix="/api/admin/guests",
    tags=["admin-guests"],
    dependencies=[Depends(require_manager_or_admin)],
)


def _to_guest_response(guest: Guest) -> GuestResponse:
    linked_user = guest.linked_user
    return GuestResponse(
        id=guest.id,
        display_name=guest.display_name,
        created_by=guest.created_by,
        linked_user_id=guest.linked_user_id,
        linked_user_username=linked_user.username if linked_user else None,
        linked_user_display_name=linked_user.display_name if linked_user else None,
        linked_at=guest.linked_at,
        created_at=guest.created_at,
    )


@router.get("", response_model=GuestListResponse)
def get_guests(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    linked: Annotated[bool | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=120)] = None,
) -> GuestListResponse:
    guests = list_visible_guests(db, current_user=current_user, linked=linked, search=search)
    return GuestListResponse(
        items=[_to_guest_response(g) for g in guests],
        total=len(guests),
    )


@router.post(
    "",
    response_model=GuestResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_same_origin)],
)
def create_new_guest(
    payload: CreateGuestRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> GuestResponse:
    guest = create_guest(db, current_user=current_user, display_name=payload.display_name)
    return _to_guest_response(guest)


@admin_router.post(
    "/{guest_id}/link",
    response_model=GuestResponse,
    dependencies=[Depends(verify_same_origin)],
)
def admin_link_guest(
    guest_id: UUID,
    payload: AdminLinkGuestRequest,
    current_actor: Annotated[Profile, Depends(require_manager_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> GuestResponse:
    try:
        guest = link_guest_to_user(
            db,
            guest_id=guest_id,
            user_id=payload.user_id,
            actor=current_actor,
        )
    except GuestNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitado no encontrado",
        ) from exc
    except TargetProfileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario destino no encontrado",
        ) from exc
    except TargetProfileInactiveError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No se puede vincular con una cuenta inactiva",
        ) from exc
    except TargetProfileRoleForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Un gestor no puede vincular invitados a una cuenta administrador",
        ) from exc
    except GuestAlreadyLinkedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este invitado ya está vinculado a una cuenta",
        ) from exc
    except ProfileAlreadyLinkedError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El perfil seleccionado ya está vinculado a otro invitado",
        ) from exc
    except GuestProfileExpenseConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede vincular porque el invitado y el usuario ya participan juntos en un mismo gasto",
        ) from exc

    return _to_guest_response(guest)
