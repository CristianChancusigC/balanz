from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.core.config import Settings, normalize_database_url
from app.db.session import build_engine, get_db
from app.main import app


def test_normalize_database_url() -> None:
    assert (
        normalize_database_url("postgres://user:pass@host:5432/db")
        == "postgresql+psycopg://user:pass@host:5432/db"
    )
    assert (
        normalize_database_url("postgresql://user:pass@host:5432/db?sslmode=require")
        == "postgresql+psycopg://user:pass@host:5432/db?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql+psycopg://user:pass@host:5432/db")
        == "postgresql+psycopg://user:pass@host:5432/db"
    )


def test_build_engine_serverless_uses_null_pool() -> None:
    settings = Settings(app_env="production", vercel="1")
    serverless_engine = build_engine(settings)
    try:
        assert serverless_engine.pool.__class__.__name__ == "NullPool"
    finally:
        serverless_engine.dispose()


def test_healthcheck_ok_with_real_database() -> None:
    client = TestClient(app)
    response = client.get("/api/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "balanz"
    assert payload["database"] == "ok"


def test_healthcheck_returns_503_when_database_fails() -> None:
    class FailingSession:
        def execute(self, *_args, **_kwargs):
            raise OperationalError("SELECT 1", {}, Exception("db unreachable"))

    def override_get_db():
        yield FailingSession()

    app.dependency_overrides[get_db] = override_get_db
    try:
        client = TestClient(app)
        response = client.get("/api/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    payload = response.json()
    assert payload["status"] == "degraded"
    assert payload["database"] == "error"
