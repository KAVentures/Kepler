import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  type ManuscriptChange,
  type ManuscriptComment,
  proposedChanges,
  proposedComments,
  proposedSources,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { MessageId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { ReplyIcon } from "lucide-react";
import { use, useState } from "react";
import { TimelineRowCtx } from "../components/chat/timelineRowContext";
import { Button } from "../components/ui/button";
import { toastManager } from "../components/ui/toast";
import { captureAssistantTextSelection } from "../lib/assistantTextSelection";
import { useProject, useThreadOutline, useThreadShell } from "../state/entities";
import { askWithManuscript, setTogetherMode } from "./chatMaterial";
import { useLostReason } from "./lostReason";
import { useManuscriptProject } from "./manuscriptTarget";
import type { Settling } from "./settleSuggestion";
import { draftFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

// The Word tools are large, so they load with the first decision.
const loadSettling = () => import("./settleSuggestion");

/** What a researcher can do with one suggestion in a reply, without going to the manuscript. */
export function SuggestionActions({ language, code }: { language: string; code: string }) {
  const row = use(TimelineRowCtx);
  if (!row?.threadRef) return null;
  return (
    // Your own messages can quote a suggestion, and there is nothing to settle there.
    <span className="flex items-center gap-1 not-in-data-assistant-citation-source:hidden">
      {row.onAskFromStudy && (
        <Settle threadRef={row.threadRef} suggestion={parsed(language, code)} />
      )}
      <Reply />
    </span>
  );
}

type Suggested = { change: ManuscriptChange } | { comment: ManuscriptComment };
function parsed(language: string, code: string): Suggested | null {
  const block = "```" + language + " manuscript\n" + code + "\n```";
  const [change] = proposedChanges(block);
  const [comment] = proposedComments(block);
  return change ? { change } : comment ? { comment } : null;
}

/** Its id in the newest reply that suggests this, and the papers which that reply wants to add. */
function useSuggestion(threadRef: ScopedThreadRef, suggestion: Suggested | null) {
  const messages = useThreadOutline(threadRef)?.projection.messages ?? [];
  if (!suggestion) return null;
  for (let at = messages.length - 1; at >= 0; at--) {
    const { id, role, text } = messages[at]!;
    if (role !== "assistant" || !text.includes(" manuscript")) continue;
    const i =
      "change" in suggestion
        ? proposedChanges(text).findIndex(
            ({ before, after }) =>
              before === suggestion.change.before && after === suggestion.change.after,
          )
        : proposedComments(text).findIndex(
            ({ quote, text: said }) =>
              quote === suggestion.comment.quote && said === suggestion.comment.text,
          );
    if (i >= 0)
      return {
        id: id + ("change" in suggestion ? ":" : ":c") + String(i),
        change: "change" in suggestion ? suggestion.change : null,
        sources: proposedSources(text),
      };
  }
  return null;
}

function Settle({
  threadRef,
  suggestion,
}: {
  threadRef: ScopedThreadRef;
  suggestion: Suggested | null;
}) {
  const thread = useThreadShell(threadRef);
  const own = useProject(
    thread ? scopeProjectRef(threadRef.environmentId, thread.projectId) : null,
  );
  const { project } = useManuscriptProject(threadRef, own);
  const found = useSuggestion(threadRef, suggestion);
  if (!project || !found || !suggestion) return null;
  return (
    <SettleButtons
      project={project}
      threadRef={threadRef}
      settling={found}
      comment={"comment" in suggestion ? suggestion.comment : null}
    />
  );
}

function SettleButtons({
  project,
  threadRef,
  settling,
  comment,
}: {
  project: EnvironmentProject;
  threadRef: ScopedThreadRef;
  settling: Settling;
  comment: ManuscriptComment | null;
}) {
  const gt = useGT();
  const reason = useLostReason();
  const { value: draft, status } = useStudyFile(project, draftFile);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const { id, change } = settling;
  const known = draft.settled?.[id];
  if (known?.done)
    return (
      <span role="status" className="px-1 text-xs text-muted-foreground">
        {comment ? gt`Closed` : known.done === "kept" ? gt`Accepted` : gt`Discarded`}
      </span>
    );
  // Settled before Kepler kept track of how.
  if (!known?.mark && draft.decided?.includes(id)) return null;
  const settle = (keep: boolean) => {
    setBusy(true);
    void loadSettling()
      .then(({ settleSuggestion }) => settleSuggestion(project, threadRef, settling, keep))
      .catch(() => "failed" as const)
      .then((why) => {
        setBusy(false);
        if (why)
          toastManager.add({
            type: "error",
            title: gt`Not done`,
            description: reason(why, change ?? { before: "", after: "" }),
          });
      });
  };
  const disabled = busy || status !== "ready";
  return comment ? (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={disabled || asked}
        onClick={() => {
          setAsked(true);
          // The AIs that wrote these comments only look for problems. The AI of this chat makes the change.
          setTogetherMode(threadRef.threadId, undefined);
          askWithManuscript(
            threadRef,
            gt`Change my manuscript so that it settles this:` +
              "\n\n> " +
              comment.quote +
              "\n\n" +
              comment.text,
          );
        }}
      >
        <T>Fix</T>
      </Button>
      <Button
        type="button"
        size="xs"
        variant="ghost-muted"
        disabled={disabled}
        onClick={() => settle(true)}
      >
        <T>Close</T>
      </Button>
    </>
  ) : (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={disabled}
        onClick={() => settle(true)}
      >
        <T>Accept</T>
      </Button>
      <Button
        type="button"
        size="xs"
        variant="ghost-muted"
        disabled={disabled}
        onClick={() => settle(false)}
      >
        <T>Discard</T>
      </Button>
    </>
  );
}

/** Comments on one suggestion, as selecting its text and pressing Cite does. */
function Reply() {
  const row = use(TimelineRowCtx);
  if (!row?.onCiteAssistantText || !row.threadRef) return null;
  const { onCiteAssistantText: cite, threadRef } = row;
  return (
    <Button
      type="button"
      size="xs"
      variant="ghost-muted"
      onClick={({ currentTarget, clientX, clientY, detail }) => {
        const viewport = currentTarget.closest<HTMLElement>("[data-assistant-citation-viewport]");
        const code = currentTarget.closest("[data-language]")?.querySelector("pre code");
        const selection = currentTarget.ownerDocument.getSelection();
        if (!viewport || !code || !selection) return;
        selection.selectAllChildren(code);
        const found = captureAssistantTextSelection(viewport, selection);
        selection.removeAllRanges();
        const id = found?.source.dataset.assistantCitationSource;
        if (!found || !id) return;
        const { left, top } = found.source.getBoundingClientRect();
        cite(
          { version: 1, ...threadRef, messageId: MessageId.make(id), ...found.selector },
          {
            source: found.source,
            range: found.range,
            viewport,
            ...(detail > 0 && { clickedAt: { x: clientX - left, y: clientY - top } }),
          },
        );
      }}
    >
      <ReplyIcon className="size-3" />
      <T>Reply</T>
    </Button>
  );
}
