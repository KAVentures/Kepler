import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  proposedChanges,
  proposedComments,
  proposedLook,
  proposedSources,
  sectionsOf,
  withoutChanges,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { FilePlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Textarea } from "../components/ui/textarea";
import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { useRightPanelStore } from "../rightPanelStore";
import { useProject, useThreadShell } from "../state/entities";
import { addToManuscript, askWithManuscript } from "./chatMaterial";
import { setManuscriptProject, useManuscriptProject } from "./manuscriptTarget";
import { draftFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

function AddForm({
  threadRef,
  text,
  project,
  projects,
  close,
}: {
  threadRef: ScopedThreadRef;
  text: string;
  project: EnvironmentProject;
  projects: readonly EnvironmentProject[];
  close: () => void;
}) {
  const gt = useGT();
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState(false);
  const { value: draft, status } = useStudyFile(project, draftFile);
  const written = sectionsOf(draft.body).slice(1);
  const sections = written.length
    ? written.slice(0, 8)
    : [gt`Introduction`, gt`Methods`, gt`Results`, gt`Discussion`];
  const nameOf = (item: EnvironmentProject) => item.title;
  async function addAsItIs() {
    setBusy(true);
    const undo = await addToManuscript(project, text).catch(() => null);
    setBusy(false);
    close();
    useRightPanelStore.getState().open(threadRef, "manuscript");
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
  function ask(instruction: string) {
    const start =
      withoutChanges(text)
        .split("\n")
        .find((line) => line.trim()) ?? "";
    close();
    askWithManuscript(
      threadRef,
      gt`Add your reply that starts with "${{ start: start.slice(0, 100) }}" to my manuscript. ${{ instruction }}`,
    );
  }
  return (
    <form
      className="w-80 space-y-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (wish.trim()) ask(wish.trim());
      }}
    >
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-muted-foreground">
          <T>Add to</T>
        </span>
        <Select
          value={project.id as string}
          onValueChange={(id) => {
            if (id) setManuscriptProject(threadRef, id);
          }}
        >
          <SelectTrigger aria-label={gt`Manuscript to add to`} className="min-w-0 flex-1" size="sm">
            <SelectValue>{draft.title || nameOf(project)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {projects.map((item) => (
              <SelectItem key={item.id} value={item.id} label={nameOf(item)}>
                {nameOf(item)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      <Textarea
        aria-label={gt`What should happen with this text?`}
        placeholder={gt`For example: just shorten this and add it to the discussion`}
        value={wish}
        onChange={(event) => setWish(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (wish.trim()) ask(wish.trim());
        }}
      />
      <div className="flex flex-wrap gap-1">
        <Button
          size="xs"
          variant="outline"
          disabled={busy || status !== "ready"}
          onClick={() => void addAsItIs()}
        >
          <T>Add as it is</T>
        </Button>
        <Button
          size="xs"
          variant="outline"
          onClick={() => ask(gt`Shorten it first and put it where it fits best.`)}
        >
          <T>Shorten and add</T>
        </Button>
        {sections.map((section, i) => (
          <Button
            key={section + String(i)}
            size="xs"
            variant="outline"
            onClick={() =>
              ask(gt`Put it in the section "${{ section }}" and fit it to the text around it.`)
            }
          >
            {section.length > 28 ? section.slice(0, 27) + "…" : section}
          </Button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          <T>The AI shows its change in the document first.</T>
        </span>
        <Button type="submit" size="sm" disabled={!wish.trim()}>
          <T>Add</T>
        </Button>
      </div>
    </form>
  );
}

/** Under a reply: opens the changes it proposes, or puts its text into a manuscript. */
export function AddToManuscript({ threadRef, text }: { threadRef: ScopedThreadRef; text: string }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const thread = useThreadShell(threadRef);
  const own = useProject(
    thread ? scopeProjectRef(threadRef.environmentId, thread.projectId) : null,
  );
  const { project, projects } = useManuscriptProject(threadRef, own);
  if (
    proposedChanges(text).length ||
    proposedComments(text).length ||
    proposedLook(text) !== null ||
    proposedSources(text).length
  )
    return (
      <Button
        type="button"
        size="xs"
        variant="outline"
        onClick={() => useRightPanelStore.getState().open(threadRef, "manuscript")}
      >
        <FilePlusIcon className="size-3" />
        <T>Review changes</T>
      </Button>
    );
  if (!project || !withoutChanges(text)) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" size="xs" variant="ghost-muted" />}>
        <FilePlusIcon className="size-3" />
        <T>Add to manuscript</T>
      </PopoverTrigger>
      <PopoverPopup aria-label={gt`Add to manuscript`} align="start">
        {open && (
          <AddForm
            threadRef={threadRef}
            text={text}
            project={project}
            projects={projects}
            close={() => setOpen(false)}
          />
        )}
      </PopoverPopup>
    </Popover>
  );
}
