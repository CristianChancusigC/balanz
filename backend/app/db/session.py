from collections.abc import Generator

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import Settings, get_settings


def build_engine(settings: Settings) -> Engine:
    connect_args: dict[str, object] = {"connect_timeout": 5}
    engine_kwargs: dict[str, object] = {
        "pool_pre_ping": True,
        "connect_args": connect_args,
    }
    if settings.is_serverless:
        # Disable server-side prepared statements for PgBouncer / Neon transaction pooling.
        connect_args["prepare_threshold"] = None
        engine_kwargs["poolclass"] = NullPool

    return create_engine(settings.sqlalchemy_database_url, **engine_kwargs)


_settings = get_settings()
engine = build_engine(_settings)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_connection(db: Session) -> bool:
    result = db.execute(text("SELECT 1")).scalar_one()
    return result == 1
