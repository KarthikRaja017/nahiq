"""SQLAlchemy 2.x models — kept in sync with db/migrations/*.sql.

Money is always integer paise. Timestamps are UTC datetimes.
``deleted_at`` = soft delete where present. Status values are plain
strings (portable across SQLite/Postgres) — see app/services for the
state machines that validate them.
"""
from datetime import datetime, timezone

from sqlalchemy import (Boolean, Column, Date, DateTime, Float, ForeignKey,
                        Integer, String, Text, UniqueConstraint, Index)
from sqlalchemy.orm import relationship

from app.core.database import Base


def _now():
    return datetime.now(timezone.utc)


class TimestampMixin:
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


# Platform roles (clarified 2026-12-05 — exactly five, enforced server-side):
#   super_admin         — developer / platform owner only. Platform-wide.
#   city_manager        — "Manager": controls all accounts in ONE city (city_id).
#   key_account_manager — "KAM": only restaurants mapped to them (kam_restaurant_mappings).
#   shop_owner          — only their own restaurant(s) (restaurant_users / owner_id).
#   customer            — orders from their own login; no admin access.
ROLES = ("super_admin", "city_manager", "key_account_manager", "shop_owner", "customer")


class City(Base, TimestampMixin):
    """City master data — the scope unit for City Managers."""
    __tablename__ = "cities"
    id = Column(Integer, primary_key=True)
    name = Column(String(100), unique=True, nullable=False, index=True)
    state = Column(String(100), default="Tamil Nadu")
    is_active = Column(Boolean, default=True, nullable=False)
    deleted_at = Column(DateTime)


class KAMRestaurantMapping(Base, TimestampMixin):
    """Which restaurants a Key Account Manager controls. Only a Super Admin
    may create/remove mappings (see routers/admin.py)."""
    __tablename__ = "kam_restaurant_mappings"
    id = Column(Integer, primary_key=True)
    kam_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_by = Column(Integer, ForeignKey("users.id"))
    is_active = Column(Boolean, default=True, nullable=False)
    __table_args__ = (UniqueConstraint("kam_user_id", "restaurant_id", name="uq_kam_restaurant"),)


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    phone = Column(String(20), unique=True, index=True)
    password_hash = Column(String(255))
    full_name = Column(String(255))
    role = Column(String(50), default="customer", nullable=False)  # see ROLES above
    city_id = Column(Integer, ForeignKey("cities.id"))  # scope for city_manager
    supabase_user_id = Column(String(255), unique=True)
    is_active = Column(Boolean, default=True, nullable=False)
    is_verified = Column(Boolean, default=False, nullable=False)
    # Phase 3 — terms acceptance (db/migrations/007_terms.sql). Nullable:
    # accounts created before Phase 3 (seed/demo, OTP sign-in) have none.
    terms_version = Column(String(20))
    terms_accepted_at = Column(DateTime)
    deleted_at = Column(DateTime)


class UserRole(Base, TimestampMixin):
    __tablename__ = "user_roles"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(50), nullable=False)
    granted_by = Column(Integer, ForeignKey("users.id"))
    __table_args__ = (UniqueConstraint("user_id", "role", name="uq_user_roles_user_role"),)


class UserSession(Base, TimestampMixin):
    __tablename__ = "user_sessions"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_jti = Column(String(255), index=True)
    device_info = Column(String(255))
    expires_at = Column(DateTime)
    revoked_at = Column(DateTime)


class CustomerProfile(Base, TimestampMixin):
    __tablename__ = "customer_profiles"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    display_name = Column(String(255))
    avatar_url = Column(String(500))
    dietary_preference = Column(String(50))  # veg|non_veg|vegan|jain
    date_of_birth = Column(Date)


class CustomerAddress(Base, TimestampMixin):
    __tablename__ = "customer_addresses"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    label = Column(String(50))  # home|work|other
    address_line1 = Column(String(500))
    address_line2 = Column(String(500))
    city = Column(String(100))
    state = Column(String(100))
    pincode = Column(String(10))
    latitude = Column(Float)
    longitude = Column(Float)
    is_default = Column(Boolean, default=False)
    deleted_at = Column(DateTime)


class CustomerFavourite(Base, TimestampMixin):
    __tablename__ = "customer_favourites"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    __table_args__ = (UniqueConstraint("user_id", "restaurant_id", name="uq_favourites_user_restaurant"),)


class Restaurant(Base, TimestampMixin):
    __tablename__ = "restaurants"
    id = Column(Integer, primary_key=True)
    owner_id = Column(Integer, ForeignKey("users.id"))
    name = Column(String(255), nullable=False, index=True)
    description = Column(Text)
    cuisine_type = Column(String(255), index=True)  # comma-separated, e.g. "South Indian, Biryani"
    city = Column(String(100), index=True)
    city_id = Column(Integer, ForeignKey("cities.id"), index=True)  # scope unit; resolved from `city` on create
    area = Column(String(100))
    address = Column(Text)
    phone = Column(String(20))
    email = Column(String(255))
    latitude = Column(Float)
    longitude = Column(Float)
    image_url = Column(String(500))
    is_veg = Column(Boolean, default=False)
    is_verified = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    # Phase 1 compliance (db/migrations/004_compliance_and_billing.sql).
    fssai_license_number = Column(String(14))
    fssai_valid_until = Column(Date)
    fssai_document_url = Column(String(500))
    gstin = Column(String(15))
    # pending|approved|rejected|suspended_fssai_expired
    verification_status = Column(String(30), default="pending", nullable=False)
    accepts_orders = Column(Boolean, default=True, nullable=False)
    verified_by = Column(Integer, ForeignKey("users.id"))
    verified_at = Column(DateTime)
    rejection_reason = Column(Text)
    avg_prep_time_minutes = Column(Integer, default=20)
    slot_duration_minutes = Column(Integer, default=30)
    default_slot_capacity = Column(Integer, default=10)
    # Phase 3 — partner-terms acceptance (db/migrations/007_terms.sql).
    terms_version = Column(String(20))
    terms_accepted_at = Column(DateTime)
    # Phase 4 — busy mode (Growth/Pro entitlement; see billing.py).
    # When True the portal shows longer prep times; it does not change
    # slot capacity. Stored here, not in geo_service (untouched).
    busy_mode = Column(Boolean, default=False, nullable=False)
    rating = Column(Float, default=0.0)
    rating_count = Column(Integer, default=0)
    deleted_at = Column(DateTime)
    outlets = relationship("RestaurantOutlet", back_populates="restaurant")
    menu_items = relationship("MenuItem", back_populates="restaurant")


