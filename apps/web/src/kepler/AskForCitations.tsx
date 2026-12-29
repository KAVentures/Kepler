import { withStyleGuide } from "@t3tools/client-runtime/research-room";
import { T, useGT } from "gt-react";
import { AskDialog } from "./AskDialog";

/** Has the AI of the chat describe a citation style that is not in the list. */
export function AskForCitations({
  close,
  ask,
}: {
  close: () => void;
  ask: (text: string) => void;
}) {
  const gt = useGT();
  return (
    <AskDialog
      title={<T>Another citation style</T>}
      description={
        <T>
          Name a style or journal, or describe what citations should look like. The AI of this chat
          works out the rules, and you see an example before your manuscript changes.
        </T>
      }
      label={gt`Which citation style?`}
      placeholder={gt`For example: Cell, or numbers in square brackets`}
      close={close}
      ask={(style) =>
        ask(withStyleGuide(gt`Set the citations in my manuscript to this style: ${{ style }}`))
      }
    />
  );
}
