import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { LibraryIcon, XIcon } from "lucide-react";
import { ComposerControl } from "../components/chat/ComposerControl";
import { Button } from "../components/ui/button";
import { useRightPanelStore } from "../rightPanelStore";
import { setChatSources, useChatMaterial } from "./chatMaterial";

/** In the composer: the sources that go with the next message. */
export function ChatSources({ threadRef }: { threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const count = useChatMaterial((state) => state.sources[threadRef.threadId]?.length ?? 0);
  if (!count) return null;
  return (
    <>
      <ComposerControl
        aria-pressed
        onClick={() => useRightPanelStore.getState().open(threadRef, "sources")}
      >
        <LibraryIcon />
        <span data-composer-control-label>{gt`Sources: ${{ count }}`}</span>
      </ComposerControl>
      <Button
        size="icon-xs"
        variant="ghost-muted"
        aria-label={gt`Remove the sources from this message`}
        onClick={() => setChatSources(threadRef.threadId, [])}
      >
        <XIcon />
      </Button>
    </>
  );
}

/** Under a sent question: the sources that went with it. */
export function SentSources({ sources }: { sources: readonly { title: string }[] }) {
  const gt = useGT();
  return (
    <p className="me-1 max-w-[80%] text-right text-xs text-muted-foreground">
      {gt`Sent with: ${{ sources: sources.map(({ title }) => title).join(" · ") }}`}
    </p>
  );
}
