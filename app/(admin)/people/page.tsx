"use client";

import { useDb } from "@/components/DbProvider";
import TeamManager from "@/components/TeamManager";
import { PageTop } from "@/components/ui";

/** Team: people, their cost to the company, their logins and what they are working on. */
export default function PeoplePage() {
  const { loaded } = useDb();
  if (!loaded) return <div className="empty">Loading…</div>;
  return (
    <>
      <PageTop title="Team" sub="Your people, what each one costs per hour, their login, and the projects they are on." />
      <TeamManager />
    </>
  );
}