class RestaurantOutlet(Base, TimestampMixin):
    __tablename__ = "restaurant_outlets"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    address = Column(Text)
    city = Column(String(100))
    phone = Column(String(20))
    is_active = Column(Boolean, default=True)
    # Phase 4 (Scale): per-outlet pickup counter/instructions/capacity.
    pickup_counter = Column(String(100))
    pickup_instructions = Column(Text)
    slot_capacity = Column(Integer, default=10, nullable=False)
    max_concurrent_orders = Column(Integer, default=10, nullable=False)
    max_orders_per_15min = Column(Integer, default=5, nullable=False)
    deleted_at = Column(DateTime)
    restaurant = relationship("Restaurant", back_populates="outlets")


class RestaurantUser(Base, TimestampMixin):
    __tablename__ = "restaurant_users"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(50), default="staff", nullable=False)  # owner|manager|staff
    is_active = Column(Boolean, default=True)
    __table_args__ = (UniqueConstraint("restaurant_id", "user_id", name="uq_restaurant_users_rest_user"),)


class RestaurantDocument(Base, TimestampMixin):
    __tablename__ = "restaurant_documents"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    document_type = Column(String(100), nullable=False)  # fssai|gst|trade_licence|menu|other
    file_url = Column(String(500))
    status = Column(String(50), default="pending")  # pending|approved|rejected
    uploaded_by = Column(Integer, ForeignKey("users.id"))


class RestaurantHour(Base, TimestampMixin):
    __tablename__ = "restaurant_hours"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    day_of_week = Column(Integer, nullable=False)  # 0=Mon .. 6=Sun
    open_time = Column(String(5), nullable=False)  # HH:MM
    close_time = Column(String(5), nullable=False)
    is_closed = Column(Boolean, default=False)
    __table_args__ = (UniqueConstraint("restaurant_id", "day_of_week", name="uq_restaurant_hours_rest_day"),)


class MenuCategory(Base, TimestampMixin):
    __tablename__ = "menu_categories"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text)
    image_url = Column(String(500))
    sort_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    deleted_at = Column(DateTime)


class MenuItem(Base, TimestampMixin):
    __tablename__ = "menu_items"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    category_id = Column(Integer, ForeignKey("menu_categories.id"))
    name = Column(String(255), nullable=False, index=True)
    description = Column(Text)
    price_paise = Column(Integer, nullable=False)
    is_veg = Column(Boolean, default=True)
    is_available = Column(Boolean, default=True)
    prep_time_minutes = Column(Integer, default=15)
    # Phase 4 (Scale): optional cost price — margin in reports only when set.
    cost_price_paise = Column(Integer)
    image_url = Column(String(500))
    sort_order = Column(Integer, default=0)
    deleted_at = Column(DateTime)
    restaurant = relationship("Restaurant", back_populates="menu_items")


