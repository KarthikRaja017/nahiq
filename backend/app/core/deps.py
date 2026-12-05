"""Reusable auth / RBAC / scope dependencies — one place, not per-route copy-paste.

Role model (clarified 2026-12-05):
  super_admin         — developer / platform owner. Platform-wide, and the ONLY
                        role that can create/manage City Managers, KAMs and
                        platform settings.
  city_manager        — "Manager": controls all accounts in ONE city (users.city_id).
  key_account_manager — "KAM": only restaurants mapped to them
                        (kam_restaurant_mappings); onboards restaurants.
  shop_owner          — only their own restaurant(s) (restaurant_users / owner_id).
  customer            — orders from their own login; no admin access.

Scope is ALWAYS enforced here, server-side. Frontend role checks are UI
convenience only and are never trusted.
"""
import json
from datetime import datetime, timezone

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models import AuditLog, City, KAMRestaurantMapping, Restaurant, RestaurantUser, User

_bearer = HTTPBearer(auto_error=False)

SUPER_ADMIN = "super_admin"
CITY_MANAGER = "city_manager"
KEY_ACCOUNT_MANAGER = "key_account_manager"
SHOP_OWNER = "shop_owner"
CUSTOMER = "customer"

# Roles that may use the admin app (apps/admin). Shop owners use apps/restaurant;
# customers use the mobile app / marketing site.
STAFF_ROLES = {SUPER_ADMIN, CITY_MANAGER, KEY_ACCOUNT_MANAGER}


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Missing Authorization header")
    payload = decode_access_token(credentials.credentials)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = db.get(User, int(payload["sub"]))
    # Suspended (is_active=False) or soft-deleted users are rejected even
    # with an otherwise valid token — this is the account-deletion /
    # suspension enforcement point.
    if not user or not user.is_active or user.deleted_at:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    # Phase 4 — revoked sessions: logout / password-reset set revoked_at on
    # the UserSession row for this token's jti; such tokens are rejected.
    # Tokens issued before Phase 4 carry no jti and are accepted until expiry.
    jti = payload.get("jti")
    if jti:
        from app.models import UserSession

        session = db.query(UserSession).filter_by(token_jti=jti).first()
        if session is not None and session.revoked_at is not None:
            raise HTTPException(status_code=401, detail="Session revoked — please log in again")
    return user


# ---------- Restaurant staff (Phase 4) ----------

# RestaurantUser roles with limited permissions: they may work the KDS /
# counter / pickup verification, but never touch payouts or billing.
LIMITED_RESTAURANT_STAFF_ROLES = {"cashier", "kds", "pickup-verifier"}
RESTAURANT_STAFF_ROLES = LIMITED_RESTAURANT_STAFF_ROLES | {"manager", "staff", "owner"}


def is_limited_restaurant_staff(db: Session, user: User, restaurant_id: int) -> bool:
    """True when the user is a member of this restaurant ONLY in a limited
    staff role (cashier/kds/pickup-verifier) — i.e. not its owner, not a
    platform staff role, and not a manager/owner member."""
    if user.role in (SUPER_ADMIN, CITY_MANAGER, KEY_ACCOUNT_MANAGER):
        return False
    if db.query(Restaurant).filter_by(id=restaurant_id, owner_id=user.id).first():
        return False
    row = (db.query(RestaurantUser).filter_by(restaurant_id=restaurant_id,
                                              user_id=user.id, is_active=True).first())
    return bool(row and row.role in LIMITED_RESTAURANT_STAFF_ROLES)


def forbid_limited_restaurant_staff(db: Session, user: User, restaurant_id: int,
                                    action: str = "this action") -> None:
    """Raise 403 when a limited restaurant staff member attempts a
    payout/billing (or staff-management) action."""
    if is_limited_restaurant_staff(db, user, restaurant_id):
        raise HTTPException(
            status_code=403,
            detail=f"Restaurant staff ({', '.join(sorted(LIMITED_RESTAURANT_STAFF_ROLES))}) "
                   f"cannot perform {action} — ask the restaurant owner")


def require_roles(*roles: str):
    def _check(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail=f"Requires role: {', '.join(roles)}")
        return user
    return _check


require_super_admin = require_roles(SUPER_ADMIN)
require_staff = require_roles(*STAFF_ROLES)


# ---------- Scope helpers ----------

def get_city(db: Session, user: User) -> City | None:
    return db.get(City, user.city_id) if user.city_id else None


def kam_mapped_ids(db: Session, kam_user_id: int) -> set[int]:
    rows = (db.query(KAMRestaurantMapping.restaurant_id)
            .filter_by(kam_user_id=kam_user_id, is_active=True).all())
    return {r[0] for r in rows}


def shop_owner_ids(db: Session, user: User) -> set[int]:
    """Restaurants a shop owner owns or is a member of."""
    member = {r[0] for r in db.query(RestaurantUser.restaurant_id)
              .filter_by(user_id=user.id, is_active=True).all()}
    owned = {r.id for r in db.query(Restaurant.id).filter_by(owner_id=user.id).all()}
    return member | owned


