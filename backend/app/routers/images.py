"""Phase 1 image metadata — records for files uploaded through the
signed-upload flow (POST /uploads/sign).

Private files are never served via public URLs: ``is_public=False``
assets return only their storage path, and the client must request a
signed read URL (not implemented until Supabase storage is configured —
see routers/uploads.py, which 503s when unconfigured).
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import SUPER_ADMIN, can_access_restaurant, get_current_user
from app.models import ImageAsset, User
from app.schemas import ImageAssetIn

router = APIRouter(prefix="/images", tags=["images"])

KINDS = {"logo", "cover", "gallery", "product", "category", "variant", "addon",
         "banner", "offer", "ad", "cuisine", "zone"}
OWNER_TYPES = {"restaurant", "menu_item", "coupon", "zone", "platform"}


def _asset_out(a: ImageAsset) -> dict:
    return {"id": a.id, "owner_type": a.owner_type, "owner_id": a.owner_id,
            "kind": a.kind, "storage_path": a.storage_path,
            "url": a.url if a.is_public else None,
            "width": a.width, "height": a.height, "alt_text": a.alt_text,
            "sort_order": a.sort_order, "is_public": a.is_public}


def _can_manage(user: User, data: ImageAssetIn, db: Session) -> bool:
    if user.role == SUPER_ADMIN:
        return True
    if data.owner_type == "restaurant":
        try:
            return can_access_restaurant(db, user, int(data.owner_id))
        except ValueError:
            return False
    return False


@router.get("")
def list_images(owner_type: str, owner_id: str, kind: str | None = None,
                db: Session = Depends(get_db)):
    if owner_type not in OWNER_TYPES:
        raise HTTPException(status_code=400, detail="Invalid owner_type")
    query = db.query(ImageAsset).filter_by(owner_type=owner_type, owner_id=str(owner_id))
    if kind:
        if kind not in KINDS:
            raise HTTPException(status_code=400, detail="Invalid kind")
        query = query.filter_by(kind=kind)
    return [_asset_out(a) for a in query.order_by(ImageAsset.sort_order).all()]


@router.post("", status_code=201)
def create_image(data: ImageAssetIn, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    if data.kind not in KINDS:
        raise HTTPException(status_code=400, detail="Invalid kind")
    if data.owner_type not in OWNER_TYPES:
        raise HTTPException(status_code=400, detail="Invalid owner_type")
    if not _can_manage(user, data, db):
        raise HTTPException(status_code=403, detail="Not allowed to add images for this owner")
    a = ImageAsset(**data.model_dump())
    db.add(a)
    db.commit()
    db.refresh(a)
    return _asset_out(a)


@router.delete("/{aid}")
def delete_image(aid: str, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    a = db.get(ImageAsset, aid)
    if not a:
        raise HTTPException(status_code=404, detail="Image not found")
    if not _can_manage(user, ImageAssetIn(owner_type=a.owner_type, owner_id=a.owner_id,
                                           kind=a.kind, storage_path=a.storage_path), db):
        raise HTTPException(status_code=403, detail="Not allowed to delete this image")
    db.delete(a)
    db.commit()
    return {"deleted": True, "id": aid}


@router.get("/banners")
def list_platform_banners(db: Session = Depends(get_db)):
    """Home banners + cuisine/zone images managed by the platform
    (Super Admin). Public read — the mobile home carousel uses this."""
    rows = (db.query(ImageAsset)
            .filter(ImageAsset.owner_type == "platform",
                    ImageAsset.kind.in_(("banner", "cuisine", "zone")))
            .order_by(ImageAsset.sort_order).all())
    return [_asset_out(a) for a in rows]


@router.post("/banners", status_code=201)
def create_platform_banner(data: ImageAssetIn, user: User = Depends(get_current_user),
                           db: Session = Depends(get_db)):
    if user.role != SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Only a Super Admin manages platform banners")
    if data.owner_type != "platform" or data.kind not in ("banner", "cuisine", "zone"):
        raise HTTPException(status_code=400,
                            detail="Platform banners need owner_type=platform and kind banner|cuisine|zone")
    a = ImageAsset(**data.model_dump())
    db.add(a)
    db.commit()
    db.refresh(a)
    return _asset_out(a)