class ItemVariant(Base, TimestampMixin):
    __tablename__ = "item_variants"
    id = Column(Integer, primary_key=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    price_delta_paise = Column(Integer, default=0)
    is_available = Column(Boolean, default=True)


class ItemAddon(Base, TimestampMixin):
    __tablename__ = "item_addons"
    id = Column(Integer, primary_key=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    price_paise = Column(Integer, default=0)
    is_available = Column(Boolean, default=True)


class ItemCustomisationGroup(Base, TimestampMixin):
    __tablename__ = "item_customisation_groups"
    id = Column(Integer, primary_key=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    min_selections = Column(Integer, default=0)
    max_selections = Column(Integer, default=1)
    is_required = Column(Boolean, default=False)


class PickupSlot(Base, TimestampMixin):
    __tablename__ = "pickup_slots"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    outlet_id = Column(Integer, ForeignKey("restaurant_outlets.id"))
    date = Column(Date, nullable=False, index=True)
    start_time = Column(String(5), nullable=False)  # HH:MM
    end_time = Column(String(5), nullable=False)
    capacity = Column(Integer, default=10, nullable=False)
    reserved_count = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True)
    __table_args__ = (UniqueConstraint("restaurant_id", "date", "start_time", name="uq_pickup_slots_rest_date_start"),
                      Index("ix_pickup_slots_rest_date", "restaurant_id", "date"))


class SlotCapacity(Base, TimestampMixin):
    __tablename__ = "slot_capacity"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    day_of_week = Column(Integer)  # null = every day
    slot_start = Column(String(5))  # null = every slot
    capacity = Column(Integer, default=10, nullable=False)


class PickupReservation(Base, TimestampMixin):
    __tablename__ = "pickup_reservations"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    slot_id = Column(Integer, ForeignKey("pickup_slots.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(50), default="reserved", nullable=False)  # reserved|released|fulfilled
    __table_args__ = (UniqueConstraint("order_id", "slot_id", name="uq_pickup_reservations_order_slot"),)


class PickupToken(Base, TimestampMixin):
    __tablename__ = "pickup_tokens"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    code = Column(String(10), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    is_used = Column(Boolean, default=False)
    used_at = Column(DateTime)


class PickupVerification(Base, TimestampMixin):
    __tablename__ = "pickup_verifications"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    token_id = Column(Integer, ForeignKey("pickup_tokens.id"))
    verified_by = Column(Integer, ForeignKey("users.id"))
    method = Column(String(50), default="otp")
    verified_at = Column(DateTime, default=_now)


class Cart(Base, TimestampMixin):
    __tablename__ = "carts"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(50), default="active")  # active|checked_out|abandoned
    items = relationship("CartItem", back_populates="cart", cascade="all, delete-orphan")


class CartItem(Base, TimestampMixin):
    __tablename__ = "cart_items"
    id = Column(Integer, primary_key=True)
    cart_id = Column(Integer, ForeignKey("carts.id", ondelete="CASCADE"), nullable=False, index=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id"), nullable=False)
    quantity = Column(Integer, default=1, nullable=False)
    customisations = Column(Text)  # JSON string
    unit_price_paise = Column(Integer)
    cart = relationship("Cart", back_populates="items")


class Order(Base, TimestampMixin):
    __tablename__ = "orders"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    outlet_id = Column(Integer, ForeignKey("restaurant_outlets.id"))
    cart_id = Column(Integer, ForeignKey("carts.id"))
    pickup_slot_id = Column(Integer, ForeignKey("pickup_slots.id"))
    status = Column(String(50), default="PENDING_ACCEPTANCE", nullable=False, index=True)
    # PENDING_ACCEPTANCE|ACCEPTED|PREPARING|READY|COLLECTED|REJECTED|CANCELLED|REFUND_PENDING|REFUNDED
    payment_status = Column(String(50), default="PENDING", nullable=False)
    # PENDING|AUTHORIZED|PAID|FAILED|REFUND_PENDING|PARTIALLY_REFUNDED|REFUNDED
    payment_method = Column(String(50))  # UPI|CARD|CASH
    subtotal_paise = Column(Integer, default=0, nullable=False)
    gst_paise = Column(Integer, default=0, nullable=False)
    total_paise = Column(Integer, default=0, nullable=False)
    # Phase 4 — coupon applied server-side (never trusted from the client).
    coupon_code = Column(String(50))
    discount_paise = Column(Integer, default=0, nullable=False)
    # Phase 2 — offer applied (mutually exclusive with coupon_code) and
    # who funded the discount (split in analytics + invoices, never mixed).
    offer_id = Column(Integer, ForeignKey("offers.id", ondelete="SET NULL"))
    discount_funding_source = Column(String(20), default="restaurant_funded", nullable=False)
    idempotency_key = Column(String(255), index=True)
    rejection_reason = Column(Text)
    cancellation_reason = Column(Text)
    pickup_time = Column(DateTime)
    # Phase 1 — Quick Pickup (default, no slot) vs scheduled pickup.
    pickup_mode = Column(String(20), default="quick", nullable=False)
    scheduled_pickup_at = Column(DateTime)
    # Phase 3 campaign attribution (server-set only, see services/advertising).
    attributed_campaign_id = Column(Integer, ForeignKey("ad_campaigns.id", ondelete="SET NULL"))
    # Phase 4 (Scale): loyalty on this order + origin (nahiq|aggregator).
    points_earned = Column(Integer, default=0, nullable=False)
    points_redeemed = Column(Integer, default=0, nullable=False)
    points_discount_paise = Column(Integer, default=0, nullable=False)
    source = Column(String(20), default="nahiq", nullable=False)
    deleted_at = Column(DateTime)
    __table_args__ = (UniqueConstraint("user_id", "idempotency_key", name="uq_orders_user_idempotency"),
                      Index("ix_orders_restaurant_status", "restaurant_id", "status"))
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base, TimestampMixin):
    __tablename__ = "order_items"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id"))
    item_name_snapshot = Column(String(255), nullable=False)
    unit_price_paise = Column(Integer, nullable=False)  # snapshot at order time
    quantity = Column(Integer, default=1, nullable=False)
    customisations = Column(Text)  # JSON string
    line_total_paise = Column(Integer, nullable=False)
    order = relationship("Order", back_populates="items")


class OrderStatusHistory(Base, TimestampMixin):
    __tablename__ = "order_status_history"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    from_status = Column(String(50))
    to_status = Column(String(50), nullable=False)
    changed_by = Column(Integer, ForeignKey("users.id"))
    reason = Column(Text)


class Payment(Base, TimestampMixin):
    __tablename__ = "payments"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    provider = Column(String(50), default="simulated")  # simulated|razorpay|cashfree
    provider_payment_id = Column(String(255), index=True)
    # Razorpay Order id (order_…) created at checkout — the webhook/verify
    # path maps back to this NahiQ order through it (migration 017).
    provider_order_id = Column(String(255), index=True)
    amount_paise = Column(Integer, nullable=False)
    currency = Column(String(10), default="INR")
    status = Column(String(50), default="PENDING")  # PENDING|AUTHORIZED|PAID|FAILED|REFUNDED
    method = Column(String(50))


class RestaurantSettlement(Base, TimestampMixin):
    """Settlement ledger (migration 017): one row per captured online
    payment. Customer money lands in the PLATFORM OWNER's Razorpay
    account; this row is what the restaurant is owed after the gateway
    fee + GST on the fee. PENDING until the owner pays the restaurant
    (bank transfer / NEFT / UPI) and marks it PAID with the payout
    reference. REVERSED = fully refunded before payout (never payable).
    Money is integer paise; fee rates are stored in basis points
    (200 = 2.00%) so a later rate change never rewrites history."""
    __tablename__ = "restaurant_settlements"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"),
                           nullable=False, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"),
                      nullable=False, index=True)
    # One settlement per payment — the idempotency anchor when both the
    # checkout verify and the webhook report the same capture.
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="CASCADE"),
                        nullable=False, unique=True, index=True)
    provider = Column(String(50), default="razorpay")  # razorpay|simulated (demo)
    provider_payment_id = Column(String(255), index=True)
    gross_paise = Column(Integer, nullable=False)      # what the customer paid
    fee_paise = Column(Integer, nullable=False)        # gateway fee
    fee_gst_paise = Column(Integer, nullable=False)    # GST on the fee
    net_paise = Column(Integer, nullable=False)        # owed to the restaurant
    fee_rate_bps = Column(Integer, nullable=False, default=200)
    fee_gst_rate_bps = Column(Integer, nullable=False, default=1800)
    status = Column(String(20), default="PENDING", nullable=False, index=True)
    # PENDING|PAID|REVERSED
    payout_reference = Column(String(255))  # NEFT UTR / UPI ref, set on mark-paid
    paid_at = Column(DateTime)
    paid_by = Column(Integer, ForeignKey("users.id"))  # super_admin who marked it
    notes = Column(Text)


class PaymentTransaction(Base, TimestampMixin):
    __tablename__ = "payment_transactions"
    id = Column(Integer, primary_key=True)
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="CASCADE"), index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    provider = Column(String(50), default="simulated")
    provider_event_id = Column(String(255), unique=True, index=True)
    event_type = Column(String(100))
    amount_paise = Column(Integer)
    status = Column(String(50))
    raw_payload = Column(Text)


