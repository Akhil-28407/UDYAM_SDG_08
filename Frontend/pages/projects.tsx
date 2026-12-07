import { useState } from "react";
import { FolderKanban } from "lucide-react";
import { useUser } from "@/components/providers";
import { ButtonLink, EmptyState, ErrorState, PageHead, SkeletonCards, Tabs } from "@/components/ui";
import { get } from "@/lib/api";
import { useAsync, useDocumentTitle } from "@/lib/hooks";
import type { WorkSummary } from "@/lib/types";
import { ProjectCard } from "./dashboard";

export default function ProjectsPage() {
  const user = useUser();
  useDocumentTitle("Projects");
  const [tab, setTab] = useState<"active" | "in_review" | "accepted" | "all">("active");
  const { data, error, loading, reload } = useAsync(() => get<WorkSummary[]>(`/work-items?status=${tab}`), [tab]);

  const description = {
    student: "Your team workspaces — milestones, evidence, check-ins and reviewer feedback in one place.",
    partner: "Follow delivery on your briefs. You can post check-ins and raise blockers with the team.",
    reviewer: "Teams working on briefs assigned to you.",
    admin: "Every project on the platform.",
  }[user.role];

  return (
    <>
      <PageHead title="Projects" description={description} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: "active", label: "Active" }, { value: "in_review", label: "In review" }, { value: "accepted", label: "Accepted" }, { value: "all", label: "All" }]} />
      {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <SkeletonCards count={3} height={240} /> : data?.length ? (
        <div className="grid grid-auto stagger">{data.map(p => <ProjectCard key={p.id} p={p} />)}</div>
      ) : (
        <div className="card">
          <EmptyState
            icon={<FolderKanban />}
            title={tab === "accepted" ? "No accepted projects yet" : tab === "in_review" ? "Nothing in review" : "No projects here yet"}
            description={user.role === "student" ? "Apply to a brief. When the reviewer accepts you, your team workspace appears here." : "Projects are created when a reviewer accepts an application."}
            action={user.role === "student" ? <ButtonLink to="/briefs">Browse briefs</ButtonLink> : undefined}
          />
        </div>
      )}
    </>
  );
}
