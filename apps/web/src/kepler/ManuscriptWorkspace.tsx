import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isLatex } from "@t3tools/client-runtime/research-room";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { lazyPanel } from "../lib/lazyPanel";
import { useRightPanelStore } from "../rightPanelStore";
import { ManuscriptPanel } from "./ManuscriptPanel";
import { manuscriptSession } from "./manuscriptSession";
import { draftFile } from "./studyData";
import { studyFile } from "./studyFiles";

const ChatReview = lazyPanel(
  () => import("./ChatReview"),
  <p role="status" className="p-3 text-sm">
    <T>Opening your study…</T>
  </p>,
);

/** Keep the editor mounted while reviewing so its undo history and incoming suggestions survive. */
export function ManuscriptWorkspace({
  project,
  sameProject,
  threadRef,
  ask,
}: {
  project: EnvironmentProject;
  sameProject: boolean;
  threadRef: ScopedThreadRef;
  ask: (text: string) => void;
}) {
  const gt = useGT();
  const [review, setReview] = useState<boolean | null>(null);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  async function begin() {
    setSaving(true);
    setProblem("");
    try {
      const file = studyFile(project, draftFile);
      const current = file.getSnapshot();
      const session = manuscriptSession(project);
      if (
        current.status !== "ready" ||
        current.problem ||
        (!isLatex(current.value.body) &&
          (session.getSnapshot().status !== "ready" ||
            session.getSnapshot().problem ||
            !(await session.flush()))) ||
        !(await file.flush()) ||
        file.getSnapshot().problem
      ) {
        setProblem(
          gt`Wait for the manuscript to finish opening and resolve any save problems before reviewing.`,
        );
      } else {
        setReview(true);
      }
    } catch {
      setProblem(gt`Unable to save the manuscript. Check your changes and try again.`);
    }
    setSaving(false);
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
        <strong className="min-w-0 truncate">
          {review ? gt`Review and export` : gt`Manuscript`}
        </strong>
        {review ? (
          <Button size="xs" variant="outline" onClick={() => setReview(false)}>
            <T>Back to manuscript</T>
          </Button>
        ) : (
          <Button size="xs" variant="outline" disabled={saving} onClick={() => void begin()}>
            {saving ? gt`Saving…` : gt`Review and export`}
          </Button>
        )}
      </div>
      {problem && (
        <p className="px-3 py-2 text-sm text-destructive" role="alert">
          {problem}
        </p>
      )}
      <div className={review ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
        <ManuscriptPanel project={project} threadRef={threadRef} ask={ask} />
      </div>
      {review !== null && (
        <ChatReview
          project={project}
          active={review}
          openSources={
            sameProject ? () => useRightPanelStore.getState().open(threadRef, "sources") : undefined
          }
        />
      )}
    </>
  );
}