class Refund(Base, TimestampMixin):
    __tablename__ = "refunds"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    payment_id = Column(Integer, ForeignKey("payments.id"))
    amount_paise = Column(Integer, nullable=False)
    reason = Column(Text)
    status = Column(String(50), default="PENDING")  # PENDING|PROCESSING|COMPLETED|FAILED
    initiated_by = Column(Integer, ForeignKey("users.id"))
    provider_refund_id = Column(String(255))  # Phase 5: gateway refund id, if issued


class SubscriptionPlan(Base, TimestampMixin):
    __tablename__ = "subscription_plans"
    id = Column(Integer, primary_key=True)
    name = Column(String(100), nullable=False, unique=True)
    # Launch pricing (Phase 2, db/migrations/006_pricing_billing.sql).
    # Prices live ONLY as data in this table — billing code must read them
    # from the DB, never hardcode them.
    code = Column(String(50), unique=True)  # starter|growth|pro
    price_paise = Column(Integer, nullable=False)  # legacy = monthly price
    monthly_price_paise = Column(Integer)
    annual_price_paise = Column(Integer)
    is_recommended = Column(Boolean, default=False, nullable=False)
    entitlements = Column(Text)  # JSON: max_outlets, staff_accounts, coupons,
    # busy_mode, csv_export, priority_support, multi_counter, max_menu_items
    billing_interval = Column(String(20), default="monthly")
    max_outlets = Column(Integer, default=1)
    max_menu_items = Column(Integer, default=100)
    features = Column(Text)  # JSON string
    is_active = Column(Boolean, default=True)


class Subscription(Base, TimestampMixin):
    __tablename__ = "subscriptions"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    plan_id = Column(Integer, ForeignKey("subscription_plans.id"), nullable=False)
    status = Column(String(50), default="active")  # active|trial|past_due|cancelled|expired
    started_at = Column(DateTime, default=_now)
    ends_at = Column(DateTime)
    auto_renew = Column(Boolean, default=True)
    # Phase 2 billing (006_pricing_billing.sql).
    billing_cycle = Column(String(20), default="monthly")  # monthly|annual
    outlet_count_at_billing = Column(Integer, default=1)
    discount_percent = Column(Integer, default=0)
    is_founding_offer = Column(Boolean, default=False, nullable=False)
    founding_slot_number = Column(Integer, unique=True)  # 1..50, nullable
    trial_ends_at = Column(DateTime)
    price_locked_until = Column(DateTime)
    current_period_start = Column(DateTime)
    current_period_end = Column(DateTime)
    cancel_at_period_end = Column(Boolean, default=False, nullable=False)


class PromotionAddon(Base, TimestampMixin):
    """Promoted / sponsored listing add-on (Phase 2). Gated behind the
    ``addons_enabled`` platform setting (default false) — no add-on can be
    created while the flag is off."""
    __tablename__ = "promotions_addons"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    addon_type = Column(String(50), nullable=False)  # featured|zone|sponsored
    duration_days = Column(Integer, nullable=False)
    price_paise = Column(Integer, nullable=False)
    starts_at = Column(DateTime)
    ends_at = Column(DateTime)
    is_active = Column(Boolean, default=True, nullable=False)
    sponsored_badge = Column(Boolean, default=False, nullable=False)


class Invoice(Base, TimestampMixin):
    """GST invoice (Phase 2). invoice_number is unique and sequential per
    type per Indian financial year (Apr–Mar), e.g. NHQ-ORD-2627-000001.
    platform_fee_paise is always 0 (no per-order commission)."""
    __tablename__ = "invoices"
    id = Column(Integer, primary_key=True)
    invoice_number = Column(String(50), unique=True, nullable=False, index=True)
    invoice_type = Column(String(20), nullable=False)  # order|subscription
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="SET NULL"))
    subscription_id = Column(Integer, ForeignKey("subscriptions.id", ondelete="SET NULL"))
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    seller_name = Column(String(255))
    seller_gstin = Column(String(15))
    seller_fssai = Column(String(14))
    buyer_name = Column(String(255))
    buyer_phone = Column(String(20))
    subtotal_paise = Column(Integer, default=0, nullable=False)
    cgst_paise = Column(Integer, default=0, nullable=False)
    sgst_paise = Column(Integer, default=0, nullable=False)
    igst_paise = Column(Integer, default=0, nullable=False)
    platform_fee_paise = Column(Integer, default=0, nullable=False)
    total_paise = Column(Integer, default=0, nullable=False)
    payment_reference = Column(String(255))
    issued_at = Column(DateTime, default=_now)
    financial_year = Column(String(10))  # e.g. "2026-27"
    __table_args__ = (UniqueConstraint("invoice_number", name="uq_invoices_number"),)


class SubscriptionInvoice(Base, TimestampMixin):
    __tablename__ = "subscription_invoices"
    id = Column(Integer, primary_key=True)
    subscription_id = Column(Integer, ForeignKey("subscriptions.id", ondelete="CASCADE"), nullable=False, index=True)
    amount_paise = Column(Integer, nullable=False)
    status = Column(String(50), default="pending")  # pending|paid|failed
    due_date = Column(Date)
    paid_at = Column(DateTime)


class Review(Base, TimestampMixin):
    __tablename__ = "reviews"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    rating = Column(Integer, nullable=False)
    comment = Column(Text)
    # Phase 4 — moderation: customers report a review (POST /reviews/{id}/report)
    # which flags it; staff in scope can hide it (PATCH .../moderate).
    # Public listing hides flagged-hidden reviews; deleted_at = soft delete.
    is_flagged = Column(Boolean, default=False, nullable=False)
    is_hidden = Column(Boolean, default=False, nullable=False)
    reported_count = Column(Integer, default=0, nullable=False)
    deleted_at = Column(DateTime)
    __table_args__ = (UniqueConstraint("order_id", "user_id", name="uq_reviews_order_user"),)


class Rating(Base, TimestampMixin):
    __tablename__ = "ratings"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    order_id = Column(Integer, ForeignKey("orders.id"))
    rating = Column(Integer, nullable=False)
    __table_args__ = (UniqueConstraint("restaurant_id", "user_id", "order_id", name="uq_ratings_rest_user_order"),)


