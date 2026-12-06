"""Phase 2 — GST invoices.

Indian financial year: April-March. FY 2026-27 -> code "2627".
Numbering is sequential per type per FY, e.g. NHQ-ORD-2627-000001 (orders)
and NHQ-SUB-2627-000001 (subscriptions); ``invoice_number`` is unique in
the DB, and allocation happens inside the caller's transaction.

Tax assumptions (documented, confirm with a CA before going live):
- Orders: 5% GST total. Same-state sale -> CGST 2.5% + SGST 2.5%.
  Inter-state (buyer state differs from the restaurant's state, when both
  are known) -> IGST 5%. Buyer state is usually unknown (no address is
  stored on the order), so CGST+SGST is the default.
- Subscriptions: 18% GST (CGST 9% + SGST 9%), SAC 998314 — SAC and the
  18% rate are marked "confirm with CA" in docs and in the HTML invoice.
- Platform fee is always 0: NahiQ charges no per-order commission.
"""
import html as html_lib
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (City, CustomerAddress, Invoice, Order, Restaurant,
                        Subscription, SubscriptionPlan, User)

ORDER_GST_RATE = Decimal("0.05")
SUBSCRIPTION_GST_RATE = Decimal("0.18")
SUBSCRIPTION_SAC = "998314"  # confirm with CA
PLATFORM_FEE_PAISE = 0


def financial_year(dt: datetime) -> str:
    """'2026-27' for any date in Apr 2026 - Mar 2027."""
    year = dt.year if dt.month >= 4 else dt.year - 1
    return f"{year}-{str(year + 1)[-2:]}"


def fy_code(dt: datetime) -> str:
    fy = financial_year(dt)
    return fy[2:4] + fy[-2:]


def _next_number(db: Session, invoice_type: str, issued: datetime) -> str:
    prefix = "ORD" if invoice_type == "order" else "SUB"
    code = fy_code(issued)
    fy = financial_year(issued)
    count = (db.query(Invoice).filter_by(invoice_type=invoice_type, financial_year=fy)
             .count())
    return f"NHQ-{prefix}-{code}-{count + 1:06d}"


def allocate_invoice(db: Session, *, invoice_type: str, restaurant_id: int,
                     subtotal_paise: int, cgst_paise: int, sgst_paise: int,
                     igst_paise: int, total_paise: int, order_id: int | None = None,
                     subscription_id: int | None = None, seller_name=None,
                     seller_gstin=None, seller_fssai=None, buyer_name=None,
                     buyer_phone=None, payment_reference=None,
                     issued_at: datetime | None = None) -> Invoice:
    issued_at = issued_at or datetime.now(timezone.utc)
    # Retry on a duplicate number (concurrent allocation): the unique
    # constraint is the DB-level guard; re-counting gives the next number.
    for _ in range(5):
        number = _next_number(db, invoice_type, issued_at)
        inv = Invoice(invoice_number=number, invoice_type=invoice_type,
                      order_id=order_id, subscription_id=subscription_id,
                      restaurant_id=restaurant_id, seller_name=seller_name,
                      seller_gstin=seller_gstin, seller_fssai=seller_fssai,
                      buyer_name=buyer_name, buyer_phone=buyer_phone,
                      subtotal_paise=subtotal_paise, cgst_paise=cgst_paise,
                      sgst_paise=sgst_paise, igst_paise=igst_paise,
                      platform_fee_paise=PLATFORM_FEE_PAISE,
                      total_paise=total_paise, payment_reference=payment_reference,
                      issued_at=issued_at, financial_year=financial_year(issued_at))
        db.add(inv)
        try:
            db.flush()
            return inv
        except IntegrityError:
            db.rollback()
            db.add(inv)  # re-add after rollback so the retry can flush again
    raise RuntimeError("Could not allocate a unique invoice number")


