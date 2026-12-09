from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.debts.schemas import (
    DashboardResponse,
    DebtDetailResponse,
    DebtListResponse,
    HistoryListResponse,
    PersonalStatsResponse,
)
from app.modules.debts.service import (
    get_user_dashboard,
    get_user_debt_detail,
    get_user_stats,
    list_user_debts,
    list_user_history,
)
from app.modules.users.models import Profile

debts_router = APIRouter(prefix="/api/debts", tags=["debts"])
dashboard_router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])
history_router = APIRouter(prefix="/api/history", tags=["history"])
stats_router = APIRouter(prefix="/api/stats", tags=["stats"])


@debts_router.get("", response_model=DebtListResponse)
def get_my_debts(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    direction: Annotated[Literal["owed_to_me", "i_owe"] | None, Query()] = None,
    debt_status: Annotated[Literal["open", "settled", "cancelled"] | None, Query(alias="status")] = None,
    search: Annotated[str | None, Query(max_length=120)] = None,
) -> DebtListResponse:
    items = list_user_debts(
        db,
        current_user=current_user,
        direction=direction,
        status_filter=debt_status,
        search=search,
    )
    return DebtListResponse(items=items, total=len(items))


@debts_router.get("/{debt_id}", response_model=DebtDetailResponse)
def get_my_debt_detail(
    debt_id: UUID,
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> DebtDetailResponse:
    detail = get_user_debt_detail(db, current_user=current_user, debt_id=debt_id)
    if detail is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Deuda no encontrada",
        )
    return detail


@dashboard_router.get("", response_model=DashboardResponse)
def get_my_dashboard(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> DashboardResponse:
    return get_user_dashboard(db, current_user=current_user)


@history_router.get("", response_model=HistoryListResponse)
def get_my_history(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    category: Annotated[Literal["all", "individual", "group"], Query()] = "all",
    direction: Annotated[Literal["owed_to_me", "i_owe"] | None, Query()] = None,
    item_status: Annotated[
        Literal["open", "settled", "cancelled", "pending", "confirmed", "rejected"] | None,
        Query(alias="status"),
    ] = None,
    person: Annotated[str | None, Query(max_length=120)] = None,
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> HistoryListResponse:
    all_items = list_user_history(
        db,
        current_user=current_user,
        category=category,
        direction=direction,
        status_filter=item_status,
        person=person,
        date_from=date_from,
        date_to=date_to,
    )
    total = len(all_items)
    total_pages = max(1, (total + page_size - 1) // page_size)
    offset = (page - 1) * page_size
    paginated = all_items[offset : offset + page_size]
    return HistoryListResponse(
        items=paginated,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        has_next=page < total_pages,
        has_prev=page > 1,
    )


@stats_router.get("", response_model=PersonalStatsResponse)
def get_my_stats(
    current_user: Annotated[Profile, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
) -> PersonalStatsResponse:
    return get_user_stats(
        db,
        current_user=current_user,
        date_from=date_from,
        date_to=date_to,
    )
