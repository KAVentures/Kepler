import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { studyFolderName } from "./studyFiles";

/** Hands the formats Kepler cannot make itself to the AI of the chat. */
export function AskForFormat({
  manuscript,
  latex = false,
  project,
  close,
  ask,
}: {
  /** The file the AI starts from. */
  manuscript: string;
  latex?: boolean;
  project: EnvironmentProject;
  close: () => void;
  ask: (text: string) => void;
}) {
  const gt = useGT();
  const [wish, setWish] = useState("");
  const format = wish.trim();
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogPopup>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            if (!format) return;
            close();
            ask(
              [
                gt`Save a copy of my manuscript in this format: ${{ format }}.`,
                latex
                  ? gt`Start from its LaTeX text in ${{ manuscript }}.`
                  : gt`Start from ${{ manuscript }}, which has the figures, tables and references.`,
                gt`Put the new file in ${{ folder: `${project.workspaceRoot}/${studyFolderName}/Exports` }} and give me a link to it. Leave the manuscript itself as it is. Tell me if anything could not be carried over.`,
              ].join(" "),
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <T>Ask AI for another format</T>
            </DialogTitle>
            <DialogDescription>
              <T>
                The AI of this chat makes a copy and links to it in its reply. Your manuscript stays
                as it is.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Input
              autoFocus
              aria-label={gt`Which format?`}
              maxLength={500}
              placeholder={gt`For example: slides, a poster or the template of a journal`}
              value={wish}
              onChange={(event) => setWish(event.target.value)}
            />
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={!format}>
              <T>Ask AI</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