def visible_restaurant_ids(db: Session, user: User) -> set[int] | None:
    """Restaurant ids this user may access, or None for unrestricted (Super Admin).
    Customers get an empty set — they have no admin-side restaurant access."""
    if user.role == SUPER_ADMIN:
        return None
    if user.role == CITY_MANAGER:
        city = get_city(db, user)
        if not city:
            return set()
        query = db.query(Restaurant.id).filter(Restaurant.deleted_at.is_(None))
        # city_id is authoritative; fall back to the legacy `city` name for
        # restaurants created before a city row existed.
        rows = query.filter(
            (Restaurant.city_id == city.id)
            | ((Restaurant.city_id.is_(None)) & (Restaurant.city.ilike(city.name)))
        ).all()
        return {r[0] for r in rows}
    if user.role == KEY_ACCOUNT_MANAGER:
        return kam_mapped_ids(db, user.id)
    if user.role == SHOP_OWNER:
        return shop_owner_ids(db, user)
    return set()


def can_access_restaurant(db: Session, user: User, restaurant_id: int) -> bool:
    """Super Admin: yes. City Manager: restaurant in their city. KAM: mapped.
    Shop Owner: member/owner. Customer: no."""
    visible = visible_restaurant_ids(db, user)
    if visible is None:
        return True
    if restaurant_id in visible:
        return True
    # A restaurant created without a city_id yet: a city manager may still
    # access it if its `city` name matches their city.
    if user.role == CITY_MANAGER:
        city = get_city(db, user)
        r = db.get(Restaurant, restaurant_id)
        if city and r and r.city and r.city.lower() == city.name.lower():
            return True
    return False


def require_restaurant_access(restaurant_id: int, user: User, db: Session) -> None:
    """Restaurant A users get 403 on restaurant B's data; KAMs only see mapped
    restaurants; city managers only their city; customers never."""
    if not can_access_restaurant(db, user, restaurant_id):
        raise HTTPException(status_code=403, detail="Not allowed to access this restaurant")


def is_restaurant_member(db: Session, user: User, restaurant_id: int) -> bool:
    """Pure shop-owner membership (no admin pass-through)."""
    if db.get(Restaurant, restaurant_id) and db.query(Restaurant).filter_by(
            id=restaurant_id, owner_id=user.id).first():
        return True
    return db.query(RestaurantUser).filter_by(
        restaurant_id=restaurant_id, user_id=user.id, is_active=True).first() is not None


def can_access_order(db: Session, user: User, order) -> bool:
    if user.role == SUPER_ADMIN:
        return True
    if order.user_id == user.id:  # the customer who placed it
        return True
    return can_access_restaurant(db, user, order.restaurant_id)


def require_city_access(db: Session, user: User, city_id: int) -> None:
    """Super Admin: any city. City Manager: only their own city. Others: never."""
    if user.role == SUPER_ADMIN:
        return
    if user.role == CITY_MANAGER and user.city_id == city_id:
        return
    raise HTTPException(status_code=403, detail="Not allowed to access this city")


def scope_summary(db: Session, user: User) -> dict:
    """What the admin shell shows for the logged-in user."""
    from app.services.compliance import fssai_status

    city = get_city(db, user)
    visible = visible_restaurant_ids(db, user)
    d = {"role": user.role,
         "city_id": user.city_id,
         "city_name": city.name if city else None,
         "restaurant_ids": sorted(visible) if visible is not None else None,
         "unrestricted": visible is None}
    # Approval banner data: the restaurant portal reads verification_status
    # (and the rejection reason / FSSAI expiry) for the caller's own
    # restaurants from GET /admin/my-scope — no extra round-trip.
    if visible:
        rows = (db.query(Restaurant).filter(Restaurant.id.in_(sorted(visible)),
                                            Restaurant.deleted_at.is_(None)).all())
        d["my_restaurants"] = [{
            "id": r.id, "name": r.name, "is_verified": r.is_verified,
            "is_active": r.is_active,
            "verification_status": getattr(r, "verification_status", "pending"),
            "rejection_reason": getattr(r, "rejection_reason", None),
            "fssai_valid_until": r.fssai_valid_until.isoformat() if r.fssai_valid_until else None,
            "fssai_status": fssai_status(r),
        } for r in rows]
    else:
        d["my_restaurants"] = []
    return d


def log_audit(db: Session, actor_id: int | None, action: str, entity_type: str | None = None,
              entity_id: int | None = None, details: dict | None = None) -> None:
    db.add(AuditLog(actor_id=actor_id, action=action, entity_type=entity_type,
                    entity_id=entity_id,
                    details=json.dumps(details or {}, default=str)))
    db.flush()


def utcnow():
    return datetime.now(timezone.utc)
