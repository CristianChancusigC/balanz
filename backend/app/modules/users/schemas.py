from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class UserPublicResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    username: str
    display_name: str
    role: str
    is_active: bool
    created_at: datetime
