import re
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.security import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, normalize_identifier
from app.modules.users.models import UserRole

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
USERNAME_REGEX = re.compile(r"^[a-z0-9._-]{3,32}$")


class UserPublicResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    username: str
    display_name: str
    role: str
    is_active: bool
    created_at: datetime


class UserDirectoryItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    display_name: str


class UserDirectoryResponse(BaseModel):
    items: list[UserDirectoryItem]
    total: int


class AdminUserListResponse(BaseModel):
    items: list[UserPublicResponse]
    total: int


class AdminCreateUserRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    username: str = Field(min_length=3, max_length=32)
    display_name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)
    role: UserRole = UserRole.MEMBER

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        normalized = normalize_identifier(value)
        if not EMAIL_REGEX.match(normalized):
            raise ValueError("Correo electrónico inválido")
        return normalized

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        normalized = normalize_identifier(value)
        if not USERNAME_REGEX.match(normalized):
            raise ValueError(
                "El usuario debe tener entre 3 y 32 caracteres (letras minúsculas, números, ., _ o -)"
            )
        return normalized

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El nombre visible no puede estar vacío")
        return cleaned


class AdminUpdateUserRequest(BaseModel):
    email: str | None = Field(default=None, min_length=3, max_length=255)
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    username: str | None = Field(default=None, min_length=3, max_length=32)
    role: UserRole | None = None
    is_active: bool | None = None

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = normalize_identifier(value)
        if not EMAIL_REGEX.match(normalized):
            raise ValueError("Correo electrónico inválido")
        return normalized

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El nombre visible no puede estar vacío")
        return cleaned

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = normalize_identifier(value)
        if not USERNAME_REGEX.match(normalized):
            raise ValueError(
                "El usuario debe tener entre 3 y 32 caracteres (letras minúsculas, números, ., _ o -)"
            )
        return normalized


class UpdateOwnProfileRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    username: str | None = Field(default=None, min_length=3, max_length=32)

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El nombre visible no puede estar vacío")
        return cleaned

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = normalize_identifier(value)
        if not USERNAME_REGEX.match(normalized):
            raise ValueError(
                "El usuario debe tener entre 3 y 32 caracteres (letras minúsculas, números, ., _ o -)"
            )
        return normalized


class AdminResetPasswordRequest(BaseModel):
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)
