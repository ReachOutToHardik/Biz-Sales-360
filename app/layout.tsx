import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { Notifier } from "@/components/Notify";
import RouteProgress from "@/components/RouteProgress";
import { BOOT_SCRIPT } from "@/lib/appearance";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Biz Sales 360",
  description: "Clients, projects, invoices, payments and team timesheets",
  icons: { icon: "/mining360-mark.png", apple: "/mining360-mark.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        {/* Applies the saved colour, density and text size before the page draws */}
        <Script id="appearance" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
        <RouteProgress />
        {children}
        <Notifier />
      </body>
    </html>
  );
}
