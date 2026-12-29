import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

/** What is highlighted, or the figure that is selected, with the words around it. */
export type Passage = { kind: "text" | "figure"; text: string };

/** The message about a passage, which the AI finds again by its exact words. */
export const questionAbout = (question: string, { kind, text }: Passage) =>
  question +
  "\n\n" +
  (kind === "figure" ? "> [Figure in Kepler/Main.docx, next to this text] " : "") +
  text
    .split("\n")
    .map((line, i) => (i || kind === "text" ? "> " : "") + line)
    .join("\n");

/** A small chat box beside highlighted text. */
export function AskAbout({
  passage,
  top,
  ask,
  close,
}: {
  passage: Passage;
  top: number;
  ask: (question: string) => void;
  close: () => void;
}) {
  const gt = useGT();
  const [question, setQuestion] = useState("");
  const figure = passage.kind === "figure";
  const quick = figure
    ? [
        gt`Explain this figure`,
        gt`Write a caption for it`,
        gt`Does the text describe it correctly?`,
      ]
    : [
        gt`Check this claim against the cited evidence`,
        gt`Is this claim overstated?`,
        gt`Make this clearer`,
        gt`Make this shorter`,
        gt`What would a critical reviewer say about this?`,
      ];
  const label = figure ? gt`Ask about this figure` : gt`Ask about this text or say what to change`;
  return (
    <form
      role="dialog"
      aria-label={figure ? gt`Ask about the selected figure` : gt`Ask about the highlighted text`}
      style={{ top }}
      className="absolute inset-x-3 z-10 max-h-[60%] space-y-2 overflow-y-auto rounded-xl border bg-popover p-3 text-sm shadow-lg"
      onSubmit={(event) => {
        event.preventDefault();
        if (question.trim()) ask(question.trim());
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        close();
      }}
    >
      {passage.text && (
        <p className="line-clamp-2 border-s-2 ps-2 text-muted-foreground">{passage.text}</p>
      )}
      <div className="flex gap-2">
        <Input
          aria-label={label}
          placeholder={label}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <Button type="submit" disabled={!question.trim()}>
          <T>Ask</T>
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {quick.map((text) => (
          <Button
            key={text}
            size="xs"
            className="h-auto max-w-full whitespace-normal text-start"
            variant="outline"
            onClick={() => ask(text)}
          >
            {text}
          </Button>
        ))}
      </div>
    </form>
  );
}
