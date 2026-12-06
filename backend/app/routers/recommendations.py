"""Phase 3 Personalised promotions — GET /recommendations/personalised.

Computed from the customer's real order history (see
services/recommendations.py). No history -> popular/zone fallback.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import User
from app.services import recommendations as recs

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.get("/personalised")
def personalised(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return recs.personalised_recommendations(db, user.id)
