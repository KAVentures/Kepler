import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { lazyPanel } from "../lib/lazyPanel";
import { useRightPanelStore } from "../rightPanelStore";
import { openPassage, useChatMaterial } from "./chatMaterial";
import { ManuscriptPanel } from "./ManuscriptPanel";
import { saveForReview } from "./manuscriptSession";
import { PaperReader } from "./PaperReader";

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
  const passage = useChatMaterial((state) => state.passages[threadRef.threadId]);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  async function begin() {
    setSaving(true);
    setProblem("");
    try {
      if (await saveForReview(project)) setReview(true);
      else
        setProblem(
          gt`Wait for the manuscript to finish opening and resolve any save problems before reviewing.`,
        );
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
      <div className={review ? "hidden" : "@container/study flex min-h-0 flex-1 flex-col"}>
        <div className="flex min-h-0 flex-1 flex-col @4xl/study:flex-row">
          {passage && (
            <PaperReader
              study={project}
              passage={passage}
              close={() => openPassage(threadRef, undefined)}
            />
          )}
          <ManuscriptPanel project={project} threadRef={threadRef} ask={ask} />
        </div>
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
