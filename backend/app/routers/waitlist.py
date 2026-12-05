"""Waitlist (Phase 4) — marketing launch list in Postgres, replacing
apps/web data/signups.json. POST /api/v1/waitlist is public (no auth);
the web /api/notify route proxies to it when NEXT_PUBLIC_API_URL is set."""
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import WaitlistSignup
from app.schemas import WaitlistIn

router = APIRouter(tags=["waitlist"])


@router.post("/waitlist")
def join_waitlist(data: WaitlistIn, db: Session = Depends(get_db)):
    existing = db.query(WaitlistSignup).filter_by(email=data.email.lower()).first()
    if existing:
        return JSONResponse(
            status_code=200,
            content={"ok": True,
                     "message": "You're already on the launch list — we'll email you when NahiQ goes live."})
    db.add(WaitlistSignup(email=data.email.lower(), source=data.source))
    db.commit()
    return JSONResponse(
        status_code=201,
        content={"ok": True,
                 "message": "You're on the launch list. We'll email you when NahiQ goes live."})
