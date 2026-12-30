import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vendor Invoice Clearance · Raj Engineering Services",
  description:
    "Multi-stage vendor invoice verification, GRN lifecycle, and payment readiness for Raj Engineering Services.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
