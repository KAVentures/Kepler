import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { auditCitations, roomChoices } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { BadgeCheckIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { useComposerDraftStore } from "../composerDraftStore";
import { useProject, useThreadShell } from "../state/entities";
import { primaryServerProvidersAtom } from "../state/server";
import { AddToManuscript } from "./AddToManuscript";
import { setTogetherMode, useChatMaterial } from "./chatMaterial";
import { CitationRows } from "./CitationAudit";
import { shelfFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

function CheckedSources({ project, text }: { project: EnvironmentProject; text: string }) {
  const gt = useGT();
  const { value, status } = useStudyFile(project, shelfFile);
  if (status === "loading") return <p role="status">{gt`Opening your sources…`}</p>;
  const rows = auditCitations(text, value.items);
  const flagged = rows.filter(({ issues }) => issues.length > 0).length;
  return (
    <div className="max-h-96 space-y-2 overflow-y-auto text-sm">
      <strong>
        {gt`${{ flagged }} of ${{ count: rows.length }} citations need a closer look`}
      </strong>
      <CitationRows text={text} sources={value.items} />
    </div>
  );
}

/** Under a reply: check its sources, ask other AIs about it or use it in a manuscript. */
export function ReplyActions({ threadRef, text }: { threadRef: ScopedThreadRef; text: string }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const several = roomChoices(useAtomValue(primaryServerProvidersAtom)).length > 1;
  const thread = useThreadShell(threadRef);
  const project = useProject(
    thread ? scopeProjectRef(threadRef.environmentId, thread.projectId) : null,
  );
  return (
    <>
      {several && (
        <Button
          type="button"
          size="xs"
          variant="ghost-muted"
          onClick={() => {
            const drafts = useComposerDraftStore.getState();
            if (!drafts.getComposerDraft(threadRef)?.prompt.trim())
              drafts.setPrompt(
                threadRef,
                gt`Check your last answer. What is wrong, missing or uncertain?`,
              );
            setTogetherMode(threadRef.threadId, "review");
            useChatMaterial.setState({ choosing: threadRef.threadId });
          }}
        >
          <UsersIcon className="size-3" />
          <T>Ask another AI</T>
        </Button>
      )}
      {project && /\[S\d+/u.test(text) && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<Button type="button" size="xs" variant="ghost-muted" />}>
            <BadgeCheckIcon className="size-3" />
            <T>Verify sources</T>
          </PopoverTrigger>
          <PopoverPopup aria-label={gt`Verify sources`} align="start" side="top" width="md">
            {open && <CheckedSources project={project} text={text} />}
          </PopoverPopup>
        </Popover>
      )}
      <AddToManuscript threadRef={threadRef} text={text} />
    </>
  );
}
