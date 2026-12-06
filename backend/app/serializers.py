"""Serializers — model -> JSON dicts (keeps routers thin)."""
import json
from datetime import datetime


def _iso(v):
    if isinstance(v, datetime):
        return v.isoformat()
    if hasattr(v, "isoformat"):
        return v.isoformat()
    return v


def user_out(u):
    return {"id": u.id, "email": u.email, "phone": u.phone, "full_name": u.full_name,
            "role": u.role, "city_id": getattr(u, "city_id", None),
            "is_active": u.is_active,
            "terms_version": getattr(u, "terms_version", None),
            "terms_accepted_at": _iso(getattr(u, "terms_accepted_at", None)),
            "created_at": _iso(u.created_at)}


def city_out(c):
    return {"id": c.id, "name": c.name, "state": c.state, "is_active": c.is_active,
            "created_at": _iso(c.created_at)}


def kam_mapping_out(m):
    return {"id": m.id, "kam_user_id": m.kam_user_id, "restaurant_id": m.restaurant_id,
            "assigned_by": m.assigned_by, "is_active": m.is_active,
            "created_at": _iso(m.created_at)}


def menu_item_out(m):
    return {"id": m.id, "restaurant_id": m.restaurant_id, "category_id": m.category_id,
            "name": m.name, "description": m.description, "price_paise": m.price_paise,
            "cost_price_paise": getattr(m, "cost_price_paise", None),
            "is_veg": m.is_veg, "is_available": m.is_available,
            "prep_time_minutes": m.prep_time_minutes, "image_url": m.image_url}


def restaurant_out(r, menu_items=None, hours=None, outlets=None):
    d = {"id": r.id, "owner_id": r.owner_id, "name": r.name, "description": r.description,
         "cuisine_type": r.cuisine_type, "city": r.city, "city_id": getattr(r, "city_id", None),
         "area": r.area, "address": r.address,
         "phone": r.phone, "email": r.email, "latitude": r.latitude, "longitude": r.longitude,
         "image_url": r.image_url, "is_veg": r.is_veg, "is_verified": r.is_verified,
         "is_active": r.is_active,
         "fssai_license_number": getattr(r, "fssai_license_number", None),
         "fssai_valid_until": _iso(getattr(r, "fssai_valid_until", None)),
         "fssai_document_url": getattr(r, "fssai_document_url", None),
         "gstin": getattr(r, "gstin", None),
         "verification_status": getattr(r, "verification_status", "pending"),
         "accepts_orders": getattr(r, "accepts_orders", True),
         "verified_by": getattr(r, "verified_by", None),
         "verified_at": _iso(getattr(r, "verified_at", None)),
         "rejection_reason": getattr(r, "rejection_reason", None),
         "avg_prep_time_minutes": r.avg_prep_time_minutes,
         "slot_duration_minutes": r.slot_duration_minutes,
         "default_slot_capacity": r.default_slot_capacity,
         "terms_version": getattr(r, "terms_version", None),
         "terms_accepted_at": _iso(getattr(r, "terms_accepted_at", None)),
         "rating": r.rating, "rating_count": r.rating_count}
    if menu_items is not None:
        d["menu_items"] = [menu_item_out(m) for m in menu_items]
    if hours is not None:
        d["hours"] = [{"day_of_week": h.day_of_week, "open_time": h.open_time,
                       "close_time": h.close_time, "is_closed": h.is_closed} for h in hours]
    if outlets is not None:
        d["outlets"] = [{"id": o.id, "name": o.name, "address": o.address, "city": o.city,
                         "phone": o.phone, "is_active": o.is_active,
                         "pickup_counter": getattr(o, "pickup_counter", None),
                         "pickup_instructions": getattr(o, "pickup_instructions", None),
                         "slot_capacity": getattr(o, "slot_capacity", 10),
                         "max_concurrent_orders": getattr(o, "max_concurrent_orders", 10),
                         "max_orders_per_15min": getattr(o, "max_orders_per_15min", 5)}
                        for o in outlets]
    return d


def cart_out(c):
    return {"id": c.id, "user_id": c.user_id, "restaurant_id": c.restaurant_id,
            "status": c.status,
            "items": [{"id": i.id, "menu_item_id": i.menu_item_id, "quantity": i.quantity,
                       "customisations": json.loads(i.customisations) if i.customisations else None,
                       "unit_price_paise": i.unit_price_paise} for i in c.items]}


