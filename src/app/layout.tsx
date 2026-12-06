import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AeroSettle — Simple Aviation Payments & Receipts",
  description:
    "Send, receive, and track instant aviation payments and digital receipts in a clean, mobile-first experience.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#f2f2f7",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F2F2F7] text-slate-900 antialiased selection:bg-violet-200 selection:text-violet-950">
        {children}
      </body>
    </html>
  );
}
