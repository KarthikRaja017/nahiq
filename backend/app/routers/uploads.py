"""Supabase Storage signed uploads — Option A (no service-role key on the
client).

The browser never sees the service key: it asks this endpoint for a
signed upload URL, PUTs the file straight to Supabase Storage, and then
uses the public URL. When Supabase is not configured (no
``SUPABASE_URL`` / ``SUPABASE_SERVICE_ROLE_KEY``), the endpoint answers
503 with a clear message — the frontend then falls back to a plain URL
input. The service key is never returned, logged or included in errors.
"""
import uuid

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import can_access_restaurant, get_current_user
from app.models import User
from app.schemas import UploadSignIn

router = APIRouter(prefix="/uploads", tags=["uploads"])

MAX_BYTES = 5 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
PDF_TYPE = "application/pdf"
KIND_DIRS = {"menu": "menu", "logo": "logo", "cover": "cover", "fssai": "docs",
             "gallery": "gallery", "product": "menu", "variant": "menu",
             "addon": "menu", "banner": "banners", "offer": "offers",
             "cuisine": "cuisines", "zone": "zones"}


def _clean_filename(filename: str) -> str:
    return "".join(c for c in (filename or "file").replace(" ", "_")
                   if c.isalnum() or c in ("-", "_", "."))[:80] or "file"


@router.post("/sign")
def sign_upload(data: UploadSignIn, user: User = Depends(get_current_user),
                db: Session = Depends(get_db)):
    # Scope: the restaurant's owner/staff, a mapped KAM, the City Manager
    # of its city, or Super Admin — the same scope as other restaurant
    # writes. Customers get 403.
    if not can_access_restaurant(db, user, data.restaurant_id):
        raise HTTPException(status_code=403, detail="Not allowed to upload for this restaurant")
    if data.size_bytes > MAX_BYTES:
        raise HTTPException(status_code=400, detail="File is too large — maximum 5 MB")
    if data.kind == "fssai":
        if data.content_type != PDF_TYPE:
            raise HTTPException(status_code=400,
                                detail="FSSAI certificates must be a PDF")
        ext = "pdf"
    elif data.content_type in IMAGE_TYPES:
        ext = IMAGE_TYPES[data.content_type]
    else:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG or WebP images are accepted (PDF only for FSSAI certificates)")
    if data.kind == "fssai":
        path = f"restaurants/{data.restaurant_id}/docs/fssai-{uuid.uuid4().hex}.{ext}"
    else:
        path = (f"restaurants/{data.restaurant_id}/{KIND_DIRS[data.kind]}/"
                f"{uuid.uuid4().hex}.{ext}")
    bucket = settings.SUPABASE_STORAGE_BUCKET
    base_url = (settings.SUPABASE_URL or "").rstrip("/")
    service_key = settings.SUPABASE_SERVICE_ROLE_KEY
    if not base_url or not service_key:
        raise HTTPException(status_code=503, detail="storage not configured")
    # Supabase Storage signed-upload API (service key, server-side only).
    try:
        resp = httpx.post(
            f"{base_url}/storage/v1/object/upload/sign/{bucket}/{path}",
            headers={"apikey": service_key, "Authorization": f"Bearer {service_key}",
                     "Content-Type": "application/json"},
            json={"expiresIn": 3600}, timeout=15.0)
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Storage service unreachable")
    if resp.status_code >= 400:
        raise HTTPException(status_code=502, detail="Storage service rejected the upload request")
    signed = resp.json().get("signedURL") or resp.json().get("signedUrl") or ""
    signed_url = signed if signed.startswith("http") else f"{base_url}/storage/v1{signed}"
    public_url = f"{base_url}/storage/v1/object/public/{bucket}/{path}"
    return {"signed_url": signed_url, "path": path, "public_url": public_url,
            "bucket": bucket, "filename": _clean_filename(data.filename)}
