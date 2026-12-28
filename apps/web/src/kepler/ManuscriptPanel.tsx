import {
  applyChange,
  type ManuscriptChange,
  proposedChanges,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { useThreadProjection } from "../state/entities";
import { ManuscriptImport } from "./ManuscriptImport";
import { StudyStatus } from "./StudyStatus";
import { draftFile } from "./studyData";
import { useStudyFile } from "./studyFiles";
import { textChanges } from "./textChanges";
import { VersionsPanel } from "./VersionsPanel";

const Decided = Schema.Array(Schema.String);
const NONE: readonly string[] = [];

/** The changes in the newest reply that proposes any. Older ones were written for older text. */
function useProposals(threadRef: ScopedThreadRef) {
  const messages = useThreadProjection(threadRef)?.projection.messages ?? [];
  for (let at = messages.length - 1; at >= 0; at--) {
    const message = messages[at]!;
    if (message.role !== "assistant" || message.streaming) continue;
    const changes = proposedChanges(message.text);
    if (changes.length)
      return changes.map((change, i) => ({ ...change, id: message.id + ":" + String(i) }));
  }
  return [];
}

function Proposal({
  change,
  body,
  keep,
  discard,
}: {
  change: ManuscriptChange;
  body: string;
  keep: (body: string) => void;
  discard: () => void;
}) {
  const next = applyChange(body, change);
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
          <T>
            Kepler cannot find this exact text in your manuscript any more. Ask again to get a
            change for the text as it is now.
          </T>
        </p>
      )}
      <div className="flex gap-2">
        {next !== null && (
          <Button size="sm" onClick={() => keep(next)}>
            <T>Keep</T>
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={discard}>
          <T>Discard</T>
        </Button>
      </div>
    </li>
  );
}

function AskAboutPassage({
  passage,
  top,
  ask,
  close,
}: {
  passage: string;
  top: number;
  ask: (question: string) => void;
  close: () => void;
}) {
  const gt = useGT();
  const [question, setQuestion] = useState("");
  const quick = [
    gt`Make this clearer`,
    gt`Make this shorter`,
    gt`What would a critical reviewer say about this?`,
  ];
  return (
    <form
      role="dialog"
      aria-label={gt`Ask about the highlighted text`}
      style={{ top }}
      className="absolute inset-x-3 z-10 space-y-2 rounded-xl border bg-popover p-3 text-sm shadow-lg"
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
      <p className="line-clamp-2 border-s-2 ps-2 text-muted-foreground">{passage}</p>
      <div className="flex gap-2">
        <Input
          aria-label={gt`Ask about this text or say what to change`}
          placeholder={gt`Ask about this text or say what to change`}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <Button type="submit" disabled={!question.trim()}>
          <T>Ask</T>
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {quick.map((text) => (
          <Button key={text} size="xs" variant="outline" onClick={() => ask(text)}>
            {text}
          </Button>
        ))}
      </div>
    </form>
  );
}

/** The manuscript beside a chat. Nothing an AI proposes gets in before the researcher keeps it. */
export function ManuscriptPanel({
  project,
  threadRef,
  ask,
}: {
  project: EnvironmentProject;
  threadRef: ScopedThreadRef;
  ask: (text: string) => void;
}) {
  const gt = useGT();
  const { file, value: draft, status, saving, problem } = useStudyFile(project, draftFile);
  const [decided, setDecided] = useLocalStorage(
    "kepler:decided:" + scopedThreadKey(threadRef),
    NONE,
    Decided,
  );
  const waiting = useProposals(threadRef).filter(({ id }) => !decided.includes(id));
  const [undo, setUndo] = useState<{ id: string; from: string; to: string } | null>(null);
  const [selected, setSelected] = useState<{ passage: string; top: number } | null>(null);
  const page = useRef<HTMLDivElement>(null);
  if (status === "loading")
    return (
      <div className="p-4 text-sm">
        <StudyStatus file={file} problem={problem} />
        {!problem && (
          <p role="status">
            <T>Opening your manuscript…</T>
          </p>
        )}
      </div>
    );
  const edit = (patch: Partial<typeof draft>) => void file.save({ ...draft, ...patch });
  function select(editor: HTMLTextAreaElement, y?: number) {
    // A click inside the old selection clears it only after this event.
    requestAnimationFrame(() => {
      const passage = editor.value.slice(editor.selectionStart, editor.selectionEnd).trim();
      const box = page.current?.getBoundingClientRect();
      if (!passage || !box) return setSelected(null);
      const top = (y ?? box.top) - box.top + 16;
      setSelected({ passage, top: Math.max(8, Math.min(top, box.height - 170)) });
    });
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-40 flex-1">
          <Input
            aria-label={gt`Manuscript title`}
            placeholder={gt`Untitled manuscript`}
            value={draft.title}
            onChange={(event) => edit({ title: event.target.value })}
          />
        </div>
        <span className="text-xs text-muted-foreground" role="status">
          {problem ? gt`Not saved` : saving ? gt`Saving…` : gt`Saved`}
        </span>
      </div>
      <StudyStatus file={file} problem={problem} />
      {(waiting.length > 0 || undo) && (
        <section aria-label={gt`Suggested changes`} className="space-y-2">
          {undo && undo.to === draft.body && (
            <p className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2">
              <T>The change is in your manuscript.</T>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  edit({ body: undo.from });
                  setDecided((ids) => ids.filter((id) => id !== undo.id));
                  setUndo(null);
                }}
              >
                <T>Undo</T>
              </Button>
            </p>
          )}
          <ul className="space-y-2">
            {waiting.map((change) => (
              <Proposal
                key={change.id}
                change={change}
                body={draft.body}
                keep={(body) => {
                  setUndo({ id: change.id, from: draft.body, to: body });
                  edit({ body });
                  setDecided((ids) => [...ids, change.id]);
                }}
                discard={() => setDecided((ids) => [...ids, change.id])}
              />
            ))}
          </ul>
        </section>
      )}
      <div ref={page} className="relative flex min-h-80 flex-1 flex-col">
        <Textarea
          className="min-h-0 flex-1"
          style={{ minHeight: "20rem", height: "100%", resize: "none", lineHeight: 1.7 }}
          aria-label={gt`Manuscript text`}
          placeholder={gt`Write here, paste your text or import a file. Highlight any part to ask an AI about it.`}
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
          <AskAboutPassage
            key={selected.passage}
            passage={selected.passage}
            top={selected.top}
            close={() => {
              setSelected(null);
              page.current?.querySelector("textarea")?.focus();
            }}
            ask={(question) => {
              const quoted = selected.passage.split("\n").map((line) => "> " + line);
              setSelected(null);
              page.current?.querySelector("textarea")?.focus();
              // The AI reads the saved text, so the newest words have to be there first.
              void file.flush().then(() => ask(question + "\n\n" + quoted.join("\n")));
            }}
          />
        )}
      </div>
      <ManuscriptImport project={project} draft={draft} apply={edit} />
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">
          <T>Word file and earlier versions</T>
        </summary>
        <div className="pt-3">
          <VersionsPanel project={project} draft={draft} reviewed={undefined} replace={edit} />
        </div>
      </details>
    </div>
  );
}
