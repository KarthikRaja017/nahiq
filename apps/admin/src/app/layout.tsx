import type { Metadata } from "next";
import "./globals.css";
import Shell from "@/components/Shell";

export const metadata: Metadata = { title: "NahiQ Super Admin", description: "Verify restaurants, watch orders and GMV, and audit the NahiQ platform." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body><Shell>{children}</Shell></body></html>
  );
}
