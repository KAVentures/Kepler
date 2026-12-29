import { useAtomValue } from "@effect/atom-react";
import { roomChoices } from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { FileTextIcon, LibraryIcon, UsersIcon } from "lucide-react";
import { Button } from "../components/ui/button";
import { primaryServerProvidersAtom } from "../state/server";
import { setTogetherMode, useChatMaterial } from "./chatMaterial";
import { useResearchTasks, type WriteRequest } from "./researchTasks";

/** Three ways to begin. */
export function StartShortcuts({
  threadRef,
  write,
}: {
  threadRef: ScopedThreadRef;
  write: WriteRequest;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const several = roomChoices(useAtomValue(primaryServerProvidersAtom)).length > 1;
  const { literature, review } = useResearchTasks(threadRef, write, several);
  const shortcuts = [
    { icon: LibraryIcon, ...literature },
    { icon: FileTextIcon, ...review },
    {
      icon: UsersIcon,
      label: gt`Research together`,
      start: () => {
        if (!several) void navigate({ to: "/welcome" });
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
