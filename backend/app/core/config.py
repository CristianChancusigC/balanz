from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]


def normalize_database_url(url: str) -> str:
    """Ensure PostgreSQL URLs use the psycopg v3 SQLAlchemy driver."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url.removeprefix("postgres://")
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url.removeprefix("postgresql://")
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["local", "test", "preview", "production"] = "local"
    app_name: str = "Balanz"
    app_secret_key: str = "change-me-in-env"

    database_url: str = "postgresql+psycopg://balanz:balanz_local_dev_only@127.0.0.1:5432/balanz_dev"
    database_direct_url: str | None = None

    session_cookie_name: str = "balanz_session"
    session_ttl_hours: int = 168
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"

    vercel: str | None = None
    vercel_env: Literal["development", "preview", "production"] | None = None

    @property
    def effective_env(self) -> str:
        if self.app_env != "local":
            return self.app_env
        if self.vercel and self.vercel_env in {"preview", "production"}:
            return self.vercel_env
        return self.app_env

    @property
    def sqlalchemy_database_url(self) -> str:
        return normalize_database_url(self.database_url)

    @property
    def alembic_database_url(self) -> str:
        return normalize_database_url(self.database_direct_url or self.database_url)

    @property
    def is_serverless(self) -> bool:
        return bool(self.vercel) or self.effective_env in {"preview", "production"}

    @property
    def cookie_secure_effective(self) -> bool:
        return self.cookie_secure or self.effective_env in {"preview", "production"}


@lru_cache
def get_settings() -> Settings:
    return Settings()
