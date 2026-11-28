"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Old "Assignments" page: who is on a project is now set on the project itself (Team tab). */
export default function ProjectsRedirect() {
  const router = useRouter();
  useEffect(() => router.replace("/orders"), [router]);
  return <div className="empty">Opening projects…</div>;
}
