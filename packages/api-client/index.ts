/**
 * @nahiq/api-client — typed fetch client for the NahiQ FastAPI backend.
 * Framework-agnostic: used by apps/web, apps/restaurant, apps/admin (and
 * apps/mobile via its own EXPO_PUBLIC_API_URL). No secrets here.
 */

export type OrderStatus =
  | "PENDING_ACCEPTANCE" | "ACCEPTED" | "PREPARING" | "READY"
  | "COLLECTED" | "REJECTED" | "CANCELLED" | "REFUND_PENDING" | "REFUNDED";
export type PaymentStatus =
  | "PENDING" | "AUTHORIZED" | "PAID" | "FAILED"
  | "REFUND_PENDING" | "PARTIALLY_REFUNDED" | "REFUNDED";

export type Role =
  | "super_admin" | "city_manager" | "key_account_manager" | "shop_owner" | "customer";

/** The five platform roles (enforced server-side, 2026-12-05). */
export const ROLES: Role[] = ["super_admin", "city_manager", "key_account_manager", "shop_owner", "customer"];
export const STAFF_ROLES: Role[] = ["super_admin", "city_manager", "key_account_manager"];
export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super Admin",
  city_manager: "City Manager",
  key_account_manager: "Key Account Manager",
  shop_owner: "Shop Owner",
  customer: "Customer",
};
export function roleLabel(role: string | null | undefined): string {
  return (role && ROLE_LABELS[role as Role]) || role || "—";
}
export function isStaffRole(role: string | null | undefined): role is Role {
  return role === "super_admin" || role === "city_manager" || role === "key_account_manager";
}

export interface User {
  id: number; email: string; phone?: string | null; role: Role;
  full_name?: string | null; city_id?: number | null; is_active?: boolean;
  /** Phase 3 — accepted terms version + timestamp (null for pre-Phase 3 accounts). */
  terms_version?: string | null; terms_accepted_at?: string | null;
  created_at?: string | null;
}
/** What GET /admin/my-scope returns: the caller's role + scope. */
export interface MyScope {
  role: Role; city_id: number | null; city_name: string | null;
  restaurant_ids: number[] | null; unrestricted: boolean;
  my_restaurants?: MyRestaurantStatus[];
}
export interface City { id: number; name: string; state?: string | null; is_active: boolean; created_at?: string | null }
export interface StaffUser extends User { city_name?: string | null; restaurant_ids?: number[] }
export interface KamMapping {
  id: number; kam_user_id: number; restaurant_id: number;
  assigned_by?: number | null; is_active: boolean; created_at?: string | null;
}
/** Restaurant as the backend actually serialises it (numeric ids). */
export interface ScopedRestaurant {
  id: number; owner_id?: number | null; name: string; description?: string | null;
  cuisine_type?: string | null; city: string; city_id?: number | null;
  area?: string | null; address?: string | null; phone?: string | null; email?: string | null;
  image_url?: string | null;
  is_veg?: boolean; is_verified?: boolean; is_active?: boolean;
  rating?: number | null; rating_count?: number | null;
  avg_prep_time_minutes?: number | null;
  /** Phase 1 compliance. */
  fssai_license_number?: string | null; fssai_valid_until?: string | null;
  fssai_document_url?: string | null; gstin?: string | null;
  verification_status?: "pending" | "approved" | "rejected" | "suspended_fssai_expired" | string;
  accepts_orders?: boolean; verified_by?: number | null; verified_at?: string | null;
  rejection_reason?: string | null; fssai_status?: "valid" | "expiring_soon" | "expired" | string;
  subscription_plan?: string | null;
  /** Phase 3 — accepted partner-terms version + timestamp. */
  terms_version?: string | null; terms_accepted_at?: string | null;
}
/** Approval status for one of the caller's own restaurants (GET /admin/my-scope). */
export interface MyRestaurantStatus {
  id: number; name: string; is_verified: boolean; is_active: boolean;
  verification_status: string; rejection_reason?: string | null;
  fssai_valid_until?: string | null; fssai_status?: string;
}
export interface AnalyticsRestaurantRow {
  restaurant_id: number; total_orders: number; paid_orders: number;
  revenue_paise: number; avg_order_value_paise: number; cancellations: number;
  daily_sales: { date: string; orders: number; sales_paise: number }[];
  popular_items: { item_name: string; quantity: number; sales_paise: number }[];
}
export interface AnalyticsByRestaurantRow {
  restaurant_id: number; name: string; city?: string | null; area?: string | null;
  total_orders: number; paid_orders: number; revenue_paise: number;
  avg_order_value_paise: number; cancellations: number;
  completion_rate: number; repeat_customers: number;
}
export interface AnalyticsOverview {
  scope: MyScope; total_orders: number; total_revenue_paise: number;
  total_cancellations: number; restaurants: AnalyticsRestaurantRow[];
  by_restaurant?: AnalyticsByRestaurantRow[];
  by_area?: { city?: string | null; area?: string | null; total_orders: number; paid_orders: number; revenue_paise: number; avg_order_value_paise: number; cancellations: number }[];
  by_city?: { city?: string | null; total_orders: number; paid_orders: number; revenue_paise: number; avg_order_value_paise: number; cancellations: number }[];
  daily_series?: { date: string; orders: number; revenue_paise: number }[];
  filtered?: { total_orders: number; paid_orders: number; revenue_paise: number; avg_order_value_paise: number; cancellations: number; completion_rate: number; repeat_customers: number };
}
export interface AdminOverview {
  scope: MyScope; users: number | null; restaurants: number;
  pending_restaurants: number; orders: number; revenue_paise: number;
}
export interface RestaurantCreateInput {
  name: string; description?: string; cuisine_type?: string; city: string;
  area?: string; address?: string; phone?: string; email?: string;
  image_url?: string;
  is_veg?: boolean; avg_prep_time_minutes?: number;
  slot_duration_minutes?: number; default_slot_capacity?: number;
  fssai_license_number: string; fssai_valid_until: string;
  fssai_document_url?: string; gstin?: string;
  /** Phase 3 — partner-terms acceptance, required on onboarding. */
  terms_accepted?: boolean;
}
export interface RestaurantOutletInfo {
  id: number; name: string; address?: string | null; city?: string | null;
  phone?: string | null; is_active: boolean;
  pickup_counter?: string | null; pickup_instructions?: string | null;
  slot_capacity?: number; max_concurrent_orders?: number; max_orders_per_15min?: number;
  hours?: { day_of_week: number; open_time: string; close_time: string; is_closed: boolean }[];
  price_overrides?: { menu_item_id: number; price_paise: number | null; is_available: boolean }[];
}

export interface Restaurant {
  id: string; name: string; slug: string; description?: string | null;
  city: string; area?: string | null; address?: string | null;
  cuisines: string[]; rating?: number | null; rating_count?: number | null; is_open: boolean;
  accepts_orders: boolean; avg_pickup_minutes?: number | null;
  logo_url?: string | null; cover_url?: string | null;
  /** Phase 4 (Scale) — outlets with their own hours, capacity and prices. */
  outlets?: RestaurantOutletInfo[];
  /** Phase 1 — active sponsored listing (labelled "Sponsored" in the app). */
  sponsored?: boolean;
  /** Phase 2 — cheapest available dish (paise); drives the price sort. */
  min_price_paise?: number | null;
  /** Pure-veg restaurant (server serialises it; drives the veg filter). */
  is_veg?: boolean;
}
export interface MenuItem {
  id: string; category_id?: string | null; name: string; description?: string | null;
  price_paise: number; is_veg: boolean; is_available: boolean;
  image_url?: string | null; prep_minutes?: number | null;
  prep_time_minutes?: number | null;
}
export interface MenuCategory {
  id: string | number;
  name: string;
  description?: string | null;
  image_url?: string | null;
  sort_order?: number;
  items: MenuItem[];
}
export interface RestaurantMenuResponse {
  restaurant_id: string | number;
  categories: MenuCategory[];
  uncategorised: MenuItem[];
}

