import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Notifier } from "@/components/Notify";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Biz Sales 360",
  description: "Clients, projects, invoices, payments and team timesheets",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        {children}
        <Notifier />
      </body>
    </html>
  );
}
