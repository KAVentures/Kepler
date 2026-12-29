import {
  applyChange,
  figuresIn,
  type ManuscriptChange,
} from "@t3tools/client-runtime/research-room";
import { T, useGT } from "gt-react";
import { useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { AskAbout, type Passage } from "./AskAbout";
import { LatexDownload } from "./LatexDownload";
import type { Lost } from "./ManuscriptPages";
import type { Draft } from "./manuscriptWorkflow";
import { type Basis, SuggestionBasis } from "./SuggestionBasis";
import { textChanges } from "./textChanges";

/** One change to a LaTeX file, or one that could not be put on the pages. */
export function Proposal({
  change,
  basis,
  body,
  why = "text",
  keep,
  retry,
  discard,
}: {
  change: ManuscriptChange;
  basis: Basis;
  body: string;
  why?: Lost | undefined;
  keep?: (body: string) => void;
  retry?: () => void;
  discard: () => void;
}) {
  const gt = useGT();
  const next = keep ? applyChange(body, change) : null;
  const pieces = textChanges(change.before, change.after) ?? [change];
  return (
    <li className="space-y-2 rounded-lg border p-3 text-sm">
      <p className="max-h-60 overflow-y-auto leading-relaxed whitespace-pre-wrap wrap-anywhere">
        {pieces.map(({ before, after }, i) =>
          before === after ? (
            <span key={"same" + String(i)}>{after}</span>
          ) : (
            <span key={"change" + String(i)}>
              {before && <del className="bg-destructive/10 text-muted-foreground">{before}</del>}
              {after && <ins className="bg-success/15 no-underline">{after}</ins>}
            </span>
          ),
        )}
      </p>
      {next === null && (
        <p className="text-muted-foreground">
          {why === "picture"
            ? gt`Kepler could not open this picture: ${{ path: figuresIn(change.after)[0]?.path ?? "" }}. Ask the AI to save it as a PNG or JPEG file in your project folder, then try again.`
            : why === "failed"
              ? gt`This could not be saved in your manuscript. Nothing was changed.`
              : gt`Kepler cannot tell where in your manuscript this belongs. Ask again to get a change for the text as it is now.`}
        </p>
      )}
      <SuggestionBasis {...basis} text={change.after} />
      <div className="flex gap-2">
        {next !== null && (
          <Button size="sm" onClick={() => keep?.(next)}>
            <T>Keep</T>
          </Button>
        )}
        {next === null && why !== "text" && retry && (
          <Button size="sm" onClick={retry}>
            <T>Try again</T>
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={discard}>
          <T>Discard</T>
        </Button>
      </div>
    </li>
  );
}

/** LaTeX has no pages here, so its author keeps working in the source. */
export function LatexManuscript({
  draft,
  edit,
  ask,
}: {
  draft: Draft;
  edit: (patch: Partial<Draft>) => void;
  ask: (question: string, passage: Passage) => void;
}) {
  const gt = useGT();
  const [selected, setSelected] = useState<{ text: string; top: number } | null>(null);
  const page = useRef<HTMLDivElement>(null);
  function select(editor: HTMLTextAreaElement, y?: number) {
    // A click inside the old selection clears it only after this event.
    requestAnimationFrame(() => {
      const text = editor.value.slice(editor.selectionStart, editor.selectionEnd).trim();
      const box = page.current?.getBoundingClientRect();
      if (!text || !box) return setSelected(null);
      const top = (y ?? box.top) - box.top + 16;
      setSelected({ text, top: Math.max(8, Math.min(top, box.height - 170)) });
    });
  }
  return (
    <>
      <div ref={page} className="relative mx-3 flex min-h-80 flex-1 flex-col">
        <Textarea
          className="min-h-0 flex-1"
          style={{ minHeight: "20rem", height: "100%", resize: "none", lineHeight: 1.7 }}
          aria-label={gt`Manuscript text`}
          value={draft.body}
          onChange={(event) => {
            setSelected(null);
            edit({ body: event.target.value });
          }}
          onMouseUp={(event) => select(event.currentTarget, event.clientY)}
          onKeyUp={(event) => {
            if (event.shiftKey || event.key === "Shift" || event.key === "a")
              select(event.currentTarget);
            else if (event.key === "Escape") setSelected(null);
          }}
        />
        {selected && (
          <AskAbout
            key={selected.text}
            passage={{ kind: "text", text: selected.text }}
            top={selected.top}
            close={() => setSelected(null)}
            ask={(question) => {
              setSelected(null);
              ask(question, { kind: "text", text: selected.text });
            }}
          />
        )}
      </div>
      <div className="px-3 pb-3">
        <LatexDownload draft={draft} />
      </div>
    </>
  );
}