class Notification(Base, TimestampMixin):
    __tablename__ = "notifications"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    body = Column(Text)
    type = Column(String(50), default="info")  # order|payment|promo|system|info
    reference_id = Column(Integer)
    is_read = Column(Boolean, default=False)


class NotificationPreference(Base, TimestampMixin):
    __tablename__ = "notification_preferences"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    push_enabled = Column(Boolean, default=True)
    email_enabled = Column(Boolean, default=True)
    sms_enabled = Column(Boolean, default=False)
    order_updates = Column(Boolean, default=True)
    promotions = Column(Boolean, default=False)


class SupportTicket(Base, TimestampMixin):
    __tablename__ = "support_tickets"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"))
    order_id = Column(Integer, ForeignKey("orders.id"))
    subject = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    category = Column(String(50), default="general")
    status = Column(String(50), default="open")  # open|in_progress|resolved|closed
    priority = Column(String(20), default="normal")


class AuditLog(Base, TimestampMixin):
    __tablename__ = "audit_logs"
    id = Column(Integer, primary_key=True)
    actor_id = Column(Integer, ForeignKey("users.id"), index=True)
    action = Column(String(100), nullable=False, index=True)
    entity_type = Column(String(100))
    entity_id = Column(Integer)
    details = Column(Text)  # JSON string


# ---------- Phase 4 (db/migrations/008_phase4.sql) ----------

class Coupon(Base, TimestampMixin):
    """Discount coupon. restaurant_id NULL = platform-wide (Super Admin
    only); otherwise the coupon belongs to one restaurant and coupon
    creation is Growth/Pro-gated (billing.require_entitlement "coupons").
    discount_type: percent (discount_value = % of subtotal) or flat (paise).
    used_count is incremented server-side when an order applies the coupon."""
    __tablename__ = "coupons"
    id = Column(Integer, primary_key=True)
    code = Column(String(50), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), index=True)
    discount_type = Column(String(20), nullable=False)  # percent|flat
    discount_value = Column(Integer, nullable=False)  # % or paise
    min_order_paise = Column(Integer, default=0, nullable=False)
    max_uses = Column(Integer)
    used_count = Column(Integer, default=0, nullable=False)
    valid_from = Column(DateTime)
    valid_until = Column(DateTime)
    is_active = Column(Boolean, default=True, nullable=False)
    # Phase 1 — who funds the offer: the restaurant, or NahiQ.
    funding_source = Column(String(20), default="restaurant_funded", nullable=False)
    image_url = Column(String(500))
    # Phase 2 — rules enforced server-side in services/coupons.py.
    max_discount_paise = Column(Integer)  # cap on the discount (None = no cap)
    first_order_only = Column(Boolean, default=False, nullable=False)
    per_customer_limit = Column(Integer)  # max redemptions per customer (None = unlimited)
    product_ids = Column(Text)  # JSON array of menu_item ids (empty = all)
    category_ids = Column(Text)  # JSON array of menu_category ids
    outlet_ids = Column(Text)  # JSON array of restaurant_outlet ids
    zone_ids = Column(Text)  # JSON array of zone ids (uuid strings)
    created_by = Column(Integer, ForeignKey("users.id"))
    __table_args__ = (UniqueConstraint("code", "restaurant_id", name="uq_coupons_code_restaurant"),)


class WaitlistSignup(Base, TimestampMixin):
    """Marketing launch list (replaces apps/web data/signups.json)."""
    __tablename__ = "waitlist_signups"
    id = Column(Integer, primary_key=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    source = Column(String(50), default="homepage")
    created_at = Column(DateTime, default=_now, nullable=False)
    updated_at = Column(DateTime, default=_now, onupdate=_now, nullable=False)


class OtpCode(Base, TimestampMixin):
    """DB-backed OTP state (Phase 5). Only the SHA-256 hash of the code is
    stored; the raw code is sent once via the configured provider and never
    stored or returned (except demo mode, dev only). Attempts are capped
    (OTP_MAX_ATTEMPTS, default 5) and resends are cooldown-limited
    (OTP_RESEND_COOLDOWN_SECONDS, default 60s)."""
    __tablename__ = "otp_codes"
    id = Column(Integer, primary_key=True)
    phone = Column(String(20), nullable=False, index=True)
    code_hash = Column(String(64), nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    last_sent_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime)


class PasswordResetToken(Base, TimestampMixin):
    """Password-reset token. Only the SHA-256 hash is stored; the raw
    token is sent (in dev, logged) once and never stored or returned.
    Expires after 1 hour; single use."""
    __tablename__ = "password_reset_tokens"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime)


class PlatformSetting(Base, TimestampMixin):
    __tablename__ = "platform_settings"
    id = Column(Integer, primary_key=True)
    key = Column(String(100), unique=True, nullable=False)
    value = Column(Text)
    description = Column(Text)


# ---------- Phase 1 (db/migrations/010_customisation.sql,
# 011_zones_capacity.sql, 012_offers_images.sql) ----------
# New tables use String UUID ids (per the Phase 1 spec); the legacy
# ItemCustomisationGroup table above is kept for compatibility.

def _uuid():
    import uuid as _uuid_mod
    return str(_uuid_mod.uuid4())


class CustomizationGroup(Base, TimestampMixin):
    __tablename__ = "customization_groups"
    id = Column(String(36), primary_key=True, default=_uuid)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text)
    selection_type = Column(String(20), default="single", nullable=False)  # single|multi|text
    required = Column(Boolean, default=False, nullable=False)
    min_selections = Column(Integer, default=0, nullable=False)
    max_selections = Column(Integer)
    display_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)


