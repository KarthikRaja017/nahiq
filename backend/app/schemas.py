"""Pydantic v2 schemas — request/response contracts for /api/v1."""
from datetime import date, datetime
from typing import Any, Optional

from pydantic import BaseModel, EmailStr, Field, field_validator

# Exactly five platform roles (clarified 2026-12-05).
ROLES = {"super_admin", "city_manager", "key_account_manager", "shop_owner", "customer"}
# Roles creatable by public self-registration. Staff roles (city_manager,
# key_account_manager, super_admin) are created ONLY by a Super Admin via
# POST /api/v1/admin/staff — see routers/auth.py + routers/admin.py.
PUBLIC_REGISTER_ROLES = {"customer", "shop_owner"}


# ---------- Auth ----------
class RegisterIn(BaseModel):
    email: EmailStr
    phone: Optional[str] = None
    password: str = Field(min_length=6)
    full_name: Optional[str] = None
    role: str = "customer"
    # Phase 3 — must be True for new signups (the client shows the terms
    # and records acceptance); the endpoint rejects True-absent payloads.
    terms_accepted: Optional[bool] = None

    @field_validator("role")
    @classmethod
    def _role(cls, v):
        if v not in ROLES:
            raise ValueError(f"role must be one of {sorted(ROLES)}")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class OtpRequestIn(BaseModel):
    phone: str = Field(min_length=6)


class OtpVerifyIn(BaseModel):
    phone: str
    code: str = Field(min_length=4, max_length=10)


class UserOut(BaseModel):
    id: int
    email: str
    phone: Optional[str] = None
    full_name: Optional[str] = None
    role: str
    city_id: Optional[int] = None
    is_active: bool
    terms_version: Optional[str] = None
    terms_accepted_at: Optional[datetime] = None
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


# ---------- Cities / staff / KAM mappings (Super Admin only) ----------
class CityCreate(BaseModel):
    name: str
    state: str = "Tamil Nadu"


class CityOut(BaseModel):
    id: int
    name: str
    state: Optional[str] = None
    is_active: bool
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class StaffCreate(BaseModel):
    email: EmailStr
    phone: Optional[str] = None
    password: str = Field(min_length=6)
    full_name: Optional[str] = None
    role: str  # city_manager | key_account_manager | super_admin
    city_id: Optional[int] = None  # required for city_manager

    @field_validator("role")
    @classmethod
    def _role(cls, v):
        if v not in {"city_manager", "key_account_manager", "super_admin"}:
            raise ValueError("role must be city_manager, key_account_manager or super_admin")
        return v


class KAMMappingCreate(BaseModel):
    kam_user_id: int
    restaurant_id: int


class KAMMappingOut(BaseModel):
    id: int
    kam_user_id: int
    restaurant_id: int
    assigned_by: Optional[int] = None
    is_active: bool
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class AuthOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Restaurants / menus ----------
FSSAI_RE = r"^\d{14}$"
GSTIN_RE = r"^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$"


class RestaurantCreate(BaseModel):
    name: str
    description: Optional[str] = None
    cuisine_type: Optional[str] = None
    city: str
    area: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    image_url: Optional[str] = None
    is_veg: bool = False
    avg_prep_time_minutes: int = 20
    slot_duration_minutes: int = 30
    default_slot_capacity: int = 10
    # FSSAI: 14-digit licence number + expiry are required on onboarding.
    fssai_license_number: str = Field(pattern=FSSAI_RE)
    fssai_valid_until: date
    fssai_document_url: Optional[str] = None
    gstin: Optional[str] = Field(default=None, pattern=GSTIN_RE)
    # Phase 3 — must be True on onboarding (partner-terms acceptance step).
    terms_accepted: Optional[bool] = None


class RestaurantVerifyIn(BaseModel):
    approved: bool
    rejection_reason: Optional[str] = None


class FssaiRenewalIn(BaseModel):
    fssai_document_url: Optional[str] = None
    fssai_valid_until: date
    fssai_license_number: Optional[str] = Field(default=None, pattern=FSSAI_RE)


class MenuItemCreate(BaseModel):
    category_id: Optional[int] = None
    name: str
    description: Optional[str] = None
    price_paise: int = Field(gt=0)
    # Phase 4 (Scale): optional cost price — margin in reports only when set.
    cost_price_paise: Optional[int] = Field(default=None, ge=0)
    is_veg: bool = True
    is_available: bool = True
    prep_time_minutes: int = 15
    image_url: Optional[str] = None


class MenuItemUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    price_paise: Optional[int] = Field(default=None, gt=0)
    cost_price_paise: Optional[int] = Field(default=None, ge=0)
    is_veg: Optional[bool] = None
    is_available: Optional[bool] = None
    prep_time_minutes: Optional[int] = None
    image_url: Optional[str] = None
    category_id: Optional[int] = None


class MenuCategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: Optional[str] = None
    image_url: Optional[str] = None
    sort_order: int = 0


class MenuCategoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    image_url: Optional[str] = None
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None


class RestaurantUpdate(BaseModel):
    description: Optional[str] = None
    cuisine_type: Optional[str] = None
    image_url: Optional[str] = None
    avg_prep_time_minutes: Optional[int] = Field(default=None, ge=1, le=240)
    is_veg: Optional[bool] = None


class UploadSignIn(BaseModel):
    restaurant_id: int
    kind: str  # menu|category|logo|cover|fssai|gallery|product|variant|addon|banner|offer|cuisine|zone
    filename: str
    content_type: str
    size_bytes: int = Field(gt=0)

    @field_validator("kind")
    @classmethod
    def _kind(cls, v):
        if v not in {"menu", "category", "logo", "cover", "fssai", "gallery", "product",
                     "variant", "addon", "banner", "offer", "cuisine", "zone"}:
            raise ValueError("kind must be menu, category, logo, cover, fssai, gallery, product, variant, addon, banner, offer, cuisine or zone")
        return v


# ---------- Carts ----------
class CartCreate(BaseModel):
    restaurant_id: int


class CartItemCreate(BaseModel):
    menu_item_id: int
    quantity: int = Field(default=1, gt=0)
    customisations: Optional[Any] = None


# ---------- Pickup / orders ----------
class SlotOut(BaseModel):
    id: int
    restaurant_id: int
    date: date
    start_time: str
    end_time: str
    capacity: int
    reserved_count: int
    remaining: int
    is_available: bool
    earliest_pickup_time: Optional[str] = None

    model_config = {"from_attributes": True}


class OrderItemIn(BaseModel):
    menu_item_id: int
    quantity: int = Field(default=1, gt=0)
    customisations: Optional[Any] = None
    # Phase 4 — server-side variant/add-on pricing. variant_id / addon_ids
    # are resolved against the DB; unit_price_paise, if a client sends it,
    # is IGNORED (the server recomputes from menu prices).
    variant_id: Optional[int] = None
    addon_ids: Optional[list[int]] = None
    unit_price_paise: Optional[int] = None


class OrderCreate(BaseModel):
    cart_id: Optional[int] = None
    restaurant_id: int
    outlet_id: Optional[int] = None
    # Phase 1 — Quick Pickup (default) needs no slot; scheduled pickup
    # requires a slot AND a scheduled_pickup_at.
    pickup_slot_id: Optional[int] = None
    pickup_mode: str = "quick"  # quick|scheduled
    scheduled_pickup_at: Optional[datetime] = None
    payment_method: str = "UPI"
    items: Optional[list[OrderItemIn]] = None
    idempotency_key: Optional[str] = None
    coupon_code: Optional[str] = None
    # Phase 2 — one discount per order: coupon_code OR offer_id, never both.
    offer_id: Optional[int] = None
    # Phase 4 (Scale) — loyalty points to redeem (server-validated; the
    # points move only when the order reaches PAID).
    points_redeemed: int = 0
    # Client-sent totals are IGNORED — the server recomputes subtotal/GST/
    # total from menu prices, variant/add-on deltas and the coupon.
    subtotal_paise: Optional[int] = None
    total_paise: Optional[int] = None


class OrderStatusUpdate(BaseModel):
    status: str
    reason: Optional[str] = None


class PickupVerifyIn(BaseModel):
    otp: str


# ---------- Payments / refunds ----------
class RefundCreate(BaseModel):
    order_id: int
    amount_paise: Optional[int] = Field(default=None, gt=0)
    reason: Optional[str] = None


# ---------- Subscriptions ----------
class SubscriptionCreate(BaseModel):
    restaurant_id: int
    plan_id: int


class SubscribeIn(BaseModel):
    restaurant_id: int
    plan_code: str  # starter|growth|pro
    billing_cycle: str = "monthly"  # monthly|annual


class ChangePlanIn(BaseModel):
    plan_code: str
    billing_cycle: str = "monthly"


