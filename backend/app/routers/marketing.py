"""Phase 4 (Scale) — automated marketing campaigns (admin).

Create / list / pause / resume campaigns, run one or all, and see sends
+ redemptions per campaign. Sends are QUEUED (coupon + in-app
notification created); with no email/SMS provider configured nothing
is claimed as sent — see services/marketing.py.
"""
import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_super_admin
from app.models import MarketingCampaign, MarketingSend
from app.services import marketing as marketing_service

router = APIRouter(prefix="/admin/marketing-campaigns", tags=["marketing"])


def _out(db, c: MarketingCampaign) -> dict:
    stats = marketing_service.campaign_stats(db, c)
    return {"id": c.id, "name": c.name, "rule_type": c.rule_type,
            "audience": json.loads(c.audience_json or "{}"),
            "status": c.status, "sends": stats["sends"],
            "queued": stats["queued"], "redemptions": stats["redemptions"],
            "created_at": c.created_at.isoformat() if c.created_at else None}


@router.get("")
def list_campaigns(user=Depends(require_super_admin), db: Session = Depends(get_db)):
    rows = db.query(MarketingCampaign).order_by(MarketingCampaign.id.desc()).all()
    return [_out(db, c) for c in rows]


@router.post("", status_code=201)
def create_campaign(data: dict, user=Depends(require_super_admin),
                    db: Session = Depends(get_db)):
    if data.get("rule_type") not in marketing_service.RULE_TYPES:
        raise HTTPException(status_code=400,
                            detail=f"rule_type must be one of {marketing_service.RULE_TYPES}")
    audience = data.get("audience") or {}
    if not isinstance(audience, dict):
        raise HTTPException(status_code=400, detail="audience must be an object")
    campaign = MarketingCampaign(
        name=data.get("name") or f"{data['rule_type']} campaign",
        rule_type=data["rule_type"],
        audience_json=json.dumps(audience),
        status="active", created_by=user.id)
    db.add(campaign)
    db.commit()
    db.refresh(campaign)
    return _out(db, campaign)


@router.patch("/{cid}")
def update_campaign(cid: int, data: dict, user=Depends(require_super_admin),
                    db: Session = Depends(get_db)):
    campaign = db.get(MarketingCampaign, cid)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if "name" in data:
        campaign.name = data["name"]
    if "status" in data:
        if data["status"] not in ("active", "paused"):
            raise HTTPException(status_code=400, detail="status must be active or paused")
        campaign.status = data["status"]
    if "audience" in data:
        if not isinstance(data["audience"], dict):
            raise HTTPException(status_code=400, detail="audience must be an object")
        campaign.audience_json = json.dumps(data["audience"])
    db.commit()
    db.refresh(campaign)
    return _out(db, campaign)


@router.post("/{cid}/run")
def run_campaign(cid: int, user=Depends(require_super_admin), db: Session = Depends(get_db)):
    campaign = db.get(MarketingCampaign, cid)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    return marketing_service.run_campaign(db, campaign)


@router.get("/{cid}/sends")
def campaign_sends(cid: int, user=Depends(require_super_admin), db: Session = Depends(get_db)):
    campaign = db.get(MarketingCampaign, cid)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    rows = (db.query(MarketingSend).filter_by(campaign_id=cid)
            .order_by(MarketingSend.id.desc()).limit(100).all())
    return [{"id": s.id, "user_id": s.user_id, "coupon_id": s.coupon_id,
             "period_key": s.period_key, "status": s.status,
             "created_at": s.created_at.isoformat() if s.created_at else None}
            for s in rows]
