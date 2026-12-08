from app.core.config import Settings
from app.main import create_app


def test_local_environment_defaults() -> None:
    settings = Settings(app_env="local", vercel=None, vercel_env=None, cookie_secure=False)
    assert settings.effective_env == "local"
    assert settings.is_serverless is False
    assert settings.cookie_secure_effective is False


def test_vercel_preview_forces_serverless_and_secure_cookies() -> None:
    settings = Settings(
        app_env="local",
        vercel="1",
        vercel_env="preview",
        cookie_secure=False,
    )
    assert settings.effective_env == "preview"
    assert settings.is_serverless is True
    assert settings.cookie_secure_effective is True


def test_production_disables_openapi_docs(monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_ENV", "production")

    from app.core.config import get_settings

    get_settings.cache_clear()
    try:
        prod_app = create_app()
        assert prod_app.docs_url is None
        assert prod_app.openapi_url is None
    finally:
        get_settings.cache_clear()


def test_alembic_prefers_direct_url_over_pooled_url() -> None:
    settings = Settings(
        database_url="postgresql://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
        database_direct_url="postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require",
    )
    assert settings.sqlalchemy_database_url.startswith("postgresql+psycopg://")
    assert "-pooler" in settings.sqlalchemy_database_url
    assert settings.alembic_database_url.startswith("postgresql+psycopg://")
    assert "-pooler" not in settings.alembic_database_url
