import type { Metadata, Viewport } from "next";
import { FAVICON_DATA_URI, LOGO_DATA_URI } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: "Admission Desk — Sonargaon University",
  description: "Admission leads, follow-ups, visits, seat bookings and admissions — the admission office's CRM",
  icons: {
    icon: FAVICON_DATA_URI,
    apple: LOGO_DATA_URI,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#5b21b6",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
