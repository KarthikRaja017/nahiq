// Real Unsplash food/restaurant photography, downloaded once into
// public/images/ so the site is self-contained (no hotlinking, no CDN
// dependency at runtime). Original Unsplash photo IDs are kept in the
// README for attribution.
export const IMAGES = {
  burger: "/images/burger.jpg",
  burgerAlt: "/images/burger-alt.jpg",
  pizza: "/images/pizza.jpg",
  pizzaSlice: "/images/pizza-slice.jpg",
  indian: "/images/indian.jpg",
  chinese: "/images/chinese.jpg",
  southIndian: "/images/south-indian.jpg",
  beverages: "/images/beverages.jpg",
  fries: "/images/fries.jpg",
  restaurant: "/images/restaurant.jpg",
  restaurantAlt: "/images/restaurant-alt.jpg",
  cafe: "/images/cafe.jpg",
  fineDining: "/images/fine-dining.jpg",
  pancakes: "/images/pancakes.jpg",
  bowl: "/images/bowl.jpg",
  samosa: "/images/samosa.jpg",
  fineDiningAlt: "/images/fine-dining-alt.jpg",
  rice: "/images/rice.jpg",
};

export const CUISINES = [
  { name: "Burgers", note: "Smash patties, loaded fries & shakes", img: IMAGES.burger, count: "120+ places" },
  { name: "Pizza", note: "Wood-fired, thin crust & cheesy classics", img: IMAGES.pizza, count: "90+ places" },
  { name: "Indian", note: "Butter chicken, biryanis & tandoor", img: IMAGES.indian, count: "150+ places" },
  { name: "Chinese", note: "Hakka noodles, momos & schezwan", img: IMAGES.chinese, count: "80+ places" },
  { name: "South Indian", note: "Dosas, idlis & filter coffee", img: IMAGES.southIndian, count: "110+ places" },
  { name: "Beverages", note: "Cold brews, shakes & fresh juices", img: IMAGES.beverages, count: "70+ places" },
];

export const RESTAURANT_FAQS = [
  {
    q: "Is NahiQ live yet?",
    a: "Not yet — we are in pre-launch. Restaurants joining now get early access, help shape the partner dashboard, and are featured first when we go live in their city.",
  },
  {
    q: "How does advance ordering work for my kitchen?",
    a: "Customers order ahead and pick a time slot. Orders land on your tablet dashboard with a clear prep timeline, so your kitchen can plan instead of reacting to a sudden rush.",
  },
  {
    q: "Do I need new hardware?",
    a: "No. The partner dashboard runs on a tablet or any modern browser. A printer for order tickets is optional and supported.",
  },
  {
    q: "How do customers pay?",
    a: "Customers pay in the app when they order. You receive payouts on a regular settlement cycle — exact terms are shared during partner onboarding.",
  },
  {
    q: "What does it cost to join?",
    a: "Partnership and subscription details are shared on enquiry, once we confirm launch timing for your city. There is no cost to register your interest today.",
  },
  {
    q: "Can I control which items are available?",
    a: "Yes. You control your menu, prices, prep times, item availability and the pickup slots you offer — and you can pause ordering instantly during a rush.",
  },
];
