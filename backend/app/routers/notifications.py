"""Notifications (internal service) + support tickets."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import STAFF_ROLES, get_current_user, visible_restaurant_ids
from app.models import Notification, SupportTicket, User
from app.schemas import NotificationCreate, SupportTicketCreate, SupportTicketUpdate

router = APIRouter(tags=["notifications"])


@router.post("/notifications", status_code=201)
def create_notification(data: NotificationCreate, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    # Internal service endpoint: any authenticated caller (service or admin)
    # may create a notification for a user. Delivery (FCM/APNs) is a stub —
    # rows are stored and listed via /notifications/mine; wire FCM here later.
    n = Notification(user_id=data.user_id, title=data.title, body=data.body,
                     type=data.type, reference_id=data.reference_id)
    db.add(n)
    db.commit()
    db.refresh(n)
    return {"id": n.id, "user_id": n.user_id, "title": n.title, "body": n.body,
            "type": n.type, "is_read": n.is_read}


@router.get("/notifications/mine")
def my_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Notification).filter_by(user_id=user.id).order_by(Notification.id.desc()).all()
    return [{"id": n.id, "title": n.title, "body": n.body, "type": n.type,
             "reference_id": n.reference_id,
             "is_read": n.is_read, "created_at": n.created_at.isoformat() if n.created_at else None} for n in rows]


@router.post("/support/tickets", status_code=201)
def create_ticket(data: SupportTicketCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    t = SupportTicket(user_id=user.id, subject=data.subject, message=data.message,
                      category=data.category, restaurant_id=data.restaurant_id,
                      order_id=data.order_id)
    db.add(t)
    db.commit()
    db.refresh(t)
    return {"id": t.id, "subject": t.subject, "message": t.message, "category": t.category,
            "status": t.status, "created_at": t.created_at.isoformat() if t.created_at else None}


@router.get("/support/tickets")
def list_tickets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    query = db.query(SupportTicket)
    if user.role not in STAFF_ROLES:
        query = query.filter_by(user_id=user.id)
    elif user.role != "super_admin":
        # Staff see tickets for restaurants in their scope (or platform-level
        # tickets with no restaurant attached).
        visible = visible_restaurant_ids(db, user) or set()
        query = query.filter((SupportTicket.restaurant_id.in_(visible))
                             | (SupportTicket.restaurant_id.is_(None)))
    rows = query.order_by(SupportTicket.id.desc()).all()
    return [{"id": t.id, "user_id": t.user_id, "subject": t.subject, "message": t.message,
             "category": t.category, "status": t.status,
             "created_at": t.created_at.isoformat() if t.created_at else None} for t in rows]


@router.patch("/support/tickets/{tid}")
def update_ticket(tid: int, data: SupportTicketUpdate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    if user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Staff only")
    t = db.get(SupportTicket, tid)
    if not t:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if data.status:
        t.status = data.status
    db.commit()
    return {"id": t.id, "status": t.status}
