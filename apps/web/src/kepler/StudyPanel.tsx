import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { useProject } from "../state/entities";
import { ManuscriptPanel } from "./ManuscriptPanel";
import { useManuscriptProject } from "./manuscriptTarget";
import { SourcesPanel } from "./SourcesPanel";

export function StudyPanel({
  kind,
  projectRef,
  threadRef,
  ask,
}: {
  kind: "manuscript" | "sources";
  projectRef: ScopedProjectRef;
  threadRef: ScopedThreadRef;
  ask: (text: string) => void;
}) {
  const own = useProject(projectRef);
  const { project } = useManuscriptProject(threadRef, own);
  if (!own || !project) return null;
  return kind === "sources" ? (
    <SourcesPanel project={own} threadRef={threadRef} />
  ) : (
    <ManuscriptPanel key={project.id} project={project} threadRef={threadRef} ask={ask} />
  );
}
