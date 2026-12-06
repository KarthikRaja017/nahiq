"""Advertising (Phase 2) — separate from subscriptions.

Owners: pick a package (data — GET /advertising/packages), outlet/zone/
dates, upload a creative (signed upload + preview), submit for approval,
pay (demo path, clearly labelled; the live gateway path returns 503
without keys, reusing the payment structure), then watch status +
real impressions / clicks / menu visits.

No campaign goes live without admin approval (POST /admin/ads/{id}/review).
No ads appear in cart, checkout, payment or order-tracking screens —
only Home / Explore / restaurant pages, labelled "Sponsored".
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (SUPER_ADMIN, can_access_restaurant, get_current_user,
                           log_audit, require_restaurant_access,
                           require_super_admin)
from app.models import AdCampaign, AdPackage, User
from app.schemas import (AdCampaignCreate, AdCampaignReviewIn, AdEventIn,
                         AdPackageIn, AdPackageUpdate)
from app.services import advertising as ads

router = APIRouter(tags=["advertising"])


# ---------- Packages (data, not UI constants) ----------

@router.get("/advertising/packages")
def list_packages(db: Session = Depends(get_db)):
    ads.ensure_ad_packages(db)
    rows = db.query(AdPackage).filter_by(is_active=True).order_by(AdPackage.id).all()
    return [ads.package_out(p) for p in rows]


@router.post("/advertising/packages", status_code=201)
def create_package(data: AdPackageIn, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    require_super_admin(user)
    if db.query(AdPackage).filter_by(code=data.code).first():
        raise HTTPException(status_code=400, detail=f"Package '{data.code}' already exists")
    pkg = AdPackage(**data.model_dump())
    db.add(pkg)
    log_audit(db, user.id, "ad_package.create", "ad_package", None, {"code": data.code})
    db.commit()
    db.refresh(pkg)
    return ads.package_out(pkg)


@router.patch("/advertising/packages/{code}")
def update_package(code: str, data: AdPackageUpdate, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    require_super_admin(user)
    ads.ensure_ad_packages(db)
    pkg = db.query(AdPackage).filter_by(code=code).first()
    if not pkg:
        raise HTTPException(status_code=404, detail="Package not found")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(pkg, k, v)
    db.commit()
    db.refresh(pkg)
    return ads.package_out(pkg)


# ---------- Campaigns (owner side) ----------

@router.post("/advertising/campaigns", status_code=201)
def create_campaign(data: AdCampaignCreate, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    require_restaurant_access(data.restaurant_id, user, db)
    ads.ensure_ad_packages(db)
    pkg = db.query(AdPackage).filter_by(code=data.package_code, is_active=True).first()
    if not pkg:
        raise HTTPException(status_code=400, detail=f"Unknown or inactive package '{data.package_code}'")
    starts_at, ends_at = ads.default_dates(pkg, data.starts_at)
    # Payment: demo path while no live gateway is configured. The live
    # path is POST /payments/create-checkout, which returns 503 without
    # keys — a campaign is never marked 'paid' without a gateway record.
    payment_status = "demo" if data.demo_payment else "unpaid"
    campaign = AdCampaign(
        restaurant_id=data.restaurant_id, package_id=pkg.id,
        package_code=pkg.code, outlet_id=data.outlet_id, zone_id=data.zone_id,
        starts_at=starts_at, ends_at=ends_at,
        creative_url=data.creative_url,
        creative_storage_path=data.creative_storage_path,
        status="pending_approval", payment_status=payment_status,
        payment_reference="demo — no real money moved" if data.demo_payment else None,
        created_by=user.id)
    db.add(campaign)
    log_audit(db, user.id, "ad_campaign.submit", "ad_campaign", None,
              {"restaurant_id": data.restaurant_id, "package_code": pkg.code,
               "payment_status": payment_status})
    db.commit()
    db.refresh(campaign)
    return ads.campaign_out(db, campaign)


@router.get("/advertising/campaigns")
def list_campaigns(restaurant_id: int | None = None,
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(AdCampaign)
    if restaurant_id is not None:
        require_restaurant_access(restaurant_id, user, db)
        query = query.filter_by(restaurant_id=restaurant_id)
    elif user.role == SUPER_ADMIN:
        pass
    else:
        from app.core.deps import visible_restaurant_ids
        visible = visible_restaurant_ids(db, user)
        if visible is None:
            pass
        elif not visible:
            query = query.filter(False)
        else:
            query = query.filter(AdCampaign.restaurant_id.in_(visible))
    return [ads.campaign_out(db, c) for c in query.order_by(AdCampaign.id.desc()).all()]


@router.get("/advertising/campaigns/{cid}")
def get_campaign(cid: int, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    c = db.get(AdCampaign, cid)
    if not c:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if user.role != SUPER_ADMIN:
        require_restaurant_access(c.restaurant_id, user, db)
    return ads.campaign_out(db, c)


@router.post("/advertising/campaigns/{cid}/cancel")
def cancel_campaign(cid: int, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    c = db.get(AdCampaign, cid)
    if not c:
        raise HTTPException(status_code=404, detail="Campaign not found")
    require_restaurant_access(c.restaurant_id, user, db)
    if c.status in ("rejected", "expired", "cancelled"):
        raise HTTPException(status_code=400, detail=f"Campaign is already {c.status}")
    c.status = "cancelled"
    db.commit()
    db.refresh(c)
    return ads.campaign_out(db, c)


# ---------- Performance events (recorded from the mobile app) ----------

@router.post("/advertising/events", status_code=201)
def record_ad_event(data: AdEventIn, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    campaign = db.get(AdCampaign, data.campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    # Events are only meaningful for live campaigns; anything else is a
    # client bug, not a number to record.
    if not ads.campaign_is_live(campaign):
        raise HTTPException(status_code=400, detail="Campaign is not live — event not recorded")
    ads.record_event(db, campaign.id, campaign.restaurant_id, data.event_type, user.id)
    db.commit()
    return {"recorded": True, "campaign_id": campaign.id, "event_type": data.event_type}


@router.get("/advertising/restaurants/{rid}/live")
def live_campaign_for_restaurant(rid: int, db: Session = Depends(get_db)):
    """Public: the live campaign for a restaurant, if any — the mobile app
    uses its id to record real impression/click/menu-visit events."""
    live_ids = ads.live_campaign_restaurant_ids(db)
    if rid not in live_ids:
        return {"campaign_id": None, "restaurant_id": rid}
    camp = (db.query(AdCampaign).filter_by(restaurant_id=rid, status="active")
            .order_by(AdCampaign.id.desc()).first())
    if camp is None or not ads.campaign_is_live(camp):
        return {"campaign_id": None, "restaurant_id": rid}
    return {"campaign_id": camp.id, "restaurant_id": rid, "package_code": camp.package_code}


# ---------- Phase 3 campaign analytics ----------

@router.get("/advertising/campaigns/{cid}/analytics")
def campaign_analytics(cid: int, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    """Daily impressions/clicks/menu visits, CTR, attributed orders and
    revenue (honest attribution rule), spend vs revenue, best creative.
    Restaurant scope: the campaign's owner / staff in scope."""
    c = db.get(AdCampaign, cid)
    if not c:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if user.role != SUPER_ADMIN:
        require_restaurant_access(c.restaurant_id, user, db)
    return ads.campaign_analytics(db, c)


