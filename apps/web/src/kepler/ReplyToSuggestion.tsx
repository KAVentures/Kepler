import { MessageId } from "@t3tools/contracts/baseSchemas";
import { T } from "gt-react";
import { ReplyIcon } from "lucide-react";
import { use } from "react";
import { TimelineRowCtx } from "../components/chat/timelineRowContext";
import { Button } from "../components/ui/button";
import { captureAssistantTextSelection } from "../lib/assistantTextSelection";

/** Comments on one suggestion in a reply, as selecting its text and pressing Cite does. */
export function ReplyToSuggestion() {
  const row = use(TimelineRowCtx);
  if (!row?.onCiteAssistantText || !row.threadRef) return null;
  const { onCiteAssistantText: cite, threadRef } = row;
  return (
    <Button
      type="button"
      size="xs"
      variant="ghost-muted"
      // Your own messages can quote a suggestion, and there is nobody to reply to there.
      className="not-in-data-assistant-citation-source:hidden"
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
