"""Phase 4 (Scale) — loyalty: balance, tiers, history (customer) and
the server-side rate settings (Super Admin)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_super_admin
from app.models import PlatformSetting, User
from app.services import loyalty as loyalty_service

router = APIRouter(tags=["loyalty"])


@router.get("/loyalty/me")
def my_loyalty(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return loyalty_service.account_out(db, user.id)


@router.get("/loyalty/settings")
def loyalty_settings(user=Depends(require_super_admin), db: Session = Depends(get_db)):
    return {k: loyalty_service.get_setting(db, k) for k in loyalty_service.DEFAULTS}


@router.patch("/loyalty/settings")
def update_loyalty_settings(data: dict, user=Depends(require_super_admin),
                            db: Session = Depends(get_db)):
    allowed = set(loyalty_service.DEFAULTS)
    updated = {}
    for key, value in data.items():
        if key not in allowed:
            raise HTTPException(status_code=400, detail=f"Unknown loyalty setting: {key}")
        value = int(value)
        if value <= 0:
            raise HTTPException(status_code=400, detail=f"{key} must be positive")
        row = db.query(PlatformSetting).filter_by(key=key).first()
        if not row:
            row = PlatformSetting(key=key, value=str(value))
            db.add(row)
        else:
            row.value = str(value)
        updated[key] = value
    db.commit()
    return updated
