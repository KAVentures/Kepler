import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { useProject } from "../state/entities";
import { ManuscriptPanel } from "./ManuscriptPanel";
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
  const project = useProject(projectRef);
  if (!project) return null;
  return kind === "sources" ? (
    <SourcesPanel project={project} threadRef={threadRef} />
  ) : (
    <ManuscriptPanel project={project} threadRef={threadRef} ask={ask} />
  );
}
