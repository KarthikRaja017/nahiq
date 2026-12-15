import type { Metadata } from "next";
import "./globals.css";
import { manrope } from "./fonts";
import Shell from "@/components/Shell";

export const metadata: Metadata = { title: "NahiQ Restaurant Portal", description: "Manage orders, menu, kitchen and availability for your NahiQ restaurant." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={manrope.variable}><body><Shell>{children}</Shell></body></html>
  );
}