class OutletCreate(BaseModel):
    name: str
    address: Optional[str] = None
    city: Optional[str] = None
    phone: Optional[str] = None
    # Phase 4 (Scale): per-outlet pickup counter / instructions / capacity.
    pickup_counter: Optional[str] = None
    pickup_instructions: Optional[str] = None
    slot_capacity: int = 10
    max_concurrent_orders: int = 10
    max_orders_per_15min: int = 5


class OutletUpdate(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    phone: Optional[str] = None
    is_active: Optional[bool] = None
    pickup_counter: Optional[str] = None
    pickup_instructions: Optional[str] = None
    slot_capacity: Optional[int] = None
    max_concurrent_orders: Optional[int] = None
    max_orders_per_15min: Optional[int] = None


class OutletOverrideIn(BaseModel):
    menu_item_id: int
    price_paise: Optional[int] = Field(default=None, ge=0)
    is_available: bool = True


class OutletHoursPut(BaseModel):
    hours: list[dict]  # [{day_of_week, open_time, close_time, is_closed}]


class OutletStaffAssignIn(BaseModel):
    user_id: int
    role: str = "staff"


class RestaurantStaffAddIn(BaseModel):
    user_id: int
    role: str = "staff"


# ---------- Reviews ----------
class ReviewCreate(BaseModel):
    order_id: int
    rating: int = Field(ge=1, le=5)
    comment: Optional[str] = None


# ---------- Notifications / support ----------
class NotificationCreate(BaseModel):
    user_id: int
    title: str
    body: Optional[str] = None
    type: str = "info"
    reference_id: Optional[int] = None


class SupportTicketCreate(BaseModel):
    subject: str
    message: str
    category: str = "general"
    restaurant_id: Optional[int] = None
    order_id: Optional[int] = None


class SupportTicketUpdate(BaseModel):
    status: Optional[str] = None


# ---------- Phase 4 ----------

class VariantCreate(BaseModel):
    name: str
    price_delta_paise: int = 0
    is_available: bool = True


class VariantUpdate(BaseModel):
    name: Optional[str] = None
    price_delta_paise: Optional[int] = None
    is_available: Optional[bool] = None


class AddonCreate(BaseModel):
    name: str
    price_paise: int = Field(default=0, ge=0)
    is_available: bool = True


class AddonUpdate(BaseModel):
    name: Optional[str] = None
    price_paise: Optional[int] = Field(default=None, ge=0)
    is_available: Optional[bool] = None


class CustomisationGroupCreate(BaseModel):
    name: str
    min_selections: int = 0
    max_selections: int = 1
    is_required: bool = False


class CustomisationGroupUpdate(BaseModel):
    name: Optional[str] = None
    min_selections: Optional[int] = None
    max_selections: Optional[int] = None
    is_required: Optional[bool] = None


class RestaurantHourIn(BaseModel):
    day_of_week: int = Field(ge=0, le=6)  # 0=Mon .. 6=Sun
    open_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    close_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    is_closed: bool = False


class RestaurantHoursPut(BaseModel):
    hours: list[RestaurantHourIn]


class SlotOverrideIn(BaseModel):
    day_of_week: Optional[int] = Field(default=None, ge=0, le=6)  # null = every day
    slot_start: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")  # null = every slot
    capacity: int = Field(gt=0)


class AvailabilityPatch(BaseModel):
    is_open: Optional[bool] = None
    busy_mode: Optional[bool] = None
    slot_overrides: Optional[list[SlotOverrideIn]] = None


class RestaurantStaffInviteIn(BaseModel):
    email: EmailStr
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: str = "cashier"  # cashier|kds|pickup-verifier|manager

    @field_validator("role")
    @classmethod
    def _role(cls, v):
        from app.core.deps import RESTAURANT_STAFF_ROLES

        allowed = RESTAURANT_STAFF_ROLES - {"owner"}
        if v not in allowed:
            raise ValueError(f"role must be one of {sorted(allowed)}")
        return v


class RestaurantStaffUpdate(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None

    @field_validator("role")
    @classmethod
    def _role(cls, v):
        if v is None:
            return v
        from app.core.deps import RESTAURANT_STAFF_ROLES

        if v not in RESTAURANT_STAFF_ROLES:
            raise ValueError(f"role must be one of {sorted(RESTAURANT_STAFF_ROLES)}")
        return v


class CouponCreate(BaseModel):
    code: str = Field(min_length=2, max_length=50)
    restaurant_id: Optional[int] = None  # null = platform-wide (Super Admin only)
    discount_type: str = Field(pattern=r"^(percent|flat)$")
    discount_value: int = Field(gt=0)
    min_order_paise: int = Field(default=0, ge=0)
    max_uses: Optional[int] = Field(default=None, gt=0)
    valid_from: Optional[datetime] = None
    valid_until: Optional[datetime] = None
    # Phase 1 — who funds the offer: restaurant_funded | nahiq_funded.
    funding_source: str = "restaurant_funded"
    image_url: Optional[str] = None
    # Phase 2 — rules enforced server-side (services/coupons.py).
    max_discount_paise: Optional[int] = Field(default=None, ge=0)
    first_order_only: bool = False
    per_customer_limit: Optional[int] = Field(default=None, gt=0)
    product_ids: Optional[list[int]] = None
    category_ids: Optional[list[int]] = None
    outlet_ids: Optional[list[int]] = None
    zone_ids: Optional[list[str]] = None

    @field_validator("discount_value")
    @classmethod
    def _percent_cap(cls, v, info):
        if info.data.get("discount_type") == "percent" and v > 100:
            raise ValueError("percent discount_value must be <= 100")
        return v


class CouponValidateIn(BaseModel):
    code: str
    restaurant_id: Optional[int] = None
    subtotal_paise: int = Field(ge=0)
    # Phase 2 — item/outlet/zone context so product/category/outlet/zone
    # restrictions can be checked server-side.
    items: Optional[list[dict]] = None
    outlet_id: Optional[int] = None
    zone_ids: Optional[list[str]] = None


class CouponUpdate(BaseModel):
    is_active: Optional[bool] = None
    valid_until: Optional[datetime] = None
    max_uses: Optional[int] = Field(default=None, gt=0)
    max_discount_paise: Optional[int] = Field(default=None, ge=0)
    first_order_only: Optional[bool] = None
    per_customer_limit: Optional[int] = Field(default=None, gt=0)
    product_ids: Optional[list[int]] = None
    category_ids: Optional[list[int]] = None
    outlet_ids: Optional[list[int]] = None
    zone_ids: Optional[list[str]] = None


class CustomerAddressIn(BaseModel):
    label: Optional[str] = "home"
    address_line1: Optional[str] = None
    address_line2: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_default: bool = False


class CustomerAddressUpdate(BaseModel):
    label: Optional[str] = None
    address_line1: Optional[str] = None
    address_line2: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_default: Optional[bool] = None


class FavouriteIn(BaseModel):
    restaurant_id: int


class CartSyncItemIn(BaseModel):
    menu_item_id: int
    quantity: int = Field(default=1, gt=0)
    customisations: Optional[Any] = None
    variant_id: Optional[int] = None
    addon_ids: Optional[list[int]] = None


class CartSyncIn(BaseModel):
    restaurant_id: int
    items: Optional[list[CartSyncItemIn]] = None


class PasswordResetRequestIn(BaseModel):
    email: EmailStr


class PasswordResetConfirmIn(BaseModel):
    token: str = Field(min_length=10)
    new_password: str = Field(min_length=6)


class WaitlistIn(BaseModel):
    email: EmailStr
    source: str = "homepage"


# ---------- Phase 1: customisation engine / zones / capacity / images ----------

class CustomizationOptionIn(BaseModel):
    name: str
    extra_price_paise: int = Field(default=0, ge=0)
    is_available: bool = True
    is_default: bool = False
    display_order: int = 0
    image_url: Optional[str] = None


class CustomizationOptionUpdate(BaseModel):
    name: Optional[str] = None
    extra_price_paise: Optional[int] = Field(default=None, ge=0)
    is_available: Optional[bool] = None
    is_default: Optional[bool] = None
    display_order: Optional[int] = None
    image_url: Optional[str] = None


class CustomizationConditionIn(BaseModel):
    depends_on_option_id: Optional[str] = None
    depends_on_group_id: Optional[str] = None
    operator: str = "selected"  # selected|not_selected


class CustomizationGroupIn(BaseModel):
    name: str
    description: Optional[str] = None
    selection_type: str = "single"  # single|multi|text
    required: bool = False
    min_selections: int = Field(default=0, ge=0)
    max_selections: Optional[int] = Field(default=None, ge=1)
    display_order: int = 0
    options: list[CustomizationOptionIn] = []
    conditions: list[CustomizationConditionIn] = []

    @field_validator("selection_type")
    @classmethod
    def _sel(cls, v):
        if v not in {"single", "multi", "text"}:
            raise ValueError("selection_type must be single, multi or text")
        return v


class CustomizationGroupUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    selection_type: Optional[str] = None
    required: Optional[bool] = None
    min_selections: Optional[int] = Field(default=None, ge=0)
    max_selections: Optional[int] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None


class ProductGroupAttachIn(BaseModel):
    group_id: str
    display_order: int = 0
    overrides: Optional[dict] = None


class CustomizationTemplateIn(BaseModel):
    name: str
    is_shared: bool = False
    group_ids: list[str] = []


class TemplateAttachIn(BaseModel):
    template_id: str
    menu_item_ids: list[int]


class ZoneIn(BaseModel):
    name: str
    slug: Optional[str] = None
    type: str = "other"  # college|it_park|corporate|food_court|other
    city: Optional[str] = None
    area: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    pickup_points: Optional[Any] = None
    operating_rules: Optional[Any] = None
    banner_image_url: Optional[str] = None
    is_active: bool = True

    @field_validator("type")
    @classmethod
    def _type(cls, v):
        if v not in {"college", "it_park", "corporate", "food_court", "other"}:
            raise ValueError("type must be college, it_park, corporate, food_court or other")
        return v


class ZoneUpdate(BaseModel):
    name: Optional[str] = None
    type: Optional[str] = None
    city: Optional[str] = None
    area: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    pickup_points: Optional[Any] = None
    operating_rules: Optional[Any] = None
    banner_image_url: Optional[str] = None
    is_active: Optional[bool] = None


class KitchenCapacityIn(BaseModel):
    max_concurrent_orders: int = Field(default=10, ge=1)
    max_orders_per_15min: int = Field(default=5, ge=1)
    staff_count: int = Field(default=2, ge=1)
    counter_count: int = Field(default=1, ge=1)
    busy_mode: bool = False
    ordering_paused: bool = False
    # Phase 3: prep-minutes throughput per staff per 15-min bucket + reasons.
    throughput_prep_minutes_per_staff_15min: int = Field(default=30, ge=5)
    busy_reason: Optional[str] = None
    pause_message: Optional[str] = None


class PrepTimeRuleIn(BaseModel):
    menu_item_id: Optional[int] = None
    category: Optional[str] = None
    base_prep_minutes: int = Field(gt=0)


class ImageAssetIn(BaseModel):
    owner_type: str  # restaurant|menu_item|coupon|zone|platform
    owner_id: str
    kind: str  # logo|cover|gallery|product|variant|addon|banner|offer|ad|cuisine|zone
    storage_path: str
    url: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    alt_text: Optional[str] = None
    sort_order: int = 0
    is_public: bool = True


class PickupPassOut(BaseModel):
    order_id: int
    qr_token: str
    otp: str
    expires_at: Optional[datetime] = None


class PickupQrVerifyIn(BaseModel):
    qr_token: str


class ReviewReportIn(BaseModel):
    reason: Optional[str] = None


class ReviewModerateIn(BaseModel):
    is_hidden: bool


# ---------- Phase 2 (Growth): offers / advertising ----------

class OfferCreate(BaseModel):
    restaurant_id: Optional[int] = None  # null = platform-wide (Super Admin only)
    name: str
    description: Optional[str] = None
    discount_type: str = Field(pattern=r"^(percent|fixed|bogo|free_item)$")
    discount_value: int = Field(default=0, ge=0)
    min_order_paise: int = Field(default=0, ge=0)
    max_discount_paise: Optional[int] = Field(default=None, ge=0)
    buy_quantity: Optional[int] = Field(default=None, ge=1)
    free_quantity: Optional[int] = Field(default=None, ge=1)
    free_item_id: Optional[int] = None
    product_ids: Optional[list[int]] = None
    category_ids: Optional[list[int]] = None
    outlet_ids: Optional[list[int]] = None
    zone_ids: Optional[list[str]] = None
    customer_eligibility: str = "all"  # all|first_order|returning
    # Phase 3 targeted audience: all|lapsed|inactive + min inactive days.
    target_audience: str = "all"
    min_inactive_days: int = Field(default=14, ge=0)
    valid_from: Optional[datetime] = None
    valid_until: Optional[datetime] = None
    funding_source: str = "restaurant_funded"
    image_url: Optional[str] = None

    @field_validator("target_audience")
    @classmethod
    def _audience(cls, v):
        if v not in {"all", "lapsed", "inactive"}:
            raise ValueError("target_audience must be all, lapsed or inactive")
        return v

    @field_validator("discount_type")
    @classmethod
    def _type_rules(cls, v, info):
        return v

    @field_validator("customer_eligibility")
    @classmethod
    def _elig(cls, v):
        if v not in {"all", "first_order", "returning"}:
            raise ValueError("customer_eligibility must be all, first_order or returning")
        return v

    @field_validator("funding_source")
    @classmethod
    def _funding(cls, v):
        if v not in {"restaurant_funded", "nahiq_funded"}:
            raise ValueError("funding_source must be restaurant_funded or nahiq_funded")
        return v


class OfferUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    discount_type: Optional[str] = None
    discount_value: Optional[int] = Field(default=None, ge=0)
    min_order_paise: Optional[int] = Field(default=None, ge=0)
    max_discount_paise: Optional[int] = None
    buy_quantity: Optional[int] = Field(default=None, ge=1)
    free_quantity: Optional[int] = Field(default=None, ge=1)
    free_item_id: Optional[int] = None
    product_ids: Optional[list[int]] = None
    category_ids: Optional[list[int]] = None
    outlet_ids: Optional[list[int]] = None
    zone_ids: Optional[list[str]] = None
    customer_eligibility: Optional[str] = None
    target_audience: Optional[str] = None
    min_inactive_days: Optional[int] = Field(default=None, ge=0)
    valid_from: Optional[datetime] = None
    valid_until: Optional[datetime] = None
    image_url: Optional[str] = None
    is_active: Optional[bool] = None


class OfferValidateIn(BaseModel):
    offer_id: int
    restaurant_id: Optional[int] = None
    subtotal_paise: int = Field(ge=0)
    items: Optional[list[dict]] = None
    outlet_id: Optional[int] = None
    zone_ids: Optional[list[str]] = None


class AdPackageIn(BaseModel):
    code: str
    name: str
    description: Optional[str] = None
    price_paise: int = Field(ge=0)
    duration_days: int = Field(gt=0)
    is_active: bool = True


class AdPackageUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    price_paise: Optional[int] = Field(default=None, ge=0)
    duration_days: Optional[int] = Field(default=None, gt=0)
    is_active: Optional[bool] = None


class AdCampaignCreate(BaseModel):
    restaurant_id: int
    package_code: str  # local_boost|featured|popular_choice|zone_sponsor|monthly_spotlight
    outlet_id: Optional[int] = None
    zone_id: Optional[str] = None
    starts_at: Optional[datetime] = None
    creative_url: Optional[str] = None
    creative_storage_path: Optional[str] = None
    # Demo payment (no live gateway configured): payment_status is
    # recorded as 'demo' and labelled as such in every UI.
    demo_payment: bool = True


class AdCampaignReviewIn(BaseModel):
    approved: bool
    reason: Optional[str] = None


class AdEventIn(BaseModel):
    campaign_id: int
    event_type: str = Field(pattern=r"^(impression|click|menu_visit)$")


class FavouriteItemIn(BaseModel):
    menu_item_id: int


class CustomerProfileIn(BaseModel):
    display_name: Optional[str] = None
    dietary_preference: Optional[str] = None
    date_of_birth: Optional[date] = None
    avatar_url: Optional[str] = None


# ---------- Phase 3 (Differentiation) ----------

class GroupOrderCreate(BaseModel):
    restaurant_id: int
    title: Optional[str] = None
    deadline_at: datetime  # organiser-set cutoff; adds blocked after it


class GroupOrderItemAdd(BaseModel):
    menu_item_id: int
    quantity: int = Field(default=1, ge=1, le=20)
    customisations: Optional[Any] = None


class GroupOrderCheckoutIn(BaseModel):
    payment_method: str = "UPI"
    pickup_mode: str = "quick"  # quick|scheduled
    scheduled_pickup_at: Optional[datetime] = None
    pickup_slot_id: Optional[int] = None


class ZonePickupPointIn(BaseModel):
    name: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    instructions: Optional[str] = None
    sort_order: int = 0
    is_active: bool = True


class ZonePickupPointUpdate(BaseModel):
    name: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    instructions: Optional[str] = None
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None
