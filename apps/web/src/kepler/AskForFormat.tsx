import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { AskDialog } from "./AskDialog";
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
  return (
    <AskDialog
      title={<T>Ask AI for another format</T>}
      description={
        <T>
          The AI of this chat makes a copy and links to it in its reply. Your manuscript stays as it
          is.
        </T>
      }
      label={gt`Which format?`}
      placeholder={gt`For example: slides, a poster or the template of a journal`}
      close={close}
      ask={(format) =>
        ask(
          [
            gt`Save a copy of my manuscript in this format: ${{ format }}.`,
            latex
              ? gt`Start from its LaTeX text in ${{ manuscript }}.`
              : gt`Start from ${{ manuscript }}, which has the figures, tables and references.`,
            gt`Put the new file in ${{ folder: `${project.workspaceRoot}/${studyFolderName}/Exports` }} and give me a link to it. Leave the manuscript itself as it is. Tell me if anything could not be carried over.`,
          ].join(" "),
        )
      }
    />
  );
}