/** A restaurant with server-computed location fields (Milestone 4). */
export interface NearbyRestaurant extends Restaurant {
  latitude?: number | null; longitude?: number | null;
  distance_km: number; eta_minutes: number;
  pickup_available_today: boolean;
  break_fit?: BreakFit | null;
}
export interface NearbyResponse {
  location: { latitude: number; longitude: number };
  radius_km: number; count: number; restaurants: NearbyRestaurant[];
}
export interface AlongRouteResponse {
  origin: { latitude: number; longitude: number };
  destination: { latitude: number; longitude: number };
  corridor_km: number; mode: "osrm" | "straight_line";
  route_distance_km: number; route_duration_minutes: number;
  route_geometry: [number, number][];
  count: number;
  restaurants: (NearbyRestaurant & {
    distance_from_route_km: number; distance_along_route_km: number;
  })[];
}
export interface PickupSlot { id: string; date: string; start_time: string; end_time: string; capacity: number; remaining: number }
export interface OrderItem {
  id?: string | number;
  menu_item_id: string | number;
  name?: string;
  item_name?: string;
  quantity: number;
  unit_price_paise: number;
  line_total_paise?: number;
  image_url?: string | null;
  customisations?: Record<string, unknown> | null;
  customisation_snapshots?: { group_name: string; option_name?: string | null; extra_price_paise: number; quantity: number }[];
}
export interface Order {
  id: string; order_number?: string; restaurant_id: string; outlet_id?: string | null;
  user_id?: number;
  status: OrderStatus; payment_status: PaymentStatus; payment_method?: string | null;
  subtotal_paise?: number; discount_paise?: number; coupon_code?: string | null;
  offer_id?: number | null; discount_funding_source?: string | null;
  gst_paise?: number; total_paise: number; pickup_slot_id?: string | null; pickup_otp?: string | null;
  pickup_mode?: "quick" | "scheduled"; scheduled_pickup_at?: string | null;
  items?: OrderItem[];
  created_at: string;
}
export interface SubscriptionPlan {
  id: string; name: string; code?: string; price_paise: number;
  monthly_price_paise?: number; annual_price_paise?: number;
  is_recommended?: boolean; entitlements?: Record<string, unknown>;
  interval: string; features: string[];
}
/** A restaurant subscription (Phase 2 billing). */
export interface Subscription {
  id: number; restaurant_id: number; restaurant_name?: string | null;
  plan_id: number; plan?: SubscriptionPlan | null; effective_plan?: string | null;
  status: string; billing_cycle: string; outlet_count_at_billing: number;
  discount_percent: number; is_founding_offer: boolean;
  founding_slot_number?: number | null; trial_ends_at?: string | null;
  price_locked_until?: string | null; current_period_start?: string | null;
  current_period_end?: string | null; cancel_at_period_end: boolean;
  auto_renew?: boolean; started_at?: string | null; ends_at?: string | null;
  founding_trial_active?: boolean; outlet_count?: number;
  pricing?: {
    unit_price_paise: number; discounted_unit_price_paise: number;
    outlet_count: number; discount_percent: number; subtotal_paise: number;
    cgst_paise: number; sgst_paise: number; igst_paise: number;
    tax_paise: number; total_paise: number; billing_cycle: string;
  };
  invoice_id?: number | null; invoice_number?: string | null;
}
export interface FoundingStatus { claimed: number; remaining: number; is_available: boolean; limit: number }
/** Phase 4 — hours / availability / staff / coupons / customer. */
export interface RestaurantHour { day_of_week: number; open_time: string; close_time: string; is_closed: boolean }
export interface HoursResponse {
  restaurant_id: number; hours: RestaurantHour[];
  availability: { restaurant_id: number; is_open: boolean; busy_mode: boolean; accepts_orders: boolean };
}
export interface AvailabilityPatch {
  is_open?: boolean; busy_mode?: boolean;
  slot_overrides?: { day_of_week?: number | null; slot_start?: string | null; capacity: number }[];
}
export interface RestaurantStaffMember {
  id: number; restaurant_id: number; user_id: number; email?: string | null;
  full_name?: string | null; role: string; is_active: boolean; created_account?: boolean;
}
export interface ItemVariant { id: number; menu_item_id: number; name: string; price_delta_paise: number; is_available: boolean }
export interface ItemAddon { id: number; menu_item_id: number; name: string; price_paise: number; is_available: boolean }
export interface Coupon {
  id: number; code: string; restaurant_id?: number | null; discount_type: "percent" | "flat";
  discount_value: number; min_order_paise: number; max_uses?: number | null; used_count: number;
  valid_from?: string | null; valid_until?: string | null; is_active: boolean;
  funding_source?: "restaurant_funded" | "nahiq_funded" | null; image_url?: string | null;
  /** Phase 2 rules (enforced server-side). */
  max_discount_paise?: number | null; first_order_only?: boolean;
  per_customer_limit?: number | null;
  product_ids?: string[]; category_ids?: string[]; outlet_ids?: string[]; zone_ids?: string[];
}
export interface CouponValidation {
  valid: boolean; code: string; restaurant_id?: number | null;
  discount_type: "percent" | "flat"; discount_value: number; discount_paise: number; min_order_paise: number;
  funding_source?: "restaurant_funded" | "nahiq_funded" | null;
  max_discount_paise?: number | null;
}
/** Phase 2 — offer (% / fixed / BOGO / free-item). */
export interface Offer {
  id: number; restaurant_id?: number | null; name: string; description?: string | null;
  discount_type: "percent" | "fixed" | "bogo" | "free_item";
  discount_value: number; min_order_paise: number; max_discount_paise?: number | null;
  buy_quantity?: number | null; free_quantity?: number | null; free_item_id?: number | null;
  product_ids?: string[]; category_ids?: string[]; outlet_ids?: string[]; zone_ids?: string[];
  customer_eligibility: "all" | "first_order" | "returning";
  target_audience?: "all" | "lapsed" | "inactive"; min_inactive_days?: number;
  valid_from?: string | null; valid_until?: string | null;
  funding_source?: "restaurant_funded" | "nahiq_funded" | null; image_url?: string | null;
  is_active: boolean; status: "active" | "scheduled" | "expired";
}
/** Phase 2 — advertising. Packages are data, never UI constants. */
export interface AdPackage {
  id: number; code: "local_boost" | "featured" | "popular_choice" | "zone_sponsor" | "monthly_spotlight" | string;
  name: string; description?: string | null; price_paise: number; duration_days: number; is_active: boolean;
}
export interface AdCampaign {
  id: number; restaurant_id: number; package_id?: number | null; package_code: string;
  package_name: string; package_price_paise?: number | null;
  outlet_id?: number | null; zone_id?: string | null;
  starts_at?: string | null; ends_at?: string | null; creative_url?: string | null;
  status: "draft" | "pending_approval" | "approved" | "rejected" | "active" | "paused" | "expired" | "cancelled";
  review_reason?: string | null; reviewed_by?: number | null; reviewed_at?: string | null;
  payment_status: "demo" | "paid" | "failed" | "unpaid"; payment_reference?: string | null;
  is_live: boolean; impressions: number; clicks: number; menu_visits: number;
  created_at?: string | null;
}
export interface GrowthAnalytics {
  restaurant_id: number; total_orders: number; customers: number;
  repeat_customers: number; repeat_rate: number;
  prep_time_trend: { date: string; avg_prep_minutes: number }[];
  zone_performance: { zone_id: string; zone_name: string; orders: number; revenue_paise: number }[];
  discount_funding: {
    restaurant_funded_paise: number; nahiq_funded_paise: number;
    restaurant_funded_count: number; nahiq_funded_count: number;
    total_discount_paise: number; total_redemptions: number;
  };
  campaigns: {
    total_offers: number; active_coupons: number; total_redemptions: number;
    orders_generated: number; total_discount_funded_paise: number;
    campaign_revenue_paise: number; conversion_rate: number;
    by_campaign: { id: number; name: string; type: "offer" | "coupon"; redemptions: number; discount_paise: number; funding_source: string }[];
  };
  ads: { id: number; package_code: string; status: string; is_live: boolean; impressions: number; clicks: number; menu_visits: number }[];
}
export interface OrderPreview {
  subtotal_paise: number; discount_paise: number; gst_paise: number;
  gst_rate: number; total_paise: number; funding_source: string;
  points_redeemed?: number; points_discount_paise?: number;
  applied?: { type: "coupon" | "offer"; code?: string; name?: string } | null;
}
/** Phase 4 (Scale) — loyalty account + tier. */
export interface LoyaltyAccount {
  user_id: number; points_balance: number; lifetime_earned: number;
  tier: string; trailing_90d_spend_paise: number;
  earn_paise_per_point: number; point_value_paise: number;
  max_redeem_percent: number; date_of_birth?: string | null;
  transactions: { id: number; order_id: number | null; kind: string; points: number; balance_after: number; reason: string | null; created_at: string | null }[];
}
export interface ReorderLine {
  menu_item_id: number; name: string; image_url?: string | null;
  status: "available" | "changed" | "unavailable"; quantity: number;
  old_unit_price_paise: number; current_unit_price_paise?: number | null;
  changes: string[];
}
export interface ReorderPreview {
  order_id: number; restaurant_id: number; lines: ReorderLine[];
  all_available: boolean; has_changes: boolean;
  new_subtotal_paise: number; new_gst_paise: number; new_total_paise: number;
  gst_rate: number;
  reorder_items: { menu_item_id: number; quantity: number }[];
}
export interface FavouriteItem {
  menu_item_id: number; name: string; description?: string | null;
  price_paise: number; is_veg: boolean; is_available: boolean;
  image_url?: string | null; restaurant_id: number; restaurant_name?: string | null;
}
export interface CustomerProfile {
  user_id: number; email: string; phone?: string | null; full_name?: string | null;
  display_name?: string | null; avatar_url?: string | null;
  dietary_preference?: string | null; date_of_birth?: string | null;
}
export interface AdminCustomer {
  id: number; email: string; phone?: string | null; full_name?: string | null;
  is_active: boolean; orders: number; total_spend_paise: number; last_order_at?: string | null;
  redemptions: number;
}
export interface AdminCustomerDetail extends Omit<AdminCustomer, "orders" | "redemptions"> {
  orders: Order[]; favourite_restaurants: { restaurant_id: number; name: string; image_url?: string | null }[];
  favourite_items: FavouriteItem[]; redemptions: Record<string, unknown>[];
  reviews: ReviewOut[]; complaints: Record<string, unknown>[];
}
export interface RefundRow {
  id: number; order_id: number; restaurant_id?: number | null; amount_paise: number;
  reason?: string | null; status: string; initiated_by?: number | null;
  provider_refund_id?: string | null; created_at?: string | null;
}
export interface PlatformPromotions {
  platform_coupons: Record<string, unknown>[];
  platform_offers: Record<string, unknown>[];
  funding_split: GrowthAnalytics["discount_funding"];
}
export interface CartResponse {
  id?: number | null; user_id: number; restaurant_id?: number | null; status: string;
  items: { id?: number; menu_item_id: number; quantity: number; customisations?: unknown; unit_price_paise?: number | null }[];
}
export interface CustomerAddress {
  id: number; label?: string | null; address_line1?: string | null; address_line2?: string | null;
  city?: string | null; state?: string | null; pincode?: string | null;
  latitude?: number | null; longitude?: number | null; is_default: boolean;
}
export interface FavouriteRestaurant {
  restaurant_id: number; name: string; city?: string | null; area?: string | null;
  cuisine_type?: string | null; image_url?: string | null; rating?: number | null; is_veg?: boolean;
}
export interface ReviewOut {
  id: number; order_id: number; restaurant_id: number; user_id: number; rating: number;
  comment?: string | null; is_flagged: boolean; is_hidden: boolean; reported_count: number; created_at?: string | null;
}
export interface Invoice {
  id: number; invoice_number: string; invoice_type: "order" | "subscription";
  order_id?: number | null; subscription_id?: number | null; restaurant_id: number;
  seller_name?: string | null; seller_gstin?: string | null; seller_fssai?: string | null;
  buyer_name?: string | null; buyer_phone?: string | null;
  subtotal_paise: number; cgst_paise: number; sgst_paise: number; igst_paise: number;
  platform_fee_paise: number; total_paise: number; payment_reference?: string | null;
  issued_at?: string | null; financial_year?: string | null;
  line_items: { description: string; quantity: number; unit_price_paise: number; amount_paise: number }[];
}
/** Phase 1 — customisation engine. */
export interface CustomizationOption {
  id: string; name: string; extra_price_paise: number; is_available: boolean;
  is_default: boolean; image_url?: string | null;
}
export interface CustomizationCondition {
  depends_on_option_id?: string | null; depends_on_group_id?: string | null;
  operator: "selected" | "not_selected";
}
export interface CustomizationGroup {
  id: string; restaurant_id?: number; name: string; description?: string | null;
  selection_type: "single" | "multi" | "text"; required: boolean;
  min_selections: number; max_selections?: number | null; display_order: number;
  is_active: boolean; options: CustomizationOption[]; conditions: CustomizationCondition[];
}
export interface CustomizationTemplate {
  id: string; restaurant_id: number; name: string; is_shared: boolean; group_ids: string[];
}
/** Phase 1 — zones, kitchen capacity, ready time, pickup pass, images. */
export interface Zone {
  id: string; name: string; slug: string; type: "college" | "it_park" | "corporate" | "food_court" | "other";
  city?: string | null; area?: string | null; latitude?: number | null; longitude?: number | null;
  pickup_points?: ZonePickupPoint[] | unknown; operating_rules?: Record<string, unknown> | unknown;
  banner_image_url?: string | null; is_active: boolean;
}
export interface ZonePickupPoint {
  id: string; zone_id: string; name: string; latitude?: number | null; longitude?: number | null;
  instructions?: string | null; sort_order: number; is_active: boolean;
}
export interface LiveCapacityBucket {
  bucket_start: string; bucket_end: string; orders: number; prep_minutes: number;
  max_orders: number; prep_minutes_capacity: number; orders_available: number;
  prep_minutes_available: number; is_full: boolean;
}
export interface LiveCapacity {
  restaurant_id: number; generated_at: string;
  limits: { max_orders_per_15min: number; max_concurrent_orders: number; staff_count: number; counter_count: number; prep_minutes_per_bucket: number; throughput_prep_minutes_per_staff_15min: number; busy_mode: boolean; busy_reason?: string | null; ordering_paused: boolean; pause_message?: string | null };
  queue: { orders_ahead: number; position: number };
  busy_mode: boolean; busy_reason?: string | null; ordering_paused: boolean; pause_message?: string | null;
  buckets: LiveCapacityBucket[];
}
/** Phase 3 — break-time fit for one restaurant. */
export interface BreakFit {
  restaurant_id: number; name: string; ready_minutes: number; ready_range_minutes: [number, number];
  travel_minutes?: number | null; distance_km?: number | null; pickup_buffer_minutes: number;
  total_minutes: number; slack_minutes: number; break_minutes: number; fits: boolean;
  reason?: string | null; busy_mode: boolean; queue_position?: number | null;
  quick_pickup_available: boolean; suggested_scheduled_time?: string | null; fit_label: string;
}
export interface BreakTimeResponse {
  break_minutes: number; radius_km: number; zone_id?: string | null;
  fits: BreakFit[]; does_not_fit: BreakFit[]; count_fitting: number;
  message: string; nearest_alternatives: BreakFit[];
}
export interface GroupOrderItem {
  id: number; menu_item_id: number; item_name: string; unit_price_paise: number; quantity: number;
  customisations?: unknown; added_by: string; added_by_user_id: number; created_at?: string | null;
}
export interface GroupOrder {
  id: number; token: string; restaurant_id: number; restaurant_name?: string | null;
  organiser_id: number; organiser_name: string; title?: string | null; deadline_at: string;
  status: "OPEN" | "LOCKED" | "CANCELLED"; order_id?: number | null; share_path: string;
  items: GroupOrderItem[]; item_count: number; estimated_total_paise: number;
  payment_note: string; created_at?: string | null;
}
export interface PersonalisedRecommendations {
  headline: string; reasons: string[]; total_orders: number; orders_last_30_days: number;
  top_dishes: { name: string; orders: number }[]; top_cuisines: { name: string; orders: number }[];
  top_restaurants: { restaurant_id: number; orders: number }[];
  last_order_at?: string | null; offers: (Offer & { reason: string })[]; has_history: boolean;
}
export interface CampaignAnalytics {
  campaign_id: number; restaurant_id: number; package_code: string; package_name: string;
  status: string; is_live: boolean; attribution_rule: string;
  impressions: number; clicks: number; menu_visits: number; ctr_percent: number;
  attributed_orders: number; attributed_revenue_paise: number; spend_paise: number;
  revenue_per_rupee_spent?: number | null;
  best_creative: { creative_url?: string | null; impressions: number; clicks: number; ctr_percent: number };
  daily_series: { date: string; impressions: number; clicks: number; menu_visits: number; attributed_orders: number; attributed_revenue_paise: number }[];
}
export interface KitchenCapacity {
  restaurant_id: number; max_concurrent_orders: number; max_orders_per_15min: number;
  staff_count: number; counter_count: number; busy_mode: boolean; ordering_paused: boolean;
  throughput_prep_minutes_per_staff_15min?: number; busy_reason?: string | null; pause_message?: string | null;
}
export interface ReadyTime {
  restaurant_id: number; estimated_minutes: number; estimated_range_minutes: [number, number];
  ready_at: string; quick_pickup_available: boolean; ordering_paused: boolean;
  busy_mode: boolean; active_orders: number; max_concurrent_orders: number;
  overloaded: boolean; suggested_scheduled_time?: string | null;
  prep_minutes?: number; queue_position?: number; orders_ahead?: number;
  current_bucket?: LiveCapacityBucket | null;
}
export interface ScheduledWindow {
  slot_id: number; date: string; start_time: string; end_time: string;
  remaining: number; is_available: boolean;
}
export interface PickupPass {
  order_id: number; qr_token: string; otp: string; expires_at?: string | null;
}
export interface OrderStatusHistoryEntry {
  id: number; from_status?: string | null; to_status: string; changed_by?: number | null;
  reason?: string | null; created_at?: string | null;
}
export interface PromotionAddon {
  id: number; restaurant_id: number; addon_type: "featured" | "zone" | "sponsored";
  duration_days: number; price_paise: number; starts_at?: string | null; ends_at?: string | null;
  is_active: boolean; sponsored_badge: boolean;
}
export interface ImageAsset {
  id: string; owner_type: string; owner_id: string; kind: string;
  storage_path: string; url?: string | null; width?: number | null; height?: number | null;
  alt_text?: string | null; sort_order: number; is_public: boolean;
}

