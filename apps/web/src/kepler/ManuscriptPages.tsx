import type { ManuscriptChange, ManuscriptComment } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as Schema from "effect/Schema";
import { OutputResizeHandle } from "../components/chat/CommandOutputPanel";
import { useLocalStorage } from "../hooks/useLocalStorage";
import ChatMarkdown from "../components/ChatMarkdown";
import { Button } from "../components/ui/button";
import { lazyPanel } from "../lib/lazyPanel";
import { AskAbout, type Passage } from "./AskAbout";
import { EarlierVersions, type OldPages } from "./EarlierVersions";
import type { Lost } from "./lostReason";
import { manuscriptSession } from "./manuscriptSession";
import { ManuscriptTools } from "./ManuscriptTools";
import type { Draft } from "./manuscriptWorkflow";
import type { StudyFolder } from "./studyFiles";
import type { Basis } from "./SuggestionBasis";
import { type Suggestion, Suggestions } from "./Suggestions";

// Resizing across the mobile breakpoint remounts the right panel.
const readers = new WeakSet<ReturnType<typeof manuscriptSession>>();
const PageEditor = lazyPanel(() => import("./PageEditor"));

export type Proposed = { id: string } & (
  | { kind: "change"; change: ManuscriptChange }
  | { kind: "comment"; comment: ManuscriptComment }
);

/** The manuscript as pages, with what an AI suggests marked on them. */
export function ManuscriptPages({
  project,
  threadRef,
  draft,
  waiting,
  basis,
  author,
  folders,
  settled,
  decided,
  lost,
  edit,
  ask,
  fix,
  reply,
}: {
  project: EnvironmentProject;
  threadRef: ScopedThreadRef;
  draft: Draft;
  /** What the newest reply suggests and is not on the pages yet. */
  waiting: readonly Proposed[];
  /** What its new sentences rest on. */
  basis: Basis;
  author: string;
  /** Where the pictures are that a suggestion names. */
  folders: () => readonly StudyFolder[];
  /** It is on the pages now, where this mark finds it again. */
  settled: (id: string, mark: string) => void;
  decided: (items: readonly Suggestion[], keep: boolean) => void;
  lost: (id: string, why: Lost) => void;
  edit: (patch: Partial<Draft>) => void;
  ask: (question: string, passage?: Passage) => void;
  /** Asks for a change that settles these margin comments. */
  fix: (remarks: string) => void;
  /** Sends what the researcher answers to suggestions. */
  reply: (remarks: string) => void;
}) {
  const gt = useGT();
  const session = manuscriptSession(project);
  const pages = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [suggested, setSuggested] = useState<Suggestion[]>([]);
  const [shown, setShown] = useState<object | null>(null);
  const [reading, updateReading] = useState(() => readers.has(session));
  const setReading = (next: boolean) => {
    if (next) readers.add(session);
    else readers.delete(session);
    updateReading(next);
  };
  const [notice, setNotice] = useState("");
  const [old, setOld] = useState<OldPages | null>(null);
  const [selected, setSelected] = useState<{ passage: Passage; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const remarks = useRef<HTMLDivElement>(null);
  // Zero leaves it to the pages and what there is to show.
  const [height, setHeight] = useLocalStorage("kepler:suggestions-height", 0, Schema.Finite);
  const placing = useRef(false);
  const refresh = () => void session.review().then(setSuggested);
  const replies = draft.replies ?? {};
  const answered = (items: readonly Suggestion[]) => {
    const marks = new Set(items.map(({ mark }) => mark));
    edit({
      replies: Object.fromEntries(Object.entries(replies).filter(([mark]) => !marks.has(mark))),
    });
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a finished reply marks its suggestions in the Word file once, and only an open editor can place them
  useEffect(() => {
    const next = waiting[0];
    if (!next || shown !== pages.file || !shown || old || placing.current) return;
    placing.current = true;
    const place: Promise<{ mark: string } | { why: Lost }> =
      next.kind === "comment"
        ? session
            .comment(next.comment.quote, next.comment.text, author)
            .then((mark) => (mark === null ? { why: "text" } : { mark }))
        : session.suggest(next.change, author, folders());
    session.place(
      place
        .catch(() => ({ why: "failed" as const }))
        .then((outcome) => {
          placing.current = false;
          if ("mark" in outcome) settled(next.id, outcome.mark);
          else lost(next.id, outcome.why);
          refresh();
        }),
    );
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
        threadRef={threadRef}
        author={author}
        draft={draft}
        session={session}
        edit={edit}
        ask={ask}
        tell={setNotice}
        versions={
          <>
            <Button
              size="sm"
              variant="outline"
              aria-pressed={reading}
              disabled={!pages.file}
              onClick={async () => {
                if (reading) return setReading(false);
                if (!(await session.flush().catch(() => false))) {
                  setNotice(gt`Save the latest changes before opening the reading view.`);
                  return;
                }
                setSelected(null);
                setReading(true);
              }}
            >
              {reading ? gt`Edit pages` : gt`Read text`}
            </Button>
            {versions}
          </>
        }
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
      <div
        ref={remarks}
        className="shrink-0 space-y-2 overflow-y-auto empty:hidden"
        style={{ maxHeight: height || "40%" }}
      >
        <Suggestions
          items={suggested}
          origins={draft.origins ?? []}
          basis={basis}
          later={draft.later ?? []}
          setLater={(later) => edit({ later })}
          show={(suggestion) => {
            setReading(false);
            session.show(suggestion);
          }}
          // The editor refuses every decision while it opens the file again, as after an export.
          ready={shown !== null && shown === pages.file}
          replies={replies}
          write={(mark, text) => {
            const open = new Set(suggested.map((item) => item.mark));
            const kept = Object.entries(replies).filter(([other]) => open.has(other));
            edit({ replies: { ...Object.fromEntries(kept), [mark]: text } });
          }}
          decide={async (items, keep) => {
            await session.decide(items, keep);
            decided(items, keep);
            answered(items);
            refresh();
          }}
          fix={(items) => {
            void session.remarks(items, replies).then(fix);
            answered(items);
          }}
          reply={async (items) => {
            const said = await session.remarks(items, replies);
            // A change that has to be different makes way for the next one.
            await session.decide(
              items.filter(({ comment }) => !comment),
              false,
            );
            decided(
              items.filter(({ comment }) => !comment),
              false,
            );
            answered(items);
            refresh();
            reply(said);
          }}
        />
      </div>
      {suggested.length > 0 && (
        <div className="relative z-10 mx-3 -mt-2 shrink-0">
          <OutputResizeHandle
            output={remarks}
            label={gt`Make the suggestions or the manuscript larger`}
            onResize={(next) => setHeight(next ?? 0)}
          />
        </div>
      )}
      {reading && (
        <article
          aria-label={gt`Manuscript reading view`}
          className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both border-t px-5 py-4"
        >
          <div className="mx-auto max-w-prose">
            <p className="mb-5 text-xs text-muted-foreground">
              <T>Text only. Return to pages for figures, comments and formatting.</T>
            </p>
            {draft.body ? (
              <ChatMarkdown text={draft.body} cwd={undefined} className="text-base" />
            ) : (
              <T>No manuscript text yet.</T>
            )}
          </div>
        </article>
      )}
      <div
        ref={box}
        style={reading ? { display: "none" } : undefined}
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
            shown={() =>
              void session.review().then((items) => {
                // Newer pages may have opened in the meantime, and they answer for themselves.
                if (session.getSnapshot().file !== pages.file) return;
                setSuggested(items);
                setShown(pages.file);
              })
            }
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
