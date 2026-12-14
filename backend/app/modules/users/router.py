from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_same_origin
from app.db.session import get_db
from app.modules.auth.dependencies import (
    get_current_user,
    require_admin,
    require_manager_or_admin,
)
from app.modules.auth.schemas import MessageResponse
from app.modules.users.models import Profile, UserRole
from app.modules.users.schemas import (
    AdminCreateUserRequest,
    AdminResetPasswordRequest,
    AdminUpdateUserRequest,
    AdminUserListResponse,
    UserDirectoryItem,
    UserDirectoryResponse,
    UserPublicResponse,
)
from app.modules.users.service import (
    RolePermissionForbiddenError,
    SelfModificationForbiddenError,
    UserAlreadyExistsError,
    UserHasHistoryError,
    UserNotFoundError,
    create_user,
    delete_user,
    list_directory_users,
    list_users,
    reset_user_password,
    update_user,
)

directory_router = APIRouter(prefix="/api/users", tags=["users"])


@directory_router.get("/directory", response_model=UserDirectoryResponse)
def get_user_directory(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    include_self: Annotated[bool, Query()] = False,
    search: Annotated[str | None, Query(max_length=120)] = None,
) -> UserDirectoryResponse:
    users = list_directory_users(
        db,
        exclude_user_id=None if include_self else current_user.id,
        search=search,
    )
    return UserDirectoryResponse(
        items=[UserDirectoryItem.model_validate(user) for user in users],
        total=len(users),
    )

router = APIRouter(
    prefix="/api/admin/users",
    tags=["admin-users"],
    dependencies=[Depends(require_manager_or_admin)],
)


@router.get("", response_model=AdminUserListResponse)
def admin_list_users(
    db: Annotated[Session, Depends(get_db)],
    is_active: Annotated[bool | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=120)] = None,
) -> AdminUserListResponse:
    users = list_users(db, is_active=is_active, search=search)
    return AdminUserListResponse(
        items=[UserPublicResponse.model_validate(user) for user in users],
        total=len(users),
    )


@router.post(
    "",
    response_model=UserPublicResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_same_origin)],
)
def admin_create_user(
    payload: AdminCreateUserRequest,
    current_actor: Annotated[Profile, Depends(require_manager_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> Profile:
    if current_actor.role == UserRole.MANAGER.value and payload.role != UserRole.MEMBER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Un gestor solo puede crear cuentas con rol miembro",
        )
    try:
        return create_user(
            db,
            email=payload.email,
            username=payload.username,
            display_name=payload.display_name,
            password=payload.password,
            role=payload.role,
        )
    except UserAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.patch(
    "/{user_id}",
    response_model=UserPublicResponse,
    dependencies=[Depends(verify_same_origin)],
)
def admin_update_user(
    user_id: UUID,
    payload: AdminUpdateUserRequest,
    current_admin: Annotated[Profile, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> Profile:
    try:
        return update_user(
            db,
            target_user_id=user_id,
            actor_user_id=current_admin.id,
            email=payload.email,
            display_name=payload.display_name,
            username=payload.username,
            role=payload.role,
            is_active=payload.is_active,
        )
    except UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado",
        ) from exc
    except SelfModificationForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except UserAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_same_origin)],
)
def admin_delete_user(
    user_id: UUID,
    current_admin: Annotated[Profile, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    try:
        delete_user(db, target_user_id=user_id, actor_user_id=current_admin.id)
    except UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado",
        ) from exc
    except SelfModificationForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except UserHasHistoryError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.post(
    "/{user_id}/reset-password",
    response_model=MessageResponse,
    dependencies=[Depends(verify_same_origin)],
)
def admin_reset_password(
    user_id: UUID,
    payload: AdminResetPasswordRequest,
    current_actor: Annotated[Profile, Depends(require_manager_or_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    try:
        reset_user_password(
            db,
            target_user_id=user_id,
            new_password=payload.new_password,
            actor=current_actor,
        )
    except UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado",
        ) from exc
    except RolePermissionForbiddenError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc

    return MessageResponse(detail="Contraseña restablecida y sesiones anteriores revocadas")
