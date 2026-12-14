from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.modules.auth.models import UserSession
from app.modules.auth.service import get_active_session
from app.modules.users.models import Profile, UserRole


def get_current_session(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> UserSession:
    settings = get_settings()
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No autenticado",
        )

    session = get_active_session(db, raw_token=raw_token)
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesión inválida o expirada",
        )

    return session


def get_current_user(
    session: Annotated[UserSession, Depends(get_current_session)],
) -> Profile:
    return session.user


def require_admin(
    current_user: Annotated[Profile, Depends(get_current_user)],
) -> Profile:
    if current_user.role != UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permisos insuficientes",
        )
    return current_user


def require_manager_or_admin(
    current_user: Annotated[Profile, Depends(get_current_user)],
) -> Profile:
    if current_user.role not in (UserRole.ADMIN.value, UserRole.MANAGER.value):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permisos insuficientes",
        )
    return current_user