export class ApiError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, detail: unknown) {
    super(typeof detail === "string" ? detail : `Request failed (${status})`);
    this.status = status; this.detail = detail;
  }
}

export interface ClientOptions { baseUrl?: string; getToken?: () => string | null; timeoutMs?: number }

export function createClient(opts: ClientOptions = {}) {
  const baseUrl = (opts.baseUrl ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
  let token: string | null = null;
  const getToken = () => token ?? opts.getToken?.() ?? null;

  async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
    if (!opts.timeoutMs || init.signal) return fetch(url, init);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function req<T>(path: string, init: RequestInit = {}, idempotencyKey?: string): Promise<T> {
    const headers: Record<string, string> = { "Content-Type": "application/json", ...(init.headers as Record<string, string>) };
    const t = getToken();
    if (t) headers.Authorization = `Bearer ${t}`;
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    const res = await fetchWithTimeout(`${baseUrl}/api/v1${path}`, { ...init, headers });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, body?.detail ?? body);
    return body as T;
  }

  async function getInvoiceHtml(path: string): Promise<string> {
    const headers: Record<string, string> = {};
    const t = getToken();
    if (t) headers.Authorization = `Bearer ${t}`;
    const res = await fetchWithTimeout(`${baseUrl}/api/v1${path}`, { headers });
    if (!res.ok) throw new ApiError(res.status, await res.text().catch(() => "Invoice unavailable"));
    return res.text();
  }

  return {
    setToken(next: string | null) { token = next; },
    health: () => req<{ status: string }>("/health"),
    login: (email: string, password: string) =>
      req<{ access_token: string; user: User }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
    register: (payload: { email: string; phone?: string; password: string; full_name?: string; role?: string; terms_accepted?: boolean }) =>
      req<{ access_token: string; user: User }>("/auth/register", { method: "POST", body: JSON.stringify(payload) }),
    requestOtp: (phone: string) => req<{ sent: boolean; demo_code?: string }>("/auth/otp/request", { method: "POST", body: JSON.stringify({ phone }) }),
    verifyOtp: (phone: string, code: string) =>
      req<{ access_token: string; user: User }>("/auth/otp/verify", { method: "POST", body: JSON.stringify({ phone, code }) }),
    listRestaurants: (params: Record<string, string> = {}) => {
      const q = new URLSearchParams(params).toString();
      return req<Restaurant[]>(`/restaurants${q ? `?${q}` : ""}`);
    },
    /** Restaurants near a point, nearest first (default radius 4 km). */
    nearbyRestaurants: (lat: number, lng: number, radiusKm = 4, zoneId?: string, breakMinutes?: number) => {
      const q = new URLSearchParams({ lat: String(lat), lng: String(lng), radius_km: String(radiusKm) });
      if (zoneId) q.set("zone_id", zoneId);
      if (breakMinutes) q.set("break_minutes", String(breakMinutes));
      return req<NearbyResponse>(`/restaurants/nearby?${q.toString()}`);
    },
    /** Phase 3 — Break-Time Ordering: only restaurants that fit the break. */
    breakTimeFit: (lat: number, lng: number, breakMinutes: number, radiusKm = 4, zoneId?: string) => {
      const q = new URLSearchParams({ lat: String(lat), lng: String(lng), break_minutes: String(breakMinutes), radius_km: String(radiusKm) });
      if (zoneId) q.set("zone_id", zoneId);
      return req<BreakTimeResponse>(`/restaurants/break-time-fit?${q.toString()}`);
    },
    /** Phase 3 — personalised promotions from real order history. */
    personalisedRecommendations: () => req<PersonalisedRecommendations>("/recommendations/personalised"),
    // ---- Phase 3: group ordering ----
    createGroupOrder: (payload: { restaurant_id: number; title?: string; deadline_at: string }) =>
      req<GroupOrder>("/group-orders", { method: "POST", body: JSON.stringify(payload) }),
    getGroupOrder: (token: string) => req<GroupOrder>(`/group-orders/${token}`),
    myGroupOrders: () => req<GroupOrder[]>("/group-orders/mine"),
    addGroupOrderItem: (token: string, payload: { menu_item_id: number; quantity?: number; customisations?: unknown }) =>
      req<GroupOrderItem>(`/group-orders/${token}/items`, { method: "POST", body: JSON.stringify(payload) }),
    removeGroupOrderItem: (token: string, itemId: number) =>
      req<{ removed: boolean }>(`/group-orders/${token}/items/${itemId}`, { method: "DELETE" }),
    checkoutGroupOrder: (token: string, payload: { payment_method?: string; pickup_mode?: string; scheduled_pickup_at?: string; pickup_slot_id?: number }) =>
      req<{ group_order: GroupOrder; order: Order }>(`/group-orders/${token}/checkout`, { method: "POST", body: JSON.stringify(payload) }),
    /** Restaurants along the route origin → destination. */
    restaurantsAlongRoute: (originLat: number, originLng: number,
                            destLat: number, destLng: number, corridorKm = 1) =>
      req<AlongRouteResponse>(
        `/restaurants/along-route?origin_lat=${originLat}&origin_lng=${originLng}` +
        `&dest_lat=${destLat}&dest_lng=${destLng}&corridor_km=${corridorKm}`),
    getRestaurant: (id: string) => req<Restaurant & { menu?: MenuItem[]; menu_items?: MenuItem[] }>(`/restaurants/${id}`),
    getRestaurantMenu: (id: string) => req<RestaurantMenuResponse>(`/restaurants/${id}/menu`),
    listPickupSlots: (restaurantId: string, date: string) =>
      req<PickupSlot[]>(`/pickup/slots?restaurant_id=${restaurantId}&date=${date}`),
    createOrder: (payload: Record<string, unknown>, idempotencyKey: string) =>
      req<Order>("/orders", { method: "POST", body: JSON.stringify(payload) }, idempotencyKey),
    getOrder: (id: string) => req<Order>(`/orders/${id}`),
    listOrders: (params: Record<string, string> = {}) => {
      const q = new URLSearchParams(params).toString();
      return req<Order[]>(`/orders${q ? `?${q}` : ""}`);
    },
    updateOrderStatus: (id: string, status: OrderStatus, reason?: string) =>
      req<Order>(`/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, reason }) }),
    verifyPickup: (id: string, otp: string) =>
      req<Order>(`/orders/${id}/pickup-verify`, { method: "POST", body: JSON.stringify({ otp }) }),
    /** Issue the single-use Quick Pickup Pass (QR token + OTP) for a READY order. */
    issuePickupPass: (id: string) =>
      req<PickupPass>(`/orders/${id}/pickup-pass`, { method: "POST" }),
    verifyPickupQr: (id: string, qr_token: string) =>
      req<Order>(`/orders/${id}/pickup-verify-qr`, { method: "POST", body: JSON.stringify({ qr_token }) }),
    orderHistory: (id: string) => req<OrderStatusHistoryEntry[]>(`/orders/${id}/history`),
    /** Smart Ready-Time estimate (Phase 1). */
    getReadyTime: (restaurantId: string | number, items?: { menu_item_id: number; quantity: number }[], scheduledAt?: string) => {
      const q = new URLSearchParams();
      if (items) q.set("items", JSON.stringify(items));
      if (scheduledAt) q.set("scheduled_at", scheduledAt);
      const qs = q.toString();
      return req<ReadyTime>(`/restaurants/${restaurantId}/ready-time${qs ? `?${qs}` : ""}`);
    },
    scheduledAvailability: (restaurantId: string | number, date: string) =>
      req<ScheduledWindow[]>(`/pickup/scheduled-availability?restaurant_id=${restaurantId}&date=${date}`),
    // ---- Phase 1: customisations ----
    getProductCustomisations: (menuItemId: number | string) =>
      req<CustomizationGroup[]>(`/menu-items/${menuItemId}/customisations`),
    listCustomizationGroups: (restaurantId: number | string) =>
      req<CustomizationGroup[]>(`/restaurants/${restaurantId}/customization-groups`),
    createCustomizationGroup: (restaurantId: number | string, payload: Record<string, unknown>) =>
      req<CustomizationGroup>(`/restaurants/${restaurantId}/customization-groups`, { method: "POST", body: JSON.stringify(payload) }),
    updateCustomizationGroup: (groupId: string, payload: Record<string, unknown>) =>
      req<CustomizationGroup>(`/customization-groups/${groupId}`, { method: "PATCH", body: JSON.stringify(payload) }),
    deleteCustomizationGroup: (groupId: string) =>
      req<{ deleted: boolean }>(`/customization-groups/${groupId}`, { method: "DELETE" }),
    addCustomizationOption: (groupId: string, payload: Record<string, unknown>) =>
      req<CustomizationOption>(`/customization-groups/${groupId}/options`, { method: "POST", body: JSON.stringify(payload) }),
    updateCustomizationOption: (optionId: string, payload: Record<string, unknown>) =>
      req<CustomizationOption>(`/customization-options/${optionId}`, { method: "PATCH", body: JSON.stringify(payload) }),
    deleteCustomizationOption: (optionId: string) =>
      req<{ deleted: boolean }>(`/customization-options/${optionId}`, { method: "DELETE" }),
    attachCustomizationGroup: (menuItemId: number | string, groupId: string, displayOrder = 0) =>
      req<{ attached: boolean }>(`/menu-items/${menuItemId}/customization-groups`, { method: "POST", body: JSON.stringify({ group_id: groupId, display_order: displayOrder }) }),
    detachCustomizationGroup: (menuItemId: number | string, groupId: string) =>
      req<{ detached: boolean }>(`/menu-items/${menuItemId}/customization-groups/${groupId}`, { method: "DELETE" }),
    listCustomizationTemplates: (restaurantId: number | string) =>
      req<CustomizationTemplate[]>(`/restaurants/${restaurantId}/customization-templates`),
    createCustomizationTemplate: (restaurantId: number | string, payload: { name: string; is_shared?: boolean; group_ids?: string[] }) =>
      req<CustomizationTemplate>(`/restaurants/${restaurantId}/customization-templates`, { method: "POST", body: JSON.stringify(payload) }),
    attachCustomizationTemplate: (restaurantId: number | string, templateId: string, menuItemIds: number[]) =>
      req<{ attached: { menu_item_id: number; group_id: string }[] }>(
        `/restaurants/${restaurantId}/customization-templates/attach`,
        { method: "POST", body: JSON.stringify({ template_id: templateId, menu_item_ids: menuItemIds }) }),
    // ---- Phase 1: zones / kitchen capacity ----
    listZones: (params: Record<string, string> = {}) => {
      const q = new URLSearchParams(params).toString();
      return req<Zone[]>(`/zones${q ? `?${q}` : ""}`);
    },
    getZone: (id: string) => req<Zone & { restaurants: number[] }>(`/zones/${id}`),
    createZone: (payload: Record<string, unknown>) =>
      req<Zone>("/zones", { method: "POST", body: JSON.stringify(payload) }),
    updateZone: (id: string, payload: Record<string, unknown>) =>
      req<Zone>(`/zones/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
    mapRestaurantToZone: (zoneId: string, restaurantId: number | string) =>
      req<{ mapped: boolean }>(`/zones/${zoneId}/restaurants/${restaurantId}`, { method: "POST" }),
    restaurantsInZone: (zoneId: string) => req<ScopedRestaurant[]>(`/zones/${zoneId}/restaurants`),
    zoneOffers: (zoneId: string) => req<Offer[]>(`/zones/${zoneId}/offers`),
    listZonePickupPoints: (zoneId: string) => req<ZonePickupPoint[]>(`/zones/${zoneId}/pickup-points`),
    createZonePickupPoint: (zoneId: string, payload: { name: string; latitude?: number; longitude?: number; instructions?: string; sort_order?: number }) =>
      req<ZonePickupPoint>(`/zones/${zoneId}/pickup-points`, { method: "POST", body: JSON.stringify(payload) }),
    updateZonePickupPoint: (zoneId: string, pointId: string, payload: Record<string, unknown>) =>
      req<ZonePickupPoint>(`/zones/${zoneId}/pickup-points/${pointId}`, { method: "PATCH", body: JSON.stringify(payload) }),
    deleteZonePickupPoint: (zoneId: string, pointId: string) =>
      req<{ deleted: boolean }>(`/zones/${zoneId}/pickup-points/${pointId}`, { method: "DELETE" }),
    unmapRestaurantFromZone: (zoneId: string, restaurantId: number | string) =>
      req<{ removed: boolean }>(`/zones/${zoneId}/restaurants/${restaurantId}`, { method: "DELETE" }),
    liveKitchenCapacity: (restaurantId: number | string, buckets = 8) =>
      req<LiveCapacity>(`/restaurants/${restaurantId}/kitchen-capacity/live?buckets=${buckets}`),
    getKitchenCapacity: (restaurantId: number | string) =>
      req<KitchenCapacity>(`/restaurants/${restaurantId}/kitchen-capacity`),
    updateKitchenCapacity: (restaurantId: number | string, payload: Partial<KitchenCapacity>) =>
      req<KitchenCapacity>(`/restaurants/${restaurantId}/kitchen-capacity`, { method: "PUT", body: JSON.stringify(payload) }),
    listPrepTimeRules: (restaurantId: number | string) =>
      req<{ id: number; restaurant_id: number; menu_item_id?: number | null; category?: string | null; base_prep_minutes: number }[]>(`/restaurants/${restaurantId}/prep-time-rules`),
    createPrepTimeRule: (restaurantId: number | string, payload: { menu_item_id?: number; category?: string; base_prep_minutes: number }) =>
      req<{ id: number }>(`/restaurants/${restaurantId}/prep-time-rules`, { method: "POST", body: JSON.stringify(payload) }),
    deletePrepTimeRule: (ruleId: number | string) =>
      req<{ deleted: boolean }>(`/prep-time-rules/${ruleId}`, { method: "DELETE" }),
    // ---- Phase 1: image metadata ----
    listImages: (ownerType: string, ownerId: string, kind?: string) => {
      const q = new URLSearchParams({ owner_type: ownerType, owner_id: ownerId, ...(kind ? { kind } : {}) }).toString();
      return req<ImageAsset[]>(`/images?${q}`);
    },
    createImage: (payload: Record<string, unknown>) =>
      req<ImageAsset>("/images", { method: "POST", body: JSON.stringify(payload) }),
    deleteImage: (id: string) => req<{ deleted: boolean }>(`/images/${id}`, { method: "DELETE" }),
    listBanners: () => req<ImageAsset[]>("/images/banners"),
    createBanner: (payload: Record<string, unknown>) =>
      req<ImageAsset>("/images/banners", { method: "POST", body: JSON.stringify(payload) }),
    // ---- Phase 1: promotions (restaurant scope) ----
    listPromotions: (restaurantId: number | string) =>
      req<PromotionAddon[]>(`/restaurants/${restaurantId}/promotions`),
    requestPromotion: (restaurantId: number | string, payload: { addon_type: string; duration_days?: number; price_paise?: number; sponsored_badge?: boolean }) =>
      req<PromotionAddon>(`/restaurants/${restaurantId}/promotions`, { method: "POST", body: JSON.stringify(payload) }),
    listPlans: () => req<SubscriptionPlan[]>("/subscriptions/plans"),
    foundingStatus: () => req<FoundingStatus>("/subscriptions/founding-status"),
    subscribe: (payload: { restaurant_id: number; plan_code: string; billing_cycle?: string }) =>
      req<Subscription>("/subscriptions/subscribe", { method: "POST", body: JSON.stringify(payload) }),
    getRestaurantSubscription: (restaurantId: string | number) =>
      req<Subscription>(`/subscriptions/restaurant/${restaurantId}`),
    listSubscriptions: () => req<Subscription[]>("/subscriptions"),
    renewSubscription: (id: number | string) =>
      req<Subscription>(`/subscriptions/${id}/renew`, { method: "POST" }),
    cancelSubscription: (id: number | string) =>
      req<Subscription>(`/subscriptions/${id}/cancel`, { method: "POST" }),
    changePlan: (id: number | string, payload: { plan_code: string; billing_cycle?: string }) =>
      req<Subscription>(`/subscriptions/${id}/change-plan`, { method: "POST", body: JSON.stringify(payload) }),
    checkEntitlement: (restaurantId: number | string, feature: string) =>
      req<{ restaurant_id: number; feature: string; allowed: boolean; reason?: string | null; effective_plan?: string | null }>(
        `/subscriptions/entitlements?restaurant_id=${restaurantId}&feature=${feature}`),
    listInvoices: (restaurantId?: number | string) =>
      req<Invoice[]>(`/subscriptions/invoices${restaurantId ? `?restaurant_id=${restaurantId}` : ""}`),
    getOrderInvoice: (orderId: string | number) => req<Invoice>(`/orders/${orderId}/invoice`),
    /** Printable invoice HTML (fetched as text — the JSON `req` cannot). */
    getInvoiceHtml,
    getOrderInvoiceHtml: (orderId: string | number) => getInvoiceHtml(`/orders/${orderId}/invoice/html`),
    getSubscriptionInvoiceHtml: (invoiceId: number | string) =>
      getInvoiceHtml(`/subscriptions/invoices/${invoiceId}/html`),
    getMe: () => req<User>("/auth/me"),
    getMyScope: () => req<MyScope>("/admin/my-scope"),
    myRestaurants: () => req<ScopedRestaurant[]>("/admin/my-restaurants"),
    createRestaurant: (payload: RestaurantCreateInput) =>
      req<ScopedRestaurant>("/restaurants", { method: "POST", body: JSON.stringify(payload) }),
    listCities: () => req<City[]>("/admin/cities"),
    getCity: (id: number) => req<City>(`/admin/cities/${id}`),
    createCity: (payload: { name: string; state?: string }) =>
      req<City>("/admin/cities", { method: "POST", body: JSON.stringify(payload) }),
    listStaff: () => req<StaffUser[]>("/admin/staff"),
    createStaff: (payload: { email: string; password: string; full_name?: string; phone?: string; role: "city_manager" | "key_account_manager" | "super_admin"; city_id?: number }) =>
      req<StaffUser>("/admin/staff", { method: "POST", body: JSON.stringify(payload) }),
    listKamMappings: (params: { kam_user_id?: number; restaurant_id?: number } = {}) => {
      const q = new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))).toString();
      return req<KamMapping[]>(`/admin/kam-mappings${q ? `?${q}` : ""}`);
    },
    createKamMapping: (payload: { kam_user_id: number; restaurant_id: number }) =>
      req<KamMapping>("/admin/kam-mappings", { method: "POST", body: JSON.stringify(payload) }),
    deleteKamMapping: (id: number) =>
      req<{ removed: boolean; id: number }>(`/admin/kam-mappings/${id}`, { method: "DELETE" }),
    analyticsOverview: (params: Record<string, string> = {}) => {
      const q = new URLSearchParams(params).toString();
      return req<AnalyticsOverview>(`/analytics/overview${q ? `?${q}` : ""}`);
    },
    /** All-restaurants view with Phase 1 filters (admin). */
    adminRestaurants: (params: Record<string, string> = {}) => {
      const q = new URLSearchParams(params).toString();
      return req<ScopedRestaurant[]>(`/admin/restaurants${q ? `?${q}` : ""}`);
    },
    setRestaurantActive: (id: string | number, is_active: boolean) =>
      req<ScopedRestaurant>(`/admin/restaurants/${id}/active`, { method: "PATCH", body: JSON.stringify({ is_active }) }),
    /** FSSAI renewal — back to the re-verification queue. */
    renewFssai: (id: string | number, payload: { fssai_valid_until: string; fssai_document_url?: string; fssai_license_number?: string }) =>
      req<ScopedRestaurant>(`/restaurants/${id}/fssai`, { method: "PATCH", body: JSON.stringify(payload) }),
    uploadStatus: () =>
      req<{ configured: boolean; bucket: string; supabase_url_set: boolean; service_key_set: boolean }>("/uploads/status"),
    updateRestaurant: (id: string | number, payload: { image_url?: string | null; description?: string | null; cuisine_type?: string | null; avg_prep_time_minutes?: number; is_veg?: boolean }) =>
      req<ScopedRestaurant>(`/restaurants/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
    createMenuCategory: (restaurantId: string | number, payload: { name: string; description?: string | null; image_url?: string | null; sort_order?: number }) =>
      req<MenuCategory>(`/restaurants/${restaurantId}/categories`, { method: "POST", body: JSON.stringify(payload) }),
    updateMenuCategory: (categoryId: string | number, payload: { name?: string; description?: string | null; image_url?: string | null; sort_order?: number }) =>
      req<MenuCategory>(`/menu-categories/${categoryId}`, { method: "PATCH", body: JSON.stringify(payload) }),
    deleteMenuCategory: (categoryId: string | number) =>
      req<{ deleted: boolean; id: number }>(`/menu-categories/${categoryId}`, { method: "DELETE" }),
    /** Signed upload: {signed_url, path, public_url} or 503 when unconfigured. */
    signUpload: (payload: { restaurant_id: number; kind: "menu" | "category" | "logo" | "cover" | "fssai" | "gallery" | "product" | "variant" | "addon" | "banner" | "offer" | "ad" | "cuisine" | "zone"; filename: string; content_type: string; size_bytes: number }) =>
      req<{ signed_url: string; path: string; public_url: string; bucket: string }>("/uploads/sign", { method: "POST", body: JSON.stringify(payload) }),
    adminOverview: () => req<AdminOverview>("/admin/overview"),
    adminAuditLogs: () => req<Record<string, unknown>[]>("/admin/audit-logs"),
    adminPendingRestaurants: () => req<ScopedRestaurant[]>("/admin/restaurants/pending"),
    verifyRestaurant: (id: string | number, approved: boolean, rejection_reason?: string) =>
      req<ScopedRestaurant>(`/admin/restaurants/${id}/verify`, { method: "PATCH", body: JSON.stringify({ approved, rejection_reason }) }),
    restaurantAnalytics: (id: string | number) => req<Record<string, unknown>>(`/analytics/restaurant/${id}`),
    // ---- Phase 4: hours / availability / staff / coupons / customer ----
    getRestaurantHours: (id: string | number) => req<HoursResponse>(`/restaurants/${id}/hours`),
    updateRestaurantHours: (id: string | number, hours: RestaurantHour[]) =>
      req<HoursResponse>(`/restaurants/${id}/hours`, { method: "PUT", body: JSON.stringify({ hours }) }),
    updateAvailability: (id: string | number, payload: AvailabilityPatch) =>
      req<HoursResponse>(`/restaurants/${id}/availability`, { method: "PATCH", body: JSON.stringify(payload) }),
    listRestaurantStaff: (id: string | number) => req<RestaurantStaffMember[]>(`/restaurants/${id}/staff`),
    inviteRestaurantStaff: (id: string | number, payload: { email: string; full_name?: string; phone?: string; role: string }) =>
      req<RestaurantStaffMember>(`/restaurants/${id}/staff/invite`, { method: "POST", body: JSON.stringify(payload) }),
    updateRestaurantStaff: (id: string | number, userId: number, payload: { role?: string; is_active?: boolean }) =>
      req<RestaurantStaffMember>(`/restaurants/${id}/staff/${userId}`, { method: "PATCH", body: JSON.stringify(payload) }),
    removeRestaurantStaff: (id: string | number, userId: number) =>
      req<{ removed: boolean }>(`/restaurants/${id}/staff/${userId}`, { method: "DELETE" }),
    listVariants: (menuItemId: number | string) => req<ItemVariant[]>(`/menu-items/${menuItemId}/variants`),
    createVariant: (menuItemId: number | string, payload: { name: string; price_delta_paise?: number; is_available?: boolean }) =>
      req<ItemVariant>(`/menu-items/${menuItemId}/variants`, { method: "POST", body: JSON.stringify(payload) }),
    deleteVariant: (id: number | string) => req<{ deleted: boolean }>(`/variants/${id}`, { method: "DELETE" }),
    listAddons: (menuItemId: number | string) => req<ItemAddon[]>(`/menu-items/${menuItemId}/addons`),
    createAddon: (menuItemId: number | string, payload: { name: string; price_paise?: number; is_available?: boolean }) =>
      req<ItemAddon>(`/menu-items/${menuItemId}/addons`, { method: "POST", body: JSON.stringify(payload) }),
    deleteAddon: (id: number | string) => req<{ deleted: boolean }>(`/addons/${id}`, { method: "DELETE" }),
    validateCoupon: (payload: { code: string; restaurant_id?: number | string; subtotal_paise: number; items?: { menu_item_id: number | string; unit_price_paise?: number; quantity?: number; category_id?: number | string }[]; outlet_id?: number; zone_ids?: string[] }) =>
      req<CouponValidation>("/coupons/validate", { method: "POST", body: JSON.stringify(payload) }),
    listCoupons: (restaurantId?: number | string) =>
      req<Coupon[]>(`/coupons${restaurantId ? `?restaurant_id=${restaurantId}` : ""}`),
    createCoupon: (payload: { code: string; restaurant_id?: number; discount_type: "percent" | "flat"; discount_value: number; min_order_paise?: number; max_uses?: number; valid_from?: string; valid_until?: string; funding_source?: "restaurant_funded" | "nahiq_funded"; image_url?: string; max_discount_paise?: number; first_order_only?: boolean; per_customer_limit?: number; product_ids?: number[]; category_ids?: number[]; outlet_ids?: number[]; zone_ids?: string[] }) =>
      req<Coupon>("/coupons", { method: "POST", body: JSON.stringify(payload) }),
    updateCoupon: (id: number | string, payload: Partial<{ is_active: boolean; valid_until: string; max_uses: number; max_discount_paise: number; first_order_only: boolean; per_customer_limit: number; product_ids: number[]; category_ids: number[]; outlet_ids: number[]; zone_ids: string[] }>) =>
      req<Coupon>(`/coupons/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
    deleteCoupon: (id: number | string) =>
      req<{ deactivated: boolean }>(`/coupons/${id}`, { method: "DELETE" }),
    // ---- Phase 2: offers ----
    listOffers: (restaurantId?: number | string) =>
      req<Offer[]>(`/offers${restaurantId ? `?restaurant_id=${restaurantId}` : ""}`),
    activeOffers: (restaurantId: number | string) =>
      req<Offer[]>(`/offers/active?restaurant_id=${restaurantId}`),
    createOffer: (payload: Record<string, unknown>) =>
      req<Offer>("/offers", { method: "POST", body: JSON.stringify(payload) }),
    updateOffer: (id: number | string, payload: Record<string, unknown>) =>
      req<Offer>(`/offers/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
    deleteOffer: (id: number | string) =>
      req<{ deactivated: boolean }>(`/offers/${id}`, { method: "DELETE" }),
    validateOffer: (payload: { offer_id: number; restaurant_id?: number | string; subtotal_paise: number; items?: Record<string, unknown>[]; outlet_id?: number; zone_ids?: string[] }) =>
      req<{ valid: boolean; offer_id: number; name: string; discount_type: string; discount_paise: number; funding_source: string; min_order_paise: number }>("/offers/validate", { method: "POST", body: JSON.stringify(payload) }),
    // ---- Phase 2: advertising ----
    listAdPackages: () => req<AdPackage[]>("/advertising/packages"),
    updateAdPackage: (code: string, payload: Partial<AdPackage>) =>
      req<AdPackage>(`/advertising/packages/${code}`, { method: "PATCH", body: JSON.stringify(payload) }),
    listAdCampaigns: (restaurantId?: number | string) =>
      req<AdCampaign[]>(`/advertising/campaigns${restaurantId ? `?restaurant_id=${restaurantId}` : ""}`),
    createAdCampaign: (payload: { restaurant_id: number; package_code: string; outlet_id?: number; zone_id?: string; starts_at?: string; creative_url?: string; creative_storage_path?: string; demo_payment?: boolean }) =>
      req<AdCampaign>("/advertising/campaigns", { method: "POST", body: JSON.stringify(payload) }),
    getAdCampaign: (id: number | string) => req<AdCampaign>(`/advertising/campaigns/${id}`),
    cancelAdCampaign: (id: number | string) =>
      req<AdCampaign>(`/advertising/campaigns/${id}/cancel`, { method: "POST" }),
    recordAdEvent: (campaign_id: number, event_type: "impression" | "click" | "menu_visit") =>
      req<{ recorded: boolean }>("/advertising/events", { method: "POST", body: JSON.stringify({ campaign_id, event_type }) }),
    liveAdCampaignForRestaurant: (restaurantId: number | string) =>
      req<{ campaign_id: number | null; restaurant_id: number; package_code?: string }>(`/advertising/restaurants/${restaurantId}/live`),
    campaignAnalytics: (id: number | string) => req<CampaignAnalytics>(`/advertising/campaigns/${id}/analytics`),
    adminCampaignAnalytics: (restaurantId?: number | string) =>
      req<{ campaigns: CampaignAnalytics[]; totals: Record<string, number>; attribution_rule: string }>(
        `/admin/ads/analytics${restaurantId ? `?restaurant_id=${restaurantId}` : ""}`),
    adminListAds: (status?: string) =>
      req<AdCampaign[]>(`/admin/ads${status ? `?status=${status}` : ""}`),
    reviewAdCampaign: (id: number | string, approved: boolean, reason?: string) =>
      req<AdCampaign>(`/admin/ads/${id}/review`, { method: "POST", body: JSON.stringify({ approved, reason }) }),
    // ---- Phase 2: order preview + reorder ----
    previewOrder: (payload: { restaurant_id: number; items: { menu_item_id: number | string; quantity: number; customisations?: unknown; variant_id?: number; addon_ids?: number[] }[]; coupon_code?: string; offer_id?: number; outlet_id?: number; points_redeemed?: number }) =>
      req<OrderPreview>("/orders/preview", { method: "POST", body: JSON.stringify(payload) }),
    // ---- Phase 4 (Scale): loyalty ----
    getMyLoyalty: () => req<LoyaltyAccount>("/loyalty/me"),
    reorderPreview: (orderId: number | string) =>
      req<ReorderPreview>(`/orders/${orderId}/reorder-preview`),
    // ---- Phase 2: favourite items / profile ----
    listMyFavouriteItems: () => req<FavouriteItem[]>("/customers/me/favourite-items"),
    addMyFavouriteItem: (menu_item_id: number | string) =>
      req<{ favourited: boolean }>("/customers/me/favourite-items", { method: "POST", body: JSON.stringify({ menu_item_id }) }),
    removeMyFavouriteItem: (menu_item_id: number | string) =>
      req<{ removed: boolean }>(`/customers/me/favourite-items/${menu_item_id}`, { method: "DELETE" }),
    getMyProfile: () => req<CustomerProfile>("/customers/me/profile"),
    updateMyProfile: (payload: Partial<CustomerProfile>) =>
      req<CustomerProfile>("/customers/me/profile", { method: "PATCH", body: JSON.stringify(payload) }),
    // ---- Phase 2: growth analytics / admin ----
    growthAnalytics: (restaurantId: number | string, params: Record<string, string> = {}) => {
      const q = new URLSearchParams(params).toString();
      return req<GrowthAnalytics>(`/analytics/restaurant/${restaurantId}/growth${q ? `?${q}` : ""}`);
    },
    getAnalyticsCsv: (restaurantId: number | string) =>
      getInvoiceHtml(`/analytics/restaurant/${restaurantId}/export.csv`),
    listPlatformPromotions: () => req<PlatformPromotions>("/admin/promotions"),
    createPlatformCoupon: (payload: Record<string, unknown>) =>
      req<Coupon>("/admin/promotions/coupon", { method: "POST", body: JSON.stringify(payload) }),
    createPlatformOffer: (payload: Record<string, unknown>) =>
      req<Offer>("/admin/promotions/offer", { method: "POST", body: JSON.stringify(payload) }),
    listAdminCustomers: () => req<AdminCustomer[]>("/admin/customers"),
    getAdminCustomer: (id: number | string) => req<AdminCustomerDetail>(`/admin/customers/${id}`),
    listAdminRefunds: () => req<RefundRow[]>("/admin/refunds"),
    createRefund: (payload: { order_id: number; amount_paise?: number; reason?: string }) =>
      req<{ id: number; order_id: number; amount_paise: number; status: string; detail?: string }>(`/refunds`, { method: "POST", body: JSON.stringify(payload) }),
    listMyNotifications: () => req<{ id: number; title: string; body?: string | null; type: string; reference_id?: number | null; is_read: boolean; created_at?: string | null }[]>("/notifications/mine"),
    createSupportTicket: (payload: { subject: string; message: string; category?: string; restaurant_id?: number; order_id?: number }) =>
      req<{ id: number; subject: string; message: string; category: string; status: string; created_at?: string | null }>("/support/tickets", { method: "POST", body: JSON.stringify(payload) }),
    listMyTickets: () => req<{ id: number; subject: string; message: string; category: string; status: string; created_at?: string | null }[]>("/support/tickets"),
    getMyCart: () => req<CartResponse>("/carts/me"),
    syncMyCart: (payload: { restaurant_id: number | string; items?: { menu_item_id: number | string; quantity: number; customisations?: unknown; variant_id?: number; addon_ids?: number[] }[] }) =>
      req<CartResponse>("/carts/me", { method: "POST", body: JSON.stringify(payload) }),
    clearMyCart: () => req<{ cleared: boolean }>("/carts/me", { method: "DELETE" }),
    listMyAddresses: () => req<CustomerAddress[]>("/customers/me/addresses"),
    createMyAddress: (payload: Omit<CustomerAddress, "id">) =>
      req<CustomerAddress>("/customers/me/addresses", { method: "POST", body: JSON.stringify(payload) }),
    updateMyAddress: (id: number, payload: Partial<CustomerAddress>) =>
      req<CustomerAddress>(`/customers/me/addresses/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
    deleteMyAddress: (id: number) =>
      req<{ deleted: boolean }>(`/customers/me/addresses/${id}`, { method: "DELETE" }),
    listMyFavourites: () => req<FavouriteRestaurant[]>("/customers/me/favourites"),
    addMyFavourite: (restaurant_id: number | string) =>
      req<{ favourited: boolean }>(`/customers/me/favourites`, { method: "POST", body: JSON.stringify({ restaurant_id }) }),
    removeMyFavourite: (restaurant_id: number | string) =>
      req<{ removed: boolean }>(`/customers/me/favourites/${restaurant_id}`, { method: "DELETE" }),
    deleteMyAccount: () =>
      req<{ deleted: boolean; message: string }>("/customers/me", { method: "DELETE" }),
    logout: () => req<{ logged_out: boolean }>("/auth/logout", { method: "POST" }),
    requestPasswordReset: (email: string) =>
      req<{ message: string }>("/auth/password-reset/request", { method: "POST", body: JSON.stringify({ email }) }),
    confirmPasswordReset: (token: string, new_password: string) =>
      req<{ message: string }>("/auth/password-reset/confirm", { method: "POST", body: JSON.stringify({ token, new_password }) }),
    reportReview: (id: number | string, reason?: string) =>
      req<ReviewOut>(`/reviews/${id}/report`, { method: "POST", body: JSON.stringify({ reason }) }),
    createReview: (payload: { order_id: number; rating: number; comment?: string }) =>
      req<ReviewOut>("/reviews", { method: "POST", body: JSON.stringify(payload) }),
    listRestaurantReviews: (restaurantId: number | string) =>
      req<ReviewOut[]>(`/restaurants/${restaurantId}/reviews`),
    getPaymentMethods: () => req<PaymentMethods>("/payments/methods"),
    createPaymentCheckout: (orderId: number | string) =>
      req<PaymentCheckout>(
        "/payments/create-checkout", { method: "POST", body: JSON.stringify({ order_id: Number(orderId) }) }),
    verifyPayment: (payload: { order_id: number; razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
      req<{ order_id: number; payment_status: string; provider: string; already_paid: boolean }>(
        "/payments/verify", { method: "POST", body: JSON.stringify(payload) }),
    simulatePaid: (orderId: number | string) =>
      req<{ payment_status: string; order_id: number; demo?: boolean }>(`/payments/${orderId}/simulate-paid`, { method: "POST" }),
    getMySettlements: (restaurantId?: number | string | null) =>
      req<{ summary: SettlementSummary; settlements: Settlement[];
            settlement_cycle: string; current_week: SettlementWeek }>(
        `/settlements/me${restaurantId ? `?restaurant_id=${restaurantId}` : ""}`),
    adminListSettlements: (params: { status?: string; restaurant_id?: number;
                                      week_start?: string } = {}) => {
      const q = new URLSearchParams();
      if (params.status) q.set("status", params.status);
      if (params.restaurant_id) q.set("restaurant_id", String(params.restaurant_id));
      if (params.week_start) q.set("week_start", params.week_start);
      const qs = q.toString();
      return req<{ settlements: Settlement[]; summary: SettlementSummary;
                   settlement_cycle: string; current_week: SettlementWeek }>(
        `/admin/settlements${qs ? `?${qs}` : ""}`);
    },
    adminSettlementsSummary: () =>
      req<{ restaurants: RestaurantSettlementTotals[]; summary: SettlementSummary;
            settlement_cycle: string; current_week: SettlementWeek;
            weeks: SettlementWeekTotals[] }>(
        "/admin/settlements/summary"),
    adminMarkSettlementPaid: (settlementId: number, payoutReference: string) =>
      req<Settlement>(`/admin/settlements/${settlementId}/mark-paid`, {
        method: "POST", body: JSON.stringify({ payout_reference: payoutReference }) }),
    joinWaitlist: (email: string, source = "homepage") =>
      req<{ ok: boolean; message: string }>("/waitlist", { method: "POST", body: JSON.stringify({ email, source }) }),
  };
}

/** Razorpay checkout + restaurant settlement ledger (migration 017).
 *  Customer money lands in the platform owner's Razorpay account; a
 *  settlement row is what the restaurant is owed after fee + GST on fee. */
export interface PaymentMethods {
  provider: "razorpay" | "cashfree" | "simulated" | string;
  online_enabled: boolean; demo: boolean; currency: string;
  detail?: string | null;
}
export interface PaymentCheckout {
  provider: string; demo?: boolean; order_id: number;
  amount_paise: number; currency: string; checkout?: string;
  razorpay_order_id?: string; key_id?: string; payment_session_id?: string;
  name?: string; description?: string;
  prefill?: { name: string; email: string; contact: string };
}
export interface Settlement {
  id: number; restaurant_id: number; restaurant_name?: string | null;
  order_id: number; payment_id: number; provider: string; demo: boolean;
  provider_payment_id?: string | null;
  gross_paise: number; fee_paise: number; fee_gst_paise: number;
  total_fee_paise: number; net_paise: number;
  fee_rate_bps: number; fee_gst_rate_bps: number;
  status: "PENDING" | "PAID" | "REVERSED" | string;
  payout_reference?: string | null; paid_at?: string | null;
  notes?: string | null; created_at?: string | null;
  settlement_week_start?: string | null;
  settlement_week_end?: string | null;
  settlement_label?: string | null;
}
/** Mon-Sun settlement week (Asia/Kolkata); settlements run weekly. */
export interface SettlementWeek {
  week_start: string; week_end: string; label: string;
}
export interface SettlementSummary {
  count: number; collected_paise: number; fees_paise: number;
  net_paise: number; pending_count: number; pending_paise: number;
  paid_count: number; paid_paise: number;
  due_this_week_count: number; due_this_week_paise: number;
}
export interface SettlementWeekTotals extends SettlementWeek, SettlementSummary {}
export interface RestaurantSettlementTotals extends SettlementSummary {
  restaurant_id: number; restaurant_name: string;
  weeks: SettlementWeekTotals[];
}

export type ApiClient = ReturnType<typeof createClient>;
