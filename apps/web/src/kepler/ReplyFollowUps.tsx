import { useAtomValue } from "@effect/atom-react";
import {
  type NextStep,
  nextSteps,
  roomChoices,
  sourceMatches,
} from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { ArrowRightIcon } from "lucide-react";
import { flushSync } from "react-dom";
import { Button } from "../components/ui/button";
import { useComposerDraftStore } from "../composerDraftStore";
import { useThreadProjection } from "../state/entities";
import { primaryServerProvidersAtom } from "../state/server";
import { CitationCheck } from "./CitationCheck";
import { setTogetherMode, useChatMaterial } from "./chatMaterial";
import { incompleteTeam } from "./paidChat";
import { useModeNames } from "./useModeNames";

type Reply = { threadRef: ScopedThreadRef; messageId: string; text: string };

/** What the AI suggests doing with its answer, one press away. */
function NextSteps({
  threadRef,
  messageId,
  steps,
  ask,
}: Omit<Reply, "text"> & { steps: readonly NextStep[]; ask: (text: string) => void }) {
  const gt = useGT();
  const names = useModeNames();
  const several = roomChoices(useAtomValue(primaryServerProvidersAtom)).length > 1;
  const latest = useThreadProjection(threadRef)?.projection.messages.at(-1)?.id === messageId;
  // A step from an older answer no longer follows from the chat.
  if (!latest) return null;
  const go = ({ message }: NextStep, mode: NextStep["mode"]) => {
    // The message goes out at once, so the message box has to know who leads before that.
    flushSync(() => setTogetherMode(threadRef.threadId, mode === "chat" ? undefined : mode));
    if (!incompleteTeam(threadRef)) return ask(message);
    const drafts = useComposerDraftStore.getState();
    const typed = drafts.getComposerDraft(threadRef)?.prompt.trim();
    drafts.setPrompt(threadRef, typed ? typed + "\n\n" + message : message);
    useChatMaterial.setState({ choosing: threadRef.threadId });
  };
  return (
    <div role="group" aria-label={gt`Next steps`} className="mt-3 flex flex-wrap gap-2">
      {steps.map((step) => {
        const mode = several ? step.mode : "chat";
        return (
          <Button
            key={step.label + step.message}
            size="sm"
            variant="outline"
            className="h-auto max-w-full whitespace-normal text-start"
            title={step.message}
            onClick={() => go(step, mode)}
          >
            {step.label}
            <span className="text-muted-foreground">{names[mode]}</span>
            <ArrowRightIcon />
          </Button>
        );
      })}
    </div>
  );
}

/** Below a finished reply: the citations it checked and what to do next. */
export function ReplyFollowUps({
  threadRef,
  messageId,
  text,
  ask,
}: Reply & { ask: ((text: string) => void) | undefined }) {
  const rows = sourceMatches(text);
  const steps = nextSteps(text);
  return (
    <>
      {rows && <CitationCheck threadRef={threadRef} rows={rows} />}
      {ask && steps.length > 0 && (
        <NextSteps threadRef={threadRef} messageId={messageId} steps={steps} ask={ask} />
      )}
    </>
  );
}
