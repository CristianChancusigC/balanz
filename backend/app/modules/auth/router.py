from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.csrf import verify_same_origin
from app.core.security import normalize_identifier
from app.db.session import get_db
from app.modules.auth.dependencies import get_current_session, get_current_user
from app.modules.auth.models import UserSession
from app.modules.auth.rate_limit import login_rate_limiter
from app.modules.auth.schemas import ChangePasswordRequest, LoginRequest, MessageResponse
from app.modules.auth.service import (
    InvalidCurrentPasswordError,
    PasswordReuseError,
    authenticate_user,
    change_password,
    create_session,
    revoke_session_by_token,
)
from app.modules.users.models import Profile
from app.modules.users.schemas import UpdateOwnProfileRequest, UserPublicResponse
from app.modules.users.service import UserAlreadyExistsError, update_own_profile

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _extract_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


@router.post(
    "/login",
    response_model=UserPublicResponse,
    dependencies=[Depends(verify_same_origin)],
)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> Profile:
    settings = get_settings()
    client_ip = _extract_client_ip(request)
    normalized_identifier = normalize_identifier(payload.identifier)

    if login_rate_limiter.is_limited(client_ip=client_ip, identifier=normalized_identifier):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiados intentos fallidos. Intenta de nuevo más tarde.",
        )

    user = authenticate_user(db, identifier=payload.identifier, password=payload.password)
    if user is None:
        login_rate_limiter.record_failure(client_ip=client_ip, identifier=normalized_identifier)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales inválidas",
        )

    login_rate_limiter.clear_key(client_ip=client_ip, identifier=normalized_identifier)
    raw_token, _session = create_session(
        db,
        user=user,
        ttl_hours=settings.session_ttl_hours,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip,
    )

    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        max_age=settings.session_ttl_hours * 3600,
        httponly=True,
        secure=settings.cookie_secure_effective,
        samesite=settings.cookie_samesite,
        path="/",
    )
    return user


@router.post(
    "/logout",
    response_model=MessageResponse,
    dependencies=[Depends(verify_same_origin)],
)
def logout(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    settings = get_settings()
    raw_token = request.cookies.get(settings.session_cookie_name)
    if raw_token:
        revoke_session_by_token(db, raw_token=raw_token)

    response.delete_cookie(
        key=settings.session_cookie_name,
        path="/",
        httponly=True,
        secure=settings.cookie_secure_effective,
        samesite=settings.cookie_samesite,
    )
    return MessageResponse(detail="Sesión cerrada")


@router.get("/me", response_model=UserPublicResponse)
def get_me(current_user: Annotated[Profile, Depends(get_current_user)]) -> Profile:
    return current_user


@router.patch(
    "/me",
    response_model=UserPublicResponse,
    dependencies=[Depends(verify_same_origin)],
)
def update_me(
    payload: UpdateOwnProfileRequest,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> Profile:
    try:
        return update_own_profile(
            db,
            user=current_user,
            display_name=payload.display_name,
            username=payload.username,
        )
    except UserAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.post(
    "/change-password",
    response_model=MessageResponse,
    dependencies=[Depends(verify_same_origin)],
)
def change_own_password(
    payload: ChangePasswordRequest,
    current_session: Annotated[UserSession, Depends(get_current_session)],
    db: Annotated[Session, Depends(get_db)],
) -> MessageResponse:
    try:
        change_password(
            db,
            user=current_session.user,
            current_password=payload.current_password,
            new_password=payload.new_password,
            current_session_id=current_session.id,
        )
    except InvalidCurrentPasswordError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La contraseña actual es incorrecta",
        ) from exc
    except PasswordReuseError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La nueva contraseña debe ser diferente a la actual",
        ) from exc

    return MessageResponse(detail="Contraseña actualizada")