@router.get("/admin/ads/analytics")
def admin_campaign_analytics(restaurant_id: int | None = None,
                             user: User = Depends(get_current_user),
                             db: Session = Depends(get_db)):
    """Platform-wide campaign performance across restaurants (admin)."""
    require_super_admin(user)
    ids = [restaurant_id] if restaurant_id else None
    return ads.platform_campaign_analytics(db, ids)


# ---------- Admin approval (also exposed under /admin/ads) ----------

@router.post("/admin/ads/{cid}/review")
def review_campaign(cid: int, data: AdCampaignReviewIn,
                    user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_super_admin(user)
    c = db.get(AdCampaign, cid)
    if not c:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if c.status not in ("pending_approval", "draft"):
        raise HTTPException(status_code=400, detail=f"Campaign is already {c.status}")
    now = datetime.now(timezone.utc)
    if data.approved:
        c.status = "active" if (c.starts_at and c.starts_at.replace(tzinfo=timezone.utc) <= now) else "approved"
    else:
        if not (data.reason or "").strip():
            raise HTTPException(status_code=400, detail="A rejection reason is required")
        c.status = "rejected"
        c.review_reason = data.reason
    c.reviewed_by = user.id
    c.reviewed_at = now
    log_audit(db, user.id, "ad_campaign.approve" if data.approved else "ad_campaign.reject",
              "ad_campaign", cid, {"reason": data.reason})
    db.commit()
    db.refresh(c)
    return ads.campaign_out(db, c)


@router.get("/admin/ads")
def admin_list_campaigns(status: str | None = None,
                         user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_super_admin(user)
    query = db.query(AdCampaign)
    if status:
        query = query.filter_by(status=status)
    return [ads.campaign_out(db, c) for c in query.order_by(AdCampaign.id.desc()).all()]
