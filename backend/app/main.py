"""NahiQ API — FastAPI + SQLAlchemy 2.x. Base URL http://localhost:8000.

Phase 4 production guards (in lifespan): with ENVIRONMENT=production the
app refuses to start on a weak/default JWT_SECRET, and requires
CORS_ORIGINS to be set. /payments/{id}/simulate-paid is already gated
to development only in routers/payments.py — verified, not changed here.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine, sync_sqlite_schema
from app.core.rate_limit import limiter
from app.routers import (admin, advertising, analytics, auth, carts, coupons,
                         customers, customisations, discovery, group_orders,
                         images, integrations, loyalty, marketing, notifications, offers, orders, outlets, payments,
                         pickup, recommendations, restaurants, reports, reviews, seed, settlements,
                         subscriptions, uploads, waitlist, zones)
from app.services.advertising import ensure_ad_packages
from app.services.seed_service import ensure_plans

WEAK_SECRETS = {"", "dev-secret-change-me", "dev-only-secret-change-in-production",
                "change-me", "test-secret", "secret"}


def _check_production_guards() -> None:
    if settings.ENVIRONMENT != "production":
        return
    if len(settings.JWT_SECRET) < 32 or settings.JWT_SECRET in WEAK_SECRETS:
        raise RuntimeError(
            "Refusing to start in production: JWT_SECRET is weak or default. "
            "Set a random secret of at least 32 characters.")
    if not settings.CORS_ORIGINS.strip():
        raise RuntimeError(
            "Refusing to start in production: CORS_ORIGINS is not set. "
            "Set it to the comma-separated list of allowed frontend origins.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    _check_production_guards()
    Base.metadata.create_all(bind=engine)
    sync_sqlite_schema(engine)
    db = SessionLocal()
    try:
        ensure_plans(db)
        ensure_ad_packages(db)
        db.commit()
    finally:
        db.close()
    yield


app = FastAPI(title="NahiQ API", version="0.1.0", lifespan=lifespan,
              description="Pickup-first restaurant discovery and advance-ordering platform (India).")

# CORS: strict allow-list from env in production; open in dev only.
_cors_origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins if _cors_origins else ["*"],
    allow_credentials=bool(_cors_origins),
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)

# slowapi rate limiting (Phase 4): per-IP limits on auth + order creation.
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.include_router(auth.router, prefix="/api/v1")
# Discovery BEFORE restaurants: /restaurants/nearby and /restaurants/along-route
# must not be swallowed by /restaurants/{rid}.
app.include_router(discovery.router, prefix="/api/v1")
app.include_router(restaurants.router, prefix="/api/v1")
# customers BEFORE carts: /carts/me must win over /carts/{cid} (Starlette
# returns 422 on the int conversion instead of falling through).
app.include_router(customers.router, prefix="/api/v1")
app.include_router(carts.router, prefix="/api/v1")
app.include_router(coupons.router, prefix="/api/v1")
app.include_router(offers.router, prefix="/api/v1")
app.include_router(advertising.router, prefix="/api/v1")
app.include_router(waitlist.router, prefix="/api/v1")
app.include_router(pickup.router, prefix="/api/v1")
app.include_router(orders.router, prefix="/api/v1")
app.include_router(payments.router, prefix="/api/v1")
app.include_router(settlements.router, prefix="/api/v1")
app.include_router(subscriptions.router, prefix="/api/v1")
app.include_router(admin.router, prefix="/api/v1")
app.include_router(analytics.router, prefix="/api/v1")
app.include_router(reviews.router, prefix="/api/v1")
app.include_router(notifications.router, prefix="/api/v1")
app.include_router(seed.router, prefix="/api/v1")
app.include_router(uploads.router, prefix="/api/v1")
# Phase 1: customisations, zones/capacity, image metadata.
app.include_router(customisations.router, prefix="/api/v1")
app.include_router(zones.router, prefix="/api/v1")
app.include_router(images.router, prefix="/api/v1")
app.include_router(group_orders.router, prefix="/api/v1")
app.include_router(recommendations.router, prefix="/api/v1")
# Phase 4 (Scale): outlets, loyalty, reports, integrations, marketing.
app.include_router(outlets.router, prefix="/api/v1")
app.include_router(loyalty.router, prefix="/api/v1")
app.include_router(reports.router, prefix="/api/v1")
app.include_router(integrations.router, prefix="/api/v1")
app.include_router(marketing.router, prefix="/api/v1")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/")
def root():
    return {"service": "nahiq-api", "docs": "/docs", "health": "/health"}
