import { useAtomValue } from "@effect/atom-react";
import { roomChoices } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { BookMarkedIcon, ChevronDownIcon, MessageCircleIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { useComposerDraftStore } from "../composerDraftStore";
import { useRightPanelSheetLayout } from "../hooks/useRightPanelSheetLayout";
import { useRightPanelStore } from "../rightPanelStore";
import { useThreadShell } from "../state/entities";
import { primaryServerProvidersAtom } from "../state/server";
import { AskMenu } from "./AskMenu";
import { chooseTogether, setTogetherMode, useChatMaterial } from "./chatMaterial";
import { LibraryPicker } from "./LibraryPicker";
import type { StudioSource } from "./manuscriptWorkflow";
import { useResearchTasks } from "./researchTasks";

/** The work an AI can do, within reach of the pages. */
export function ManuscriptMenus({
  threadRef,
  projectId,
  author,
  sources,
  cite,
  ask,
}: {
  threadRef: ScopedThreadRef;
  /** The project of the manuscript. */
  projectId: EnvironmentProject["id"];
  /** The AI of this chat. */
  author: string;
  sources: StudioSource[];
  cite: (source: StudioSource) => void;
  ask: (request: string) => void;
}) {
  const gt = useGT();
  // The library beside a chat is the one of the chat's own project.
  const ownStudy = useThreadShell(threadRef)?.projectId === projectId;
  const several = roomChoices(useAtomValue(primaryServerProvidersAtom)).length > 1;
  const covers = useRightPanelSheetLayout();
  const [asking, setAsking] = useState(false);
  const [citing, setCiting] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const mode = useChatMaterial((state) => state.modes[threadRef.threadId]);
  /** The next step is in the message box, which these pages can hide. */
  const showChat = () => {
    const panel = useRightPanelStore.getState();
    if (covers) panel.close(threadRef);
    else panel.setMaximized(threadRef, false);
  };
  const write = (next: (typed: string) => string) => {
    const drafts = useComposerDraftStore.getState();
    drafts.setPrompt(threadRef, next(drafts.getComposerDraft(threadRef)?.prompt ?? ""));
    showChat();
  };
  const tasks = useResearchTasks(threadRef, write, several);
  const send = (request: string) => {
    setTogetherMode(threadRef.threadId, undefined);
    ask(request);
  };
  return (
    <>
      <Popover open={asking} onOpenChange={setAsking}>
        <PopoverTrigger render={<Button size="sm" variant="outline" />}>
          <MessageCircleIcon />
          <T>Ask AI</T>
          <ChevronDownIcon />
        </PopoverTrigger>
        <PopoverPopup align="start" width="md">
          <div className="text-sm">
            <AskMenu
              name={author}
              several={several}
              mode={mode}
              tasks={tasks}
              choose={(next) => {
                setAsking(false);
                chooseTogether(threadRef.threadId, next);
                useChatMaterial.setState({ choosing: next ? threadRef.threadId : null });
                showChat();
              }}
              started={() => setAsking(false)}
            />
          </div>
        </PopoverPopup>
      </Popover>
      <Menu>
        <MenuTrigger ref={anchor} render={<Button size="sm" variant="outline" />}>
          <BookMarkedIcon />
          <T>Sources</T>
          <ChevronDownIcon />
        </MenuTrigger>
        <MenuPopup>
          <MenuItem onClick={() => setCiting(true)}>
            <T>Cite a source…</T>
          </MenuItem>
          {ownStudy && (
            <MenuItem onClick={() => useRightPanelStore.getState().open(threadRef, "sources")}>
              <T>Sources library</T>
            </MenuItem>
          )}
          <MenuSeparator />
          {[tasks.find, tasks.check].map(({ label, hint, request }) => (
            <MenuItem key={label} onClick={() => send(request)}>
              <span className="max-w-72">
                {label}
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
      <LibraryPicker
        label={gt`Cite a source`}
        sources={sources}
        attach={cite}
        menu={{ anchor, open: citing, setOpen: setCiting }}
      />
    </>
  );
}