class CustomizationOption(Base, TimestampMixin):
    __tablename__ = "customization_options"
    id = Column(String(36), primary_key=True, default=_uuid)
    group_id = Column(String(36), ForeignKey("customization_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    extra_price_paise = Column(Integer, default=0, nullable=False)
    is_available = Column(Boolean, default=True, nullable=False)
    is_default = Column(Boolean, default=False, nullable=False)
    display_order = Column(Integer, default=0, nullable=False)
    image_url = Column(String(500))


class CustomizationCondition(Base, TimestampMixin):
    __tablename__ = "customization_conditions"
    id = Column(String(36), primary_key=True, default=_uuid)
    group_id = Column(String(36), ForeignKey("customization_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    depends_on_option_id = Column(String(36), ForeignKey("customization_options.id", ondelete="CASCADE"))
    depends_on_group_id = Column(String(36), ForeignKey("customization_groups.id", ondelete="CASCADE"))
    operator = Column(String(20), default="selected", nullable=False)  # selected|not_selected


class ProductCustomizationGroup(Base, TimestampMixin):
    __tablename__ = "product_customization_groups"
    id = Column(String(36), primary_key=True, default=_uuid)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="CASCADE"), nullable=False, index=True)
    group_id = Column(String(36), ForeignKey("customization_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    display_order = Column(Integer, default=0, nullable=False)
    overrides = Column(Text)  # JSON string
    __table_args__ = (UniqueConstraint("menu_item_id", "group_id", name="uq_product_custom_group"),)


class CustomizationTemplate(Base, TimestampMixin):
    __tablename__ = "customization_templates"
    id = Column(String(36), primary_key=True, default=_uuid)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    is_shared = Column(Boolean, default=False, nullable=False)


class TemplateGroup(Base, TimestampMixin):
    __tablename__ = "template_groups"
    id = Column(String(36), primary_key=True, default=_uuid)
    template_id = Column(String(36), ForeignKey("customization_templates.id", ondelete="CASCADE"), nullable=False, index=True)
    group_id = Column(String(36), ForeignKey("customization_groups.id", ondelete="CASCADE"), nullable=False, index=True)
    display_order = Column(Integer, default=0, nullable=False)
    __table_args__ = (UniqueConstraint("template_id", "group_id", name="uq_template_group"),)


class TemplateOption(Base, TimestampMixin):
    __tablename__ = "template_options"
    id = Column(String(36), primary_key=True, default=_uuid)
    template_id = Column(String(36), ForeignKey("customization_templates.id", ondelete="CASCADE"), nullable=False, index=True)
    option_id = Column(String(36), ForeignKey("customization_options.id", ondelete="CASCADE"), nullable=False, index=True)
    display_order = Column(Integer, default=0, nullable=False)
    __table_args__ = (UniqueConstraint("template_id", "option_id", name="uq_template_option"),)


class OrderItemCustomization(Base, TimestampMixin):
    """Snapshot of one selection on a historical order line — names and
    prices frozen at order time so menu edits never rewrite history."""
    __tablename__ = "order_item_customizations"
    id = Column(Integer, primary_key=True)
    order_item_id = Column(Integer, ForeignKey("order_items.id", ondelete="CASCADE"), nullable=False, index=True)
    group_name = Column(String(255), nullable=False)
    option_name = Column(String(255))
    extra_price_paise = Column(Integer, default=0, nullable=False)
    quantity = Column(Integer, default=1, nullable=False)


class Zone(Base, TimestampMixin):
    __tablename__ = "zones"
    id = Column(String(36), primary_key=True, default=_uuid)
    name = Column(String(255), nullable=False)
    slug = Column(String(255), unique=True, nullable=False, index=True)
    type = Column(String(20), default="other", nullable=False)  # college|it_park|corporate|food_court|other
    city = Column(String(100))
    area = Column(String(100))
    latitude = Column(Float)
    longitude = Column(Float)
    pickup_points = Column(Text)  # JSON string (legacy; zone_pickup_points table is canonical in Phase 3)
    operating_rules = Column(Text)  # JSON string
    banner_image_url = Column(String(500))
    is_active = Column(Boolean, default=True, nullable=False)


class RestaurantZone(Base, TimestampMixin):
    __tablename__ = "restaurant_zones"
    id = Column(String(36), primary_key=True, default=_uuid)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    zone_id = Column(String(36), ForeignKey("zones.id", ondelete="CASCADE"), nullable=False, index=True)
    __table_args__ = (UniqueConstraint("restaurant_id", "zone_id", name="uq_restaurant_zone"),)


class KitchenCapacity(Base, TimestampMixin):
    __tablename__ = "kitchen_capacity"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    max_concurrent_orders = Column(Integer, default=10, nullable=False)
    max_orders_per_15min = Column(Integer, default=5, nullable=False)
    staff_count = Column(Integer, default=2, nullable=False)
    counter_count = Column(Integer, default=1, nullable=False)
    busy_mode = Column(Boolean, default=False, nullable=False)
    ordering_paused = Column(Boolean, default=False, nullable=False)
    # Phase 3: prep-minutes throughput per staff member per 15-min bucket
    # (capacity engine) + human-readable reasons shown to customers.
    throughput_prep_minutes_per_staff_15min = Column(Integer, default=30, nullable=False)
    busy_reason = Column(Text)
    pause_message = Column(Text)


class PrepTimeRule(Base, TimestampMixin):
    __tablename__ = "prep_time_rules"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="CASCADE"))
    category = Column(String(255))
    base_prep_minutes = Column(Integer, nullable=False)


class ScheduledPickupReservation(Base, TimestampMixin):
    __tablename__ = "scheduled_pickup_reservations"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    slot_start = Column(DateTime, nullable=False)
    capacity_reserved = Column(Integer, default=1, nullable=False)
    status = Column(String(20), default="reserved", nullable=False)  # reserved|released|fulfilled


class PickupPass(Base, TimestampMixin):
    """Hashed single-use Quick Pickup Pass. Only SHA-256 hashes are
    stored; the raw QR token / OTP is shown once (to the customer) and
    never stored. A pass is used at most once — a second verification
    attempt is rejected because the order is no longer READY and the
    pass is already used."""
    __tablename__ = "pickup_passes"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    qr_token_hash = Column(String(64))
    otp_hash = Column(String(64))
    method = Column(String(20), default="otp", nullable=False)  # otp|qr
    used_at = Column(DateTime)
    verified_by = Column(Integer, ForeignKey("users.id"))


class ImageAsset(Base, TimestampMixin):
    __tablename__ = "image_assets"
    id = Column(String(36), primary_key=True, default=_uuid)
    owner_type = Column(String(50), nullable=False)  # restaurant|menu_item|coupon|zone|platform
    owner_id = Column(String(36), nullable=False, index=True)
    kind = Column(String(20), nullable=False)  # logo|cover|gallery|product|variant|addon|banner|offer|ad|cuisine|zone
    storage_path = Column(String(500), nullable=False)
    url = Column(String(500))
    width = Column(Integer)
    height = Column(Integer)
    alt_text = Column(String(255))
    sort_order = Column(Integer, default=0, nullable=False)
    is_public = Column(Boolean, default=True, nullable=False)


# ---------- Phase 2 (Growth) — db/migrations/013_phase2_growth.sql ----------

class Offer(Base, TimestampMixin):
    """Restaurant or NahiQ-funded offer. discount_type:
    percent (% of eligible subtotal) | fixed (paise off) |
    bogo (buy buy_quantity, get free_quantity cheapest eligible free) |
    free_item (one free_item_id free). product/category/outlet/zone
    lists are JSON arrays; empty/null = no restriction. A platform offer
    has restaurant_id NULL and funding_source nahiq_funded (Super Admin
    only) — it appears to customers as a NahiQ promotion."""
    __tablename__ = "offers"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text)
    discount_type = Column(String(20), nullable=False)  # percent|fixed|bogo|free_item
    discount_value = Column(Integer, default=0, nullable=False)
    min_order_paise = Column(Integer, default=0, nullable=False)
    max_discount_paise = Column(Integer)
    buy_quantity = Column(Integer)
    free_quantity = Column(Integer)
    free_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="SET NULL"))
    product_ids = Column(Text)  # JSON array
    category_ids = Column(Text)  # JSON array
    outlet_ids = Column(Text)  # JSON array
    zone_ids = Column(Text)  # JSON array (uuid strings)
    customer_eligibility = Column(String(20), default="all", nullable=False)  # all|first_order|returning
    valid_from = Column(DateTime)
    valid_until = Column(DateTime)
    funding_source = Column(String(20), default="restaurant_funded", nullable=False)
    image_url = Column(String(500))
    is_active = Column(Boolean, default=True, nullable=False)
    # Phase 3 targeted promotions: all|lapsed|inactive + min_inactive_days.
    target_audience = Column(String(20), default="all", nullable=False)
    min_inactive_days = Column(Integer, default=14, nullable=False)
    created_by = Column(Integer, ForeignKey("users.id"))


