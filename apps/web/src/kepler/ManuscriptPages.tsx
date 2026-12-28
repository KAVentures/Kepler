import {
  applyChange,
  type ManuscriptChange,
  type ManuscriptComment,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "../components/ui/button";
import { lazyPanel } from "../lib/lazyPanel";
import { AskAbout, type Passage } from "./AskAbout";
import { EarlierVersions, type OldPages } from "./EarlierVersions";
import { manuscriptSession } from "./manuscriptSession";
import { ManuscriptTools } from "./ManuscriptTools";
import type { Draft } from "./manuscriptWorkflow";
import { type Suggestion, Suggestions } from "./Suggestions";

const PageEditor = lazyPanel(() => import("./PageEditor"));

export type Proposed = { id: string } & (
  | { kind: "change"; change: ManuscriptChange }
  | { kind: "comment"; comment: ManuscriptComment }
);

/** The manuscript as pages, with what an AI suggests marked on them. */
export function ManuscriptPages({
  project,
  draft,
  waiting,
  author,
  settled,
  lost,
  edit,
  ask,
}: {
  project: EnvironmentProject;
  draft: Draft;
  /** What the newest reply suggests and is not on the pages yet. */
  waiting: readonly Proposed[];
  author: string;
  settled: (id: string) => void;
  /** Its place in the text could not be found. */
  lost: (id: string) => void;
  edit: (patch: Partial<Draft>) => void;
  ask: (question: string, passage?: Passage) => void;
}) {
  const gt = useGT();
  const session = manuscriptSession(project);
  const pages = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [suggested, setSuggested] = useState<Suggestion[]>([]);
  const [shown, setShown] = useState<object | null>(null);
  const [notice, setNotice] = useState("");
  const [old, setOld] = useState<OldPages | null>(null);
  const [selected, setSelected] = useState<{ passage: Passage; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const placing = useRef(false);
  const refresh = () => void session.review().then(setSuggested);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a finished reply marks its suggestions in the Word file once, and only an open editor can place them
  useEffect(() => {
    const next = waiting[0];
    if (!next || shown !== pages.file || !shown || old || placing.current) return;
    placing.current = true;
    const place =
      next.kind === "comment"
        ? session.comment(next.comment.quote, next.comment.text, author)
        : session.change(
            async (file, now) => {
              const body = applyChange(now.body, next.change);
              // Word keeps whole seconds, and one time for each change tells them apart.
              const at = new Date(Date.now() + waiting.length * 1000).toISOString();
              return body !== null && file.write(body, { author, at: at.slice(0, 19) + "Z" });
            },
            { reveal: next.change.after.split("\n")[0]!.replace(/^#+ /u, "").slice(0, 60) },
          );
    void place
      .catch(() => false)
      .then((done) => {
        placing.current = false;
        (done ? settled : lost)(next.id);
        refresh();
      });
  });
  function select(event: { clientY?: number; target: EventTarget }) {
    const target = event.target as Element;
    // The toolbar and menus act on the selection, so they keep it.
    if (target.closest("button, input, select, form, [role=toolbar], [role^=menu], [role=dialog]"))
      return;
    void session.selection().then((passage) => {
      const area = box.current?.getBoundingClientRect();
      if (!passage || !area) return setSelected(null);
      const top = (event.clientY ?? area.top + 120) - area.top + 16;
      setSelected({ passage, top: Math.max(8, Math.min(top, area.height - 170)) });
    });
  }
  if (pages.status === "unreadable")
    return (
      <div className="space-y-2 px-3">
        <p role="alert">
          <T>
            Main.docx could not be opened. If it is open in Word, close it there and try again.
            Nothing was changed.
          </T>
        </p>
        <Button size="sm" variant="outline" onClick={() => void session.load()}>
          <T>Try again</T>
        </Button>
      </div>
    );
  const versions = (
    <EarlierVersions
      project={project}
      session={session}
      shown={old}
      show={(next) => {
        setSelected(null);
        setOld(next);
      }}
      tell={setNotice}
    />
  );
  if (old)
    return (
      <>
        <div className="flex px-3">{versions}</div>
        {notice && (
          <p role="status" className="px-3 text-muted-foreground">
            {notice}
          </p>
        )}
        <div className="flex min-h-0 flex-1 flex-col border-t">
          <PageEditor
            key={old.version.number}
            session={null}
            file={old}
            shown={() => {}}
            changed={() => {}}
          />
        </div>
      </>
    );
  return (
    <>
      <ManuscriptTools
        project={project}
        draft={draft}
        session={session}
        edit={edit}
        ask={ask}
        tell={setNotice}
        versions={versions}
      />
      {notice && (
        <p role="status" className="px-3 text-muted-foreground">
          {notice}
        </p>
      )}
      {pages.outside && (
        <p role="status" className="px-3 text-muted-foreground">
          <T>
            Your edits from Word are here. The text you had before is kept as an earlier version.
          </T>
        </p>
      )}
      {pages.problem === "changed" && (
        <div role="alert" className="mx-3 space-y-2 rounded-lg border p-3">
          <p>
            <T>Main.docx was changed somewhere else while you were writing here.</T>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void session.resolve("mine")}>
              <T>Keep what I see here</T>
            </Button>
            <Button size="sm" variant="outline" onClick={() => void session.resolve("file")}>
              <T>Open the other one</T>
            </Button>
          </div>
        </div>
      )}
      {pages.problem === "large" && (
        <p role="alert" className="px-3">
          <T>Not saved. This file is over 8 MB. Use smaller pictures to save it again.</T>
        </p>
      )}
      {pages.problem === "failed" && (
        <div role="alert" className="flex items-center justify-between gap-2 px-3">
          <T>Your last edits are not saved yet.</T>
          <Button size="xs" variant="outline" onClick={() => void session.retry()}>
            <T>Try again</T>
          </Button>
        </div>
      )}
      <Suggestions
        items={suggested}
        show={session.show}
        decide={async (items, keep) => {
          await session.decide(items, keep);
          refresh();
        }}
      />
      <div
        ref={box}
        className="relative flex min-h-0 flex-1 flex-col border-t"
        onPointerUp={select}
        onKeyUp={(event) => {
          if (event.shiftKey || event.key === "Shift") select({ target: event.target });
          else if (selected && !(event.target as Element).closest("form")) setSelected(null);
        }}
      >
        {pages.file ? (
          <PageEditor
            session={session}
            file={pages.file}
            shown={() => setShown(pages.file)}
            changed={refresh}
          />
        ) : (
          <p role="status" className="p-3">
            {gt`Opening your manuscript…`}
          </p>
        )}
        {selected && (
          <AskAbout
            key={selected.passage.text}
            passage={selected.passage}
            top={selected.top}
            close={() => setSelected(null)}
            ask={(question) => {
              setSelected(null);
              ask(question, selected.passage);
            }}
          />
        )}
      </div>
    </>
  );
}
