import { Manrope } from "next/font/google";

/**
 * Single font swap point for this app.
 * Manrope is the licensed match for the requested Okra look (Okra is
 * Zomato's proprietary typeface and is not licensed for NahiQ). If licensed
 * Okra files are ever obtained, swap the loader here (e.g. next/font/local)
 * and keep the same CSS variable — nothing else needs to change.
 */
export const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});