class CouponRedemption(Base, TimestampMixin):
    """Ledger row for every coupon/offer actually applied to an order.
    status=applied while the order is live; released when the order is
    cancelled/rejected or its payment fails (used_count decremented at
    the same time). funding_source is copied per row — reports sum
    restaurant-funded and NahiQ-funded separately, never mixed."""
    __tablename__ = "coupon_redemptions"
    id = Column(Integer, primary_key=True)
    coupon_id = Column(Integer, ForeignKey("coupons.id", ondelete="SET NULL"))
    offer_id = Column(Integer, ForeignKey("offers.id", ondelete="SET NULL"))
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="SET NULL"))
    discount_paise = Column(Integer, default=0, nullable=False)
    funding_source = Column(String(20), default="restaurant_funded", nullable=False)
    status = Column(String(20), default="applied", nullable=False)  # applied|released
    released_at = Column(DateTime)


class AdPackage(Base, TimestampMixin):
    """Advertising package — data, never hardcoded in UI logic.
    code: local_boost|featured|popular_choice|zone_sponsor|monthly_spotlight."""
    __tablename__ = "ad_packages"
    id = Column(Integer, primary_key=True)
    code = Column(String(50), unique=True, nullable=False)
    name = Column(String(255), nullable=False)
    description = Column(Text)
    price_paise = Column(Integer, default=0, nullable=False)
    duration_days = Column(Integer, default=7, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)


class AdCampaign(Base, TimestampMixin):
    """A restaurant's ad campaign. Status flow:
    draft -> pending_approval -> approved -> active (live, within dates)
    -> expired; rejected (with reason) and cancelled are terminal.
    payment_status=demo while no live gateway is configured — the demo
    path is labelled as such everywhere it surfaces."""
    __tablename__ = "ad_campaigns"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    package_id = Column(Integer, ForeignKey("ad_packages.id", ondelete="SET NULL"))
    package_code = Column(String(50), nullable=False)
    outlet_id = Column(Integer, ForeignKey("restaurant_outlets.id", ondelete="SET NULL"))
    zone_id = Column(String(36), ForeignKey("zones.id", ondelete="SET NULL"))
    starts_at = Column(DateTime)
    ends_at = Column(DateTime)
    creative_url = Column(String(500))
    creative_storage_path = Column(String(500))
    status = Column(String(20), default="draft", nullable=False)
    review_reason = Column(Text)
    reviewed_by = Column(Integer, ForeignKey("users.id"))
    reviewed_at = Column(DateTime)
    payment_status = Column(String(20), default="demo", nullable=False)  # demo|paid|failed|unpaid
    payment_reference = Column(String(255))
    created_by = Column(Integer, ForeignKey("users.id"))


class AdEvent(Base, TimestampMixin):
    """Real performance event recorded from the mobile app
    (impression|click|menu_visit) — never fabricated numbers."""
    __tablename__ = "ad_events"
    id = Column(Integer, primary_key=True)
    campaign_id = Column(Integer, ForeignKey("ad_campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False)
    event_type = Column(String(20), nullable=False)  # impression|click|menu_visit
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"))


class CustomerFavouriteItem(Base, TimestampMixin):
    __tablename__ = "customer_favourite_items"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="CASCADE"), nullable=False, index=True)
    __table_args__ = (UniqueConstraint("user_id", "menu_item_id", name="uq_fav_items_user_item"),)


# ---------- Phase 3 (Differentiation) — db/migrations/014_phase3.sql ----------

class ZonePickupPoint(Base, TimestampMixin):
    """Named pickup point inside a zone, e.g. "Gate 2 food court"."""
    __tablename__ = "zone_pickup_points"
    id = Column(String(36), primary_key=True, default=_uuid)
    zone_id = Column(String(36), ForeignKey("zones.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    latitude = Column(Float)
    longitude = Column(Float)
    instructions = Column(Text)
    sort_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)


class GroupOrder(Base, TimestampMixin):
    """Shared order: OPEN -> LOCKED (organiser checks out) -> normal order flow.
    View is public via token; adding requires login; organiser pays once."""
    __tablename__ = "group_orders"
    id = Column(Integer, primary_key=True)
    token = Column(String(64), unique=True, nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    organiser_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255))
    deadline_at = Column(DateTime, nullable=False)
    status = Column(String(20), default="OPEN", nullable=False)  # OPEN|LOCKED|CANCELLED
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="SET NULL"))


