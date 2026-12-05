"""Reviews — only for COLLECTED orders, by that customer.

Phase 4 — moderation: any logged-in user can report a review
(POST /reviews/{id}/report, flags it + counts reports); staff in scope
for the restaurant (or Super Admin) can hide/unhide it
(PATCH /reviews/{id}/moderate). Public listing hides hidden reviews.
"""
import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import (SUPER_ADMIN, can_access_restaurant, get_current_user,
                           log_audit)
from app.models import Order, Rating, Restaurant, Review, User
from app.schemas import ReviewCreate, ReviewModerateIn, ReviewReportIn

router = APIRouter(tags=["reviews"])


def _review_out(r: Review) -> dict:
    return {"id": r.id, "order_id": r.order_id, "restaurant_id": r.restaurant_id,
            "user_id": r.user_id, "rating": r.rating, "comment": r.comment,
            "is_flagged": bool(r.is_flagged), "is_hidden": bool(r.is_hidden),
            "reported_count": r.reported_count or 0,
            "created_at": r.created_at.isoformat() if r.created_at else None}


@router.post("/reviews", status_code=201)
def create_review(data: ReviewCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    order = db.get(Order, data.order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.user_id != user.id:
        raise HTTPException(status_code=403, detail="Only the customer who placed the order can review it")
    if order.status != "COLLECTED":
        raise HTTPException(status_code=400, detail="Only COLLECTED orders can be reviewed")
    if db.query(Review).filter_by(order_id=order.id, user_id=user.id).first():
        raise HTTPException(status_code=400, detail="Order already reviewed")
    review = Review(order_id=order.id, restaurant_id=order.restaurant_id, user_id=user.id,
                    rating=data.rating, comment=data.comment)
    db.add(review)
    db.add(Rating(restaurant_id=order.restaurant_id, user_id=user.id, order_id=order.id, rating=data.rating))
    db.flush()
    # Recompute restaurant aggregate rating (visible, non-hidden reviews).
    rows = (db.query(Review).filter_by(restaurant_id=order.restaurant_id)
            .filter(Review.is_hidden.is_(False), Review.deleted_at.is_(None)).all())
    rest = db.get(Restaurant, order.restaurant_id)
    if rest and rows:
        rest.rating = sum(r.rating for r in rows) / len(rows)
        rest.rating_count = len(rows)
    db.commit()
    db.refresh(review)
    return {"id": review.id, "order_id": review.order_id, "restaurant_id": review.restaurant_id,
            "rating": review.rating, "comment": review.comment}


@router.get("/restaurants/{rid}/reviews")
def list_reviews(rid: int, db: Session = Depends(get_db)):
    """Public listing — hidden (moderated) reviews are never listed here."""
    query = (db.query(Review).filter_by(restaurant_id=rid)
             .filter(Review.deleted_at.is_(None), Review.is_hidden.is_(False)))
    return [_review_out(r) for r in query.order_by(Review.id.desc()).all()]


@router.post("/reviews/{review_id}/report")
def report_review(review_id: int, data: ReviewReportIn | None = None,
                  user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    review = db.get(Review, review_id)
    if not review or review.deleted_at:
        raise HTTPException(status_code=404, detail="Review not found")
    review.reported_count = (review.reported_count or 0) + 1
    review.is_flagged = True
    log_audit(db, user.id, "review.report", "review", review_id,
              {"reason": data.reason if data else None,
               "reported_count": review.reported_count})
    db.commit()
    db.refresh(review)
    return _review_out(review)


@router.patch("/reviews/{review_id}/moderate")
def moderate_review(review_id: int, data: ReviewModerateIn,
                    user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    review = db.get(Review, review_id)
    if not review or review.deleted_at:
        raise HTTPException(status_code=404, detail="Review not found")
    allowed = (user.role == SUPER_ADMIN
               or can_access_restaurant(db, user, review.restaurant_id))
    if not allowed:
        raise HTTPException(status_code=403,
                            detail="Only staff for this restaurant can moderate its reviews")
    review.is_hidden = data.is_hidden
    if not data.is_hidden:
        review.is_flagged = False
    log_audit(db, user.id, "review.moderate", "review", review_id,
              {"is_hidden": data.is_hidden})
    db.commit()
    db.refresh(review)
    return _review_out(review)
