from typing import Annotated

from fastapi import Depends, FastAPI, status
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import check_database_connection, get_db
from app.modules.auth.router import router as auth_router
from app.modules.debts.router import dashboard_router, debts_router, history_router, stats_router
from app.modules.expenses.router import router as expenses_router
from app.modules.guests.router import admin_router as admin_guests_router
from app.modules.guests.router import router as guests_router
from app.modules.offsets.router import router as offsets_router
from app.modules.payments.router import debt_payments_router, payments_router
from app.modules.recurring.router import router as recurring_router
from app.modules.users.router import directory_router as users_directory_router
from app.modules.users.router import router as admin_users_router


def create_app() -> FastAPI:
    settings = get_settings()

    application = FastAPI(
        title=f"{settings.app_name} API",
        version="0.1.0",
        docs_url="/api/docs" if settings.effective_env != "production" else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if settings.effective_env != "production" else None,
    )

    application.include_router(auth_router)
    application.include_router(users_directory_router)
    application.include_router(admin_users_router)
    application.include_router(guests_router)
    application.include_router(admin_guests_router)
    application.include_router(expenses_router)
    application.include_router(debts_router)
    application.include_router(debt_payments_router)
    application.include_router(payments_router)
    application.include_router(offsets_router)
    application.include_router(recurring_router)
    application.include_router(dashboard_router)
    application.include_router(history_router)
    application.include_router(stats_router)

    @application.get("/api/health", tags=["health"])
    def healthcheck(db: Annotated[Session, Depends(get_db)]) -> JSONResponse:
        try:
            db_ok = check_database_connection(db)
        except SQLAlchemyError:
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={
                    "status": "degraded",
                    "service": settings.app_name.lower(),
                    "environment": settings.effective_env,
                    "database": "error",
                },
            )

        if not db_ok:
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={
                    "status": "degraded",
                    "service": settings.app_name.lower(),
                    "environment": settings.effective_env,
                    "database": "error",
                },
            )

        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "status": "ok",
                "service": settings.app_name.lower(),
                "environment": settings.effective_env,
                "database": "ok",
            },
        )

    return application


app = create_app()