def _split_gst(total_gst: int, rate_each: Decimal, total_rate: Decimal) -> tuple[int, int, int]:
    """Split a GST amount into (cgst, sgst, igst) for a same-state sale."""
    cgst = int((Decimal(total_gst) / 2).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return cgst, total_gst - cgst, 0


def _buyer_state(db: Session, user_id: int) -> str | None:
    addr = (db.query(CustomerAddress).filter_by(user_id=user_id, is_default=True).first()
            or db.query(CustomerAddress).filter_by(user_id=user_id).first())
    return (addr.state or None) if addr else None


def _restaurant_state(db: Session, restaurant: Restaurant) -> str | None:
    if restaurant.city_id:
        city = db.get(City, restaurant.city_id)
        if city and city.state:
            return city.state
    return "Tamil Nadu"  # all demo/launch restaurants are in Tamil Nadu


def order_tax(db: Session, order: Order) -> dict:
    """5% GST on the order subtotal. Returns cgst/sgst/igst in paise.
    Assumption: same-state (CGST+SGST) unless the buyer's state is known
    and differs from the restaurant's state (then IGST)."""
    gst = int(order.gst_paise or 0)
    if not gst:
        gst = int((Decimal(order.subtotal_paise) * ORDER_GST_RATE)
                  .quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    restaurant = db.get(Restaurant, order.restaurant_id)
    buyer_state = _buyer_state(db, order.user_id)
    rest_state = _restaurant_state(db, restaurant) if restaurant else None
    if buyer_state and rest_state and buyer_state.strip().lower() != rest_state.strip().lower():
        return {"cgst_paise": 0, "sgst_paise": 0, "igst_paise": gst, "gst_paise": gst}
    cgst, sgst, igst = _split_gst(gst, Decimal("0.025"), ORDER_GST_RATE)
    return {"cgst_paise": cgst, "sgst_paise": sgst, "igst_paise": igst, "gst_paise": gst}


def subscription_tax(subtotal_paise: int) -> dict:
    """18% GST on a subscription subtotal (CGST 9% + SGST 9%).
    SAC 998314 — confirm with CA."""
    gst = int((Decimal(subtotal_paise) * SUBSCRIPTION_GST_RATE)
              .quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    cgst, sgst, igst = _split_gst(gst, Decimal("0.09"), SUBSCRIPTION_GST_RATE)
    return {"cgst_paise": cgst, "sgst_paise": sgst, "igst_paise": igst, "gst_paise": gst}


def generate_order_invoice(db: Session, order: Order,
                           payment_reference: str | None = None) -> Invoice | None:
    """Auto-generate an order invoice when an order reaches PAID.
    Idempotent: an existing invoice for the order is returned as-is."""
    existing = db.query(Invoice).filter_by(order_id=order.id, invoice_type="order").first()
    if existing:
        return existing
    if order.payment_status != "PAID":
        return None
    restaurant = db.get(Restaurant, order.restaurant_id)
    buyer = db.get(User, order.user_id)
    tax = order_tax(db, order)
    return allocate_invoice(
        db, invoice_type="order", restaurant_id=order.restaurant_id,
        subtotal_paise=order.subtotal_paise, cgst_paise=tax["cgst_paise"],
        sgst_paise=tax["sgst_paise"], igst_paise=tax["igst_paise"],
        total_paise=order.total_paise, order_id=order.id,
        seller_name=restaurant.name if restaurant else None,
        seller_gstin=getattr(restaurant, "gstin", None),
        seller_fssai=getattr(restaurant, "fssai_license_number", None),
        buyer_name=buyer.full_name if buyer else None,
        buyer_phone=buyer.phone if buyer else None,
        payment_reference=payment_reference)


def generate_subscription_invoice(db: Session, subscription: Subscription,
                                  subtotal_paise: int,
                                  payment_reference: str | None = None) -> Invoice:
    tax = subscription_tax(subtotal_paise)
    total = subtotal_paise + tax["gst_paise"]
    restaurant = db.get(Restaurant, subscription.restaurant_id)
    return allocate_invoice(
        db, invoice_type="subscription", restaurant_id=subscription.restaurant_id,
        subtotal_paise=subtotal_paise, cgst_paise=tax["cgst_paise"],
        sgst_paise=tax["sgst_paise"], igst_paise=tax["igst_paise"],
        total_paise=total, subscription_id=subscription.id,
        seller_name="NahiQ", seller_gstin=None,
        seller_fssai=getattr(restaurant, "fssai_license_number", None),
        buyer_name=restaurant.name if restaurant else None,
        buyer_phone=restaurant.phone if restaurant else None,
        payment_reference=payment_reference or "simulated")


def invoice_line_items(db: Session, invoice: Invoice) -> list[dict]:
    if invoice.invoice_type == "order" and invoice.order_id:
        order = db.get(Order, invoice.order_id)
        if order:
            return [{"description": item.item_name_snapshot, "quantity": item.quantity,
                     "unit_price_paise": item.unit_price_paise,
                     "amount_paise": item.line_total_paise}
                    for item in order.items]
        return []
    if invoice.invoice_type == "subscription" and invoice.subscription_id:
        sub = db.get(Subscription, invoice.subscription_id)
        plan = db.get(SubscriptionPlan, sub.plan_id) if sub else None
        cycle = getattr(sub, "billing_cycle", "monthly") if sub else "monthly"
        return [{"description": f"{plan.name if plan else 'Subscription'} plan "
                                f"({cycle}, {getattr(sub, 'outlet_count_at_billing', 1) or 1} outlet(s))",
                 "quantity": 1, "unit_price_paise": invoice.subtotal_paise,
                 "amount_paise": invoice.subtotal_paise}]
    return []


def invoice_out(db: Session, invoice: Invoice) -> dict:
    discount = {"discount_paise": 0, "discount_funding_source": None,
                "coupon_code": None}
    if invoice.invoice_type == "order" and invoice.order_id:
        order = db.get(Order, invoice.order_id)
        if order:
            discount = {"discount_paise": order.discount_paise or 0,
                        "discount_funding_source": getattr(
                            order, "discount_funding_source", "restaurant_funded"),
                        "coupon_code": order.coupon_code}
    return {
        "id": invoice.id, "invoice_number": invoice.invoice_number,
        "invoice_type": invoice.invoice_type, "order_id": invoice.order_id,
        "subscription_id": invoice.subscription_id, "restaurant_id": invoice.restaurant_id,
        "seller_name": invoice.seller_name, "seller_gstin": invoice.seller_gstin,
        "seller_fssai": invoice.seller_fssai, "buyer_name": invoice.buyer_name,
        "buyer_phone": invoice.buyer_phone, "subtotal_paise": invoice.subtotal_paise,
        "cgst_paise": invoice.cgst_paise, "sgst_paise": invoice.sgst_paise,
        "igst_paise": invoice.igst_paise,
        "platform_fee_paise": invoice.platform_fee_paise,
        "total_paise": invoice.total_paise,
        "payment_reference": invoice.payment_reference,
        "issued_at": invoice.issued_at.isoformat() if invoice.issued_at else None,
        "financial_year": invoice.financial_year,
        "line_items": invoice_line_items(db, invoice),
        # Phase 2 — discount split: who funded it (restaurant vs NahiQ),
        # so the invoice never mixes the two sources.
        **discount,
    }


def _inr(paise: int) -> str:
    return f"₹{(paise or 0) / 100:,.2f}"


def invoice_html(db: Session, invoice: Invoice) -> str:
    """Printable HTML invoice — no PDF dependency; the browser prints it."""
    items = invoice_line_items(db, invoice)
    rows = "".join(
        f"<tr><td>{html_lib.escape(str(i['description']))}</td>"
        f"<td style='text-align:right'>{i['quantity']}</td>"
        f"<td style='text-align:right'>{_inr(i['unit_price_paise'])}</td>"
        f"<td style='text-align:right'>{_inr(i['amount_paise'])}</td></tr>"
        for i in items)
    tax_note = ("GST 18% (CGST 9% + SGST 9%), SAC 998314 — rate/SAC to be "
                "confirmed with a CA.") if invoice.invoice_type == "subscription" else \
        ("GST 5% on food (CGST 2.5% + SGST 2.5% for same-state sales; IGST 5% "
         "for inter-state sales where the buyer's state is known).")
    # Phase 2 — discount line, with who funded it (never mixed).
    discount_row = ""
    if invoice.invoice_type == "order" and invoice.order_id:
        _order = db.get(Order, invoice.order_id)
        if _order and (_order.discount_paise or 0):
            _funded = "NahiQ-funded" if getattr(_order, "discount_funding_source", "") == "nahiq_funded" else "Restaurant-funded"
            discount_row = (f"<tr><td>Discount ({_funded}"
                            f"{f' — coupon {_order.coupon_code}' if _order.coupon_code else ''})</td>"
                            f"<td style='text-align:right'>−{_inr(_order.discount_paise)}</td></tr>")
    e = html_lib.escape
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>Invoice {e(invoice.invoice_number)}</title>
<style>body{{font-family:system-ui,sans-serif;color:#21133f;max-width:720px;margin:24px auto;padding:0 16px}}
h1{{font-size:22px}}table{{width:100%;border-collapse:collapse;margin:16px 0}}
th,td{{border-bottom:1px solid #ddd;padding:8px 4px;text-align:left}}
.totals td{{border:none}}@media print{{button{{display:none}}}}</style></head><body>
<h1>NahiQ — Tax Invoice</h1>
<p><strong>Invoice:</strong> {e(invoice.invoice_number)} &nbsp; <strong>Type:</strong> {e(invoice.invoice_type)}<br>
<strong>Issued:</strong> {e(invoice.issued_at.isoformat() if invoice.issued_at else '')} &nbsp; <strong>FY:</strong> {e(invoice.financial_year or '')}</p>
<p><strong>Seller:</strong> {e(invoice.seller_name or '')}
{f"<br>GSTIN: {e(invoice.seller_gstin)}" if invoice.seller_gstin else ""}
{f"<br>FSSAI: {e(invoice.seller_fssai)}" if invoice.seller_fssai else ""}</p>
<p><strong>Buyer:</strong> {e(invoice.buyer_name or '')}
{f"<br>Phone: {e(invoice.buyer_phone)}" if invoice.buyer_phone else ""}</p>
<table><thead><tr><th>Description</th><th style="text-align:right">Qty</th>
<th style="text-align:right">Unit</th><th style="text-align:right">Amount</th></tr></thead>
<tbody>{rows}</tbody></table>
<table class="totals">
<tr><td>Subtotal</td><td style="text-align:right">{_inr(invoice.subtotal_paise)}</td></tr>
{discount_row}
<tr><td>CGST</td><td style="text-align:right">{_inr(invoice.cgst_paise)}</td></tr>
<tr><td>SGST</td><td style="text-align:right">{_inr(invoice.sgst_paise)}</td></tr>
<tr><td>IGST</td><td style="text-align:right">{_inr(invoice.igst_paise)}</td></tr>
<tr><td>Platform fee</td><td style="text-align:right">{_inr(invoice.platform_fee_paise)} (no per-order commission)</td></tr>
<tr><td><strong>Total</strong></td><td style="text-align:right"><strong>{_inr(invoice.total_paise)}</strong></td></tr>
</table>
<p style="font-size:13px;color:#555">{e(tax_note)}
{f"<br>Payment reference: {e(invoice.payment_reference)}" if invoice.payment_reference else ""}</p>
<button onclick="window.print()">Print / Save as PDF</button>
</body></html>"""