class GroupOrderItem(Base, TimestampMixin):
    __tablename__ = "group_order_items"
    id = Column(Integer, primary_key=True)
    group_order_id = Column(Integer, ForeignKey("group_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="CASCADE"), nullable=False, index=True)
    item_name_snapshot = Column(String(255), nullable=False)
    unit_price_paise = Column(Integer, nullable=False)  # price at add time; checkout re-prices
    quantity = Column(Integer, default=1, nullable=False)
    customisations = Column(Text)  # JSON string


# ---------- Phase 4 (Scale) — db/migrations/015_phase4_scale.sql ----------

class OutletItemOverride(Base, TimestampMixin):
    __tablename__ = "outlet_item_overrides"
    id = Column(Integer, primary_key=True)
    outlet_id = Column(Integer, ForeignKey("restaurant_outlets.id", ondelete="CASCADE"), nullable=False, index=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id", ondelete="CASCADE"), nullable=False, index=True)
    price_paise = Column(Integer)  # NULL = use menu price
    is_available = Column(Boolean, default=True, nullable=False)
    __table_args__ = (UniqueConstraint("outlet_id", "menu_item_id", name="uq_outlet_item_override"),)


class OutletHour(Base, TimestampMixin):
    __tablename__ = "outlet_hours"
    id = Column(Integer, primary_key=True)
    outlet_id = Column(Integer, ForeignKey("restaurant_outlets.id", ondelete="CASCADE"), nullable=False, index=True)
    day_of_week = Column(Integer, nullable=False)
    open_time = Column(String(5), nullable=False)
    close_time = Column(String(5), nullable=False)
    is_closed = Column(Boolean, default=False)
    __table_args__ = (UniqueConstraint("outlet_id", "day_of_week", name="uq_outlet_hours_outlet_day"),)


class OutletStaff(Base, TimestampMixin):
    __tablename__ = "outlet_staff"
    id = Column(Integer, primary_key=True)
    outlet_id = Column(Integer, ForeignKey("restaurant_outlets.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(50), default="staff", nullable=False)
    is_active = Column(Boolean, default=True)
    __table_args__ = (UniqueConstraint("outlet_id", "user_id", name="uq_outlet_staff_outlet_user"),)


class WebhookEndpoint(Base, TimestampMixin):
    __tablename__ = "webhook_endpoints"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    url = Column(String(1000), nullable=False)
    secret = Column(String(255), nullable=False)
    events = Column(Text, default="order.created,order.accepted,order.ready,order.cancelled,payment.verified")
    is_active = Column(Boolean, default=True)


class WebhookDelivery(Base, TimestampMixin):
    __tablename__ = "webhook_deliveries"
    id = Column(Integer, primary_key=True)
    endpoint_id = Column(Integer, ForeignKey("webhook_endpoints.id", ondelete="CASCADE"), nullable=False, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(50), nullable=False)
    event_id = Column(String(64), unique=True, nullable=False)
    payload = Column(Text, nullable=False)
    status = Column(String(20), default="pending", nullable=False)  # pending|sent|failed
    attempts = Column(Integer, default=0, nullable=False)
    next_retry_at = Column(DateTime)
    last_status_code = Column(Integer)
    last_error = Column(Text)


class AggregatorCredential(Base, TimestampMixin):
    __tablename__ = "aggregator_credentials"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    aggregator = Column(String(50), nullable=False)
    secret = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True)
    __table_args__ = (UniqueConstraint("restaurant_id", "aggregator", name="uq_aggregator_cred"),)


class AggregatorOrder(Base, TimestampMixin):
    __tablename__ = "aggregator_orders"
    id = Column(Integer, primary_key=True)
    external_order_id = Column(String(255), nullable=False)
    aggregator = Column(String(50), nullable=False)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="SET NULL"))
    payload = Column(Text, nullable=False)
    status = Column(String(20), default="accepted", nullable=False)
    __table_args__ = (UniqueConstraint("aggregator", "external_order_id", name="uq_aggregator_order"),)


class LoyaltyAccount(Base, TimestampMixin):
    __tablename__ = "loyalty_accounts"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    points_balance = Column(Integer, default=0, nullable=False)
    lifetime_earned = Column(Integer, default=0, nullable=False)
    tier = Column(String(20), default="Regular", nullable=False)


class LoyaltyTransaction(Base, TimestampMixin):
    __tablename__ = "loyalty_transactions"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="SET NULL"))
    kind = Column(String(20), nullable=False)  # earn|redeem|refund|adjust
    points = Column(Integer, nullable=False)
    balance_after = Column(Integer, nullable=False)
    reason = Column(Text)


class MarketingCampaign(Base, TimestampMixin):
    __tablename__ = "marketing_campaigns"
    id = Column(Integer, primary_key=True)
    name = Column(String(255), nullable=False)
    rule_type = Column(String(30), nullable=False)  # lapsed|first_order|birthday|welcome
    audience_json = Column(Text, default="{}", nullable=False)
    status = Column(String(20), default="active", nullable=False)  # active|paused
    created_by = Column(Integer, ForeignKey("users.id"))


class MarketingSend(Base, TimestampMixin):
    __tablename__ = "marketing_sends"
    id = Column(Integer, primary_key=True)
    campaign_id = Column(Integer, ForeignKey("marketing_campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    coupon_id = Column(Integer, ForeignKey("coupons.id", ondelete="SET NULL"))
    period_key = Column(String(20), nullable=False)
    status = Column(String(20), default="queued", nullable=False)  # queued|sent_logged
    sent_at = Column(DateTime)
    __table_args__ = (UniqueConstraint("campaign_id", "user_id", "period_key", name="uq_marketing_send"),)


class ScheduledReportExport(Base, TimestampMixin):
    __tablename__ = "scheduled_report_exports"
    id = Column(Integer, primary_key=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id", ondelete="CASCADE"), index=True)
    report_type = Column(String(50), nullable=False)
    frequency = Column(String(20), default="weekly", nullable=False)
    email = Column(String(255))
    granularity = Column(String(20), default="daily", nullable=False)
    created_by = Column(Integer, ForeignKey("users.id"))
    last_run_at = Column(DateTime)
