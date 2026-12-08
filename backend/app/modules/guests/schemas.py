from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class CreateGuestRequest(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("El nombre del invitado no puede estar vacío")
        return cleaned


class AdminLinkGuestRequest(BaseModel):
    user_id: UUID


class GuestResponse(BaseModel):
    id: UUID
    display_name: str
    created_by: UUID
    linked_user_id: UUID | None
    linked_user_username: str | None
    linked_user_display_name: str | None
    linked_at: datetime | None
    created_at: datetime


class GuestListResponse(BaseModel):
    items: list[GuestResponse]
    total: int
