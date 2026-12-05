"""Seed endpoint — dev only (ENVIRONMENT=development)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.services.seed_service import seed_demo

router = APIRouter(tags=["seed"])


@router.post("/seed")
def seed(db: Session = Depends(get_db)):
    if settings.ENVIRONMENT != "development":
        raise HTTPException(status_code=403, detail="Seed is dev-only")
    return seed_demo(db)
