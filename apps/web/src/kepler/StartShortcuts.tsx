import { useAtomValue } from "@effect/atom-react";
import { roomChoices } from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { FileTextIcon, LibraryIcon, UsersIcon } from "lucide-react";
import { Button } from "../components/ui/button";
import { useRightPanelStore } from "../rightPanelStore";
import { primaryServerProvidersAtom } from "../state/server";
import { setTogetherMode, useChatMaterial } from "./chatMaterial";

/** Three ways to begin. Each fills in the message box and opens what goes with it, and sends nothing. */
export function StartShortcuts({
  threadRef,
  write,
}: {
  threadRef: ScopedThreadRef;
  write: (text: string, starters: readonly string[]) => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const choices = roomChoices(useAtomValue(primaryServerProvidersAtom));
  const open = (kind: "manuscript" | "sources") =>
    useRightPanelStore.getState().open(threadRef, kind);
  const literature = gt`Help me with a literature review. My question is:` + " ";
  const review = gt`Review my manuscript like a careful peer reviewer. Start with the most important problems and suggest exact changes.`;
  const starters = [literature, review];
  const shortcuts = [
    {
      icon: LibraryIcon,
      label: gt`Literature review`,
      start: () => {
        open("sources");
        write(literature, starters);
      },
    },
    {
      icon: FileTextIcon,
      label: gt`Review my work`,
      start: () => {
        open("manuscript");
        write(review, starters);
      },
    },
    {
      icon: UsersIcon,
      label: gt`Research together`,
      start: () => {
        if (choices.length < 2) void navigate({ to: "/welcome" });
        else {
          setTogetherMode(threadRef.threadId, "synthesize");
          useChatMaterial.setState({ choosing: threadRef.threadId });
        }
      },
    },
  ];
  return (
    <div
      role="group"
      aria-label={gt`Ways to start`}
      className="mt-4 flex flex-wrap justify-center gap-2"
    >
      {shortcuts.map(({ icon: Icon, label, start }) => (
        <Button key={label} size="sm" variant="outline" onClick={start}>
          <Icon />
          {label}
        </Button>
      ))}
    </div>
  );
}
