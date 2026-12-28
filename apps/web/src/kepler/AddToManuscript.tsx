import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { proposedChanges, withoutChanges } from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { FilePlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { useRightPanelStore } from "../rightPanelStore";
import { readProject, readThreadShell } from "../state/entities";
import { addToManuscript } from "./chatMaterial";

/** Under a reply: opens the changes it proposes, or adds its text at the end of the manuscript. */
export function AddToManuscript({ threadRef, text }: { threadRef: ScopedThreadRef; text: string }) {
  const gt = useGT();
  const [busy, setBusy] = useState(false);
  const proposes = proposedChanges(text).length > 0;
  if (!proposes && !withoutChanges(text)) return null;
  async function add() {
    const { open } = useRightPanelStore.getState();
    const thread = readThreadShell(threadRef);
    const project =
      thread && readProject(scopeProjectRef(threadRef.environmentId, thread.projectId));
    if (proposes || !project) return open(threadRef, "manuscript");
    setBusy(true);
    const undo = await addToManuscript(project, text).catch(() => null);
    setBusy(false);
    open(threadRef, "manuscript");
    toastManager.add(
      stackedThreadToast(
        undo
          ? {
              type: "success",
              title: gt`Added at the end of your manuscript`,
              actionProps: { children: gt`Undo`, onClick: undo },
            }
          : { type: "error", title: gt`Not added. The manuscript could not be saved.` },
      ),
    );
  }
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size="xs"
          variant={proposes ? "outline" : "ghost-muted"}
          disabled={busy}
          aria-label={proposes ? undefined : gt`Add to manuscript`}
          onClick={() => void add()}
        />
      }
      label={
        proposes ? <T>Keep or discard each change beside the chat</T> : <T>Add to manuscript</T>
      }
    >
      <FilePlusIcon className="size-3" />
      {proposes && <T>Review changes</T>}
    </SharedTooltipTrigger>
  );
}
