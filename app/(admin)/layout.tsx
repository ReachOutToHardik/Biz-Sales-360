"use client";

import AuthGate from "@/components/AuthGate";
import { DbProvider } from "@/components/DbProvider";
import SectionTabs from "@/components/SectionTabs";
import Sidebar from "@/components/Sidebar";
import TopBar from "@/components/TopBar";

/** The office app: only for the owner login. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate role="admin">
      {() => (
        <DbProvider>
          <div className="app">
            <Sidebar />
            <main>
              <TopBar />
              <SectionTabs />
              {children}
            </main>
          </div>
        </DbProvider>
      )}
    </AuthGate>
  );
}
