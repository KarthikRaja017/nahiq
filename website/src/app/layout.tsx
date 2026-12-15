import type { Metadata } from "next";
import "./globals.css";
import { manrope } from "./fonts";
import Nav from "@/components/layout/Nav";
import Footer from "@/components/layout/Footer";

export const metadata: Metadata = {
  metadataBase: new URL("https://nahiq.in"),
  title: {
    default: "NahiQ — Skip the Queue. Live More.",
    template: "%s | NahiQ",
  },
  description:
    "NahiQ is a restaurant discovery and advance-ordering platform launching in India. Discover restaurants, order ahead and collect your food without waiting.",
  keywords: ["NahiQ", "skip the queue", "advance ordering", "restaurant discovery", "pickup orders", "India"],
  openGraph: {
    type: "website",
    siteName: "NahiQ",
    title: "NahiQ — Skip the Queue. Live More.",
    description:
      "Discover restaurants, place your order in advance, and enjoy your favourite food without wasting time waiting.",
  },
  icons: { icon: "/favicon.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-white text-ink">
        <Nav />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