def order_out(o, pickup_otp=None, item_customisations=None):
    d = {"id": o.id, "user_id": o.user_id, "restaurant_id": o.restaurant_id,
         "outlet_id": o.outlet_id, "cart_id": o.cart_id, "pickup_slot_id": o.pickup_slot_id,
         "pickup_mode": getattr(o, "pickup_mode", "quick"),
         "scheduled_pickup_at": _iso(getattr(o, "scheduled_pickup_at", None)),
         "status": o.status, "payment_status": o.payment_status,
         "payment_method": o.payment_method, "subtotal_paise": o.subtotal_paise,
         "discount_paise": getattr(o, "discount_paise", 0) or 0,
         "coupon_code": getattr(o, "coupon_code", None),
         "offer_id": getattr(o, "offer_id", None),
         "discount_funding_source": getattr(o, "discount_funding_source", "restaurant_funded"),
         "points_earned": getattr(o, "points_earned", 0) or 0,
         "points_redeemed": getattr(o, "points_redeemed", 0) or 0,
         "points_discount_paise": getattr(o, "points_discount_paise", 0) or 0,
         "source": getattr(o, "source", "nahiq"),
         "gst_paise": o.gst_paise, "total_paise": o.total_paise,
         "idempotency_key": o.idempotency_key,
         "rejection_reason": o.rejection_reason, "cancellation_reason": o.cancellation_reason,
         "created_at": _iso(o.created_at), "updated_at": _iso(o.updated_at),
         "items": [{"id": i.id, "menu_item_id": i.menu_item_id,
                    "item_name": i.item_name_snapshot, "unit_price_paise": i.unit_price_paise,
                    "quantity": i.quantity, "line_total_paise": i.line_total_paise,
                    "customisations": json.loads(i.customisations) if i.customisations else None,
                    "customisation_snapshots": (item_customisations or {}).get(i.id, [])}
                   for i in o.items]}
    if pickup_otp is not None:
        d["pickup_otp"] = pickup_otp
    return d


def slot_out(s, earliest=None):
    return {"id": s.id, "restaurant_id": s.restaurant_id, "date": _iso(s.date),
            "start_time": s.start_time, "end_time": s.end_time, "capacity": s.capacity,
            "reserved_count": s.reserved_count, "remaining": max(0, s.capacity - s.reserved_count),
            "is_available": s.is_active and s.reserved_count < s.capacity,
            "earliest_pickup_time": earliest}


def plan_out(p):
    ent = {}
    if getattr(p, "entitlements", None):
        try:
            ent = json.loads(p.entitlements)
        except (ValueError, TypeError):
            ent = {}
    monthly = getattr(p, "monthly_price_paise", None) or p.price_paise
    annual = getattr(p, "annual_price_paise", None) or monthly * 12
    return {"id": p.id, "name": p.name, "code": getattr(p, "code", None) or p.name.lower(),
            "price_paise": monthly, "monthly_price_paise": monthly,
            "annual_price_paise": annual,
            "is_recommended": bool(getattr(p, "is_recommended", False)),
            "entitlements": ent,
            "billing_interval": p.billing_interval, "max_outlets": p.max_outlets,
            "max_menu_items": p.max_menu_items,
            "features": json.loads(p.features) if p.features else [],
            "is_active": p.is_active}


def subscription_out(s, plan=None):
    return {"id": s.id, "restaurant_id": s.restaurant_id, "plan_id": s.plan_id,
            "plan": plan_out(plan) if plan else None,
            "status": s.status,
            "billing_cycle": getattr(s, "billing_cycle", "monthly"),
            "outlet_count_at_billing": getattr(s, "outlet_count_at_billing", 1),
            "discount_percent": getattr(s, "discount_percent", 0),
            "is_founding_offer": bool(getattr(s, "is_founding_offer", False)),
            "founding_slot_number": getattr(s, "founding_slot_number", None),
            "trial_ends_at": _iso(getattr(s, "trial_ends_at", None)),
            "price_locked_until": _iso(getattr(s, "price_locked_until", None)),
            "current_period_start": _iso(getattr(s, "current_period_start", None)),
            "current_period_end": _iso(getattr(s, "current_period_end", None)),
            "cancel_at_period_end": bool(getattr(s, "cancel_at_period_end", False)),
            "auto_renew": s.auto_renew,
            "started_at": _iso(s.started_at), "ends_at": _iso(s.ends_at)}
