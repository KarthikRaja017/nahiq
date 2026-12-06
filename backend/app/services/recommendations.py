"""Phase 3 Personalised promotions — computed from REAL order history,
never fabricated.

Signals (from the customer's own non-cancelled orders):
  * most-ordered dish names -> "Because you ordered Biryani"
  * most-ordered cuisines (restaurant.cuisine_type) and restaurants
  * order frequency (orders in the last 30 days)
Offers surfaced are live offers for those restaurants / platform offers
whose restaurant cuisine matches, plus targeted lapsed/inactive offers
the customer is actually eligible for (see services/offers.py).
No history -> fall back to popular offers: live offers of the most-ordered
restaurants platform-wide, then any live platform offer.
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import MenuItem, Offer, Order, OrderItem, Restaurant
from app.services.offers import offer_is_live, offer_out, user_is_target_eligible

DAYS_ACTIVE_WINDOW = 30


def _history(db: Session, user_id: int) -> dict:
    orders = (db.query(Order).filter_by(user_id=user_id)
              .filter(Order.status.notin_(["CANCELLED", "REJECTED"])).all())
    dish_counts: dict[str, int] = {}
    cuisine_counts: dict[str, int] = {}
    restaurant_counts: dict[int, int] = {}
    last_order_at = None
    for o in orders:
        if last_order_at is None or (o.created_at and o.created_at > last_order_at):
            last_order_at = o.created_at
        restaurant_counts[o.restaurant_id] = restaurant_counts.get(o.restaurant_id, 0) + 1
        r = db.get(Restaurant, o.restaurant_id)
        if r and r.cuisine_type:
            for c in r.cuisine_type.split(","):
                c = c.strip()
                if c:
                    cuisine_counts[c] = cuisine_counts.get(c, 0) + 1
        for oi in o.items:
            if oi.item_name_snapshot:
                dish_counts[oi.item_name_snapshot] = dish_counts.get(oi.item_name_snapshot, 0) + 1
    recent = sum(1 for o in orders
                 if o.created_at and o.created_at.replace(tzinfo=timezone.utc)
                 >= datetime.now(timezone.utc) - timedelta(days=DAYS_ACTIVE_WINDOW))
    return {"orders": orders, "dish_counts": dish_counts,
            "cuisine_counts": cuisine_counts,
            "restaurant_counts": restaurant_counts,
            "last_order_at": last_order_at, "recent_orders": recent,
            "total_orders": len(orders)}


def _live_offers(db: Session) -> list[Offer]:
    now = datetime.now(timezone.utc)
    return [o for o in db.query(Offer).filter_by(is_active=True).all()
            if offer_is_live(o, now)]


def personalised_recommendations(db: Session, user_id: int) -> dict:
    hist = _history(db, user_id)
    offers = _live_offers(db)
    reasons: list[str] = []
    surfaced: list[dict] = []

    def _add(offer: Offer, reason: str):
        if offer.id in {s["id"] for s in surfaced}:
            return
        if not user_is_target_eligible(db, offer, user_id):
            return
        d = offer_out(offer)
        d["reason"] = reason
        surfaced.append(d)
        if reason not in reasons:
            reasons.append(reason)

    if hist["total_orders"]:
        top_dishes = sorted(hist["dish_counts"].items(), key=lambda kv: -kv[1])[:3]
        top_cuisines = sorted(hist["cuisine_counts"].items(), key=lambda kv: -kv[1])[:3]
        top_restaurants = sorted(hist["restaurant_counts"].items(), key=lambda kv: -kv[1])[:3]
        top_rest_ids = {rid for rid, _ in top_restaurants}
        # Offers from restaurants the customer actually ordered from.
        for o in offers:
            if o.restaurant_id in top_rest_ids:
                dish = top_dishes[0][0] if top_dishes else None
                _add(o, f"Because you ordered from here before"
                        + (f" — your favourite dish is {dish}" if dish else ""))
        # Offers whose restaurant serves a favourite cuisine.
        rest_by_id = {r.id: r for r in
                      db.query(Restaurant).filter(
                          Restaurant.id.in_([o.restaurant_id for o in offers
                                             if o.restaurant_id])).all()}
        for o in offers:
            r = rest_by_id.get(o.restaurant_id) if o.restaurant_id else None
            if r and r.cuisine_type:
                for cuisine, _ in top_cuisines:
                    if cuisine.lower() in r.cuisine_type.lower():
                        _add(o, f"Because you ordered {cuisine}")
                        break
        # Platform (NahiQ-funded) offers, incl. targeted lapsed offers.
        for o in offers:
            if o.restaurant_id is None:
                label = ("Welcome back — a treat for returning" if o.target_audience in ("lapsed", "inactive")
                         else "Picked for you")
                _add(o, label)
        if top_dishes:
            headline = f"Because you ordered {top_dishes[0][0]}"
        elif top_cuisines:
            headline = f"Because you love {top_cuisines[0][0]}"
        else:
            headline = "Picked for you"
    else:
        headline = "Popular near you"
        reasons.append("You have no orders yet — here are the most popular offers")
        # Fallback: offers of the most-ordered restaurants platform-wide.
        popular = (db.query(Order.restaurant_id, func.count(Order.id).label("n"))
                   .filter(Order.status.notin_(["CANCELLED", "REJECTED"]))
                   .group_by(Order.restaurant_id).order_by(func.count(Order.id).desc())
                   .limit(5).all())
        popular_ids = [p.restaurant_id for p in popular]
        for o in offers:
            if o.restaurant_id in popular_ids:
                _add(o, "Popular with other NahiQ customers")
        for o in offers:
            if o.restaurant_id is None:
                _add(o, "Popular NahiQ promotion")
        if not surfaced:  # last resort: any live offer, honestly labelled
            for o in offers[:5]:
                _add(o, "Popular NahiQ promotion")

    return {
        "headline": headline,
        "reasons": reasons,
        "total_orders": hist["total_orders"],
        "orders_last_30_days": hist["recent_orders"],
        "top_dishes": [{"name": n, "orders": c}
                       for n, c in sorted(hist["dish_counts"].items(), key=lambda kv: -kv[1])[:5]],
        "top_cuisines": [{"name": n, "orders": c}
                         for n, c in sorted(hist["cuisine_counts"].items(), key=lambda kv: -kv[1])[:5]],
        "top_restaurants": [{"restaurant_id": rid, "orders": c}
                            for rid, c in sorted(hist["restaurant_counts"].items(), key=lambda kv: -kv[1])[:5]],
        "last_order_at": hist["last_order_at"].isoformat() if hist["last_order_at"] else None,
        "offers": surfaced[:10],
        "has_history": hist["total_orders"] > 0,
    }
