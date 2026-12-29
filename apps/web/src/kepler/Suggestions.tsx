import { T, useGT } from "gt-react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { type Basis, SuggestionBasis } from "./SuggestionBasis";

export type Suggestion = {
  key: string;
  author: string;
  ids: string[];
  /** Set for a margin comment, which has nothing to keep or discard. */
  comment?: { id: number; text: string };
  /** The paragraphs it changes, as they read with the change. */
  text?: string;
};

/** The tracked changes on the pages, one suggestion of an AI or a coauthor at a time. */
export function groupSuggestions(
  revisions: readonly { id: string; author: string; date: string | null }[],
  comments: readonly {
    id: number;
    parentId: number | null;
    author: string;
    text: string;
    done: boolean;
  }[],
): Suggestion[] {
  const groups = new Map<string, Suggestion>();
  for (const { id, author, date } of revisions) {
    const key = author + "\n" + (date ?? id);
    const group = groups.get(key) ?? { key, author, ids: [] };
    if (!group.ids.includes(id)) group.ids.push(id);
    groups.set(key, group);
  }
  return [
    ...groups.values(),
    ...comments
      .filter(({ done, parentId }) => !done && parentId === null)
      .map(({ id, author, text }) => ({
        key: "comment " + String(id),
        author,
        ids: [],
        comment: { id, text },
      })),
  ];
}

/** A comment's own number can change when the file is saved, so what it says names it. */
const nameOf = ({ author, comment }: Suggestion) => author + "\n" + (comment?.text ?? "");

type Actions = {
  /** What a suggested change rests on. */
  basis: Basis;
  show: (item: Suggestion) => void;
  decide: (items: readonly Suggestion[], keep: boolean) => Promise<void>;
  /** Asks the AI of the chat to do what these comments say. */
  fix: (items: readonly Suggestion[]) => void;
};

/** What is open on the pages, and the comments set aside for later. */
export function Suggestions({
  items,
  later,
  setLater,
  ...actions
}: Actions & {
  items: readonly Suggestion[];
  later: readonly string[];
  setLater: (later: string[]) => void;
}) {
  const saved = items.filter((item) => item.comment && later.includes(nameOf(item)));
  const names = saved.map(nameOf);
  return (
    <>
      <Open
        {...actions}
        items={items.filter((item) => !saved.includes(item))}
        save={(item) => setLater([...new Set([...names, nameOf(item)])])}
      />
      {saved.length > 0 && (
        <Saved
          show={actions.show}
          decide={actions.decide}
          fix={actions.fix}
          items={saved}
          back={(item) => setLater(names.filter((name) => name !== nameOf(item)))}
        />
      )}
    </>
  );
}

function Saved({
  items,
  show,
  decide,
  fix,
  back,
}: Omit<Actions, "basis"> & { items: readonly Suggestion[]; back: (item: Suggestion) => void }) {
  const gt = useGT();
  return (
    <details className="mx-3 rounded-lg border px-3 py-1.5">
      <summary className="cursor-pointer">
        {gt`Comments saved for later: ${{ count: items.length }}`}
      </summary>
      <ul
        aria-label={gt`Comments saved for later`}
        className="mt-1 max-h-60 divide-y overflow-y-auto"
      >
        {items.map((item) => (
          <li key={item.key} className="space-y-1.5 py-2">
            <button type="button" className="block w-full text-start" onClick={() => show(item)}>
              <span className="block text-xs text-muted-foreground">{item.author}</span>
              <span className="whitespace-pre-wrap">{item.comment?.text}</span>
            </button>
            <div className="flex flex-wrap gap-1.5">
              <Button size="xs" onClick={() => fix([item])}>
                <T>Fix</T>
              </Button>
              <Button size="xs" variant="outline" onClick={() => back(item)}>
                <T>Move back</T>
              </Button>
              <Button size="xs" variant="outline" onClick={() => void decide([item], true)}>
                <T>Close</T>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Open({
  items,
  basis,
  show,
  decide,
  fix,
  save,
}: Actions & { items: readonly Suggestion[]; save: (item: Suggestion) => void }) {
  const gt = useGT();
  const [chosen, setChosen] = useState(0);
  const [busy, setBusy] = useState(false);
  const at = Math.min(chosen, items.length - 1);
  const item = items[at];
  if (!item) return null;
  const changes = items.filter(({ comment }) => !comment);
  const comments = items.filter(({ comment }) => comment);
  const go = (by: number) => {
    const next = (at + by + items.length) % items.length;
    setChosen(next);
    show(items[next]!);
  };
  const run = (which: readonly Suggestion[], keep: boolean) => {
    setBusy(true);
    void decide(which, keep).finally(() => setBusy(false));
  };
  return (
    <section
      aria-label={gt`Suggested changes`}
      className="mx-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted px-2 py-1.5"
    >
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={gt`Previous change`}
        onClick={() => go(-1)}
      >
        <ChevronLeftIcon />
      </Button>
      <button
        type="button"
        className="min-w-0 flex-1 truncate text-start"
        onClick={() => show(item)}
      >
        {item.comment
          ? gt`Comment ${{ number: at + 1 }} of ${{ count: items.length }}`
          : gt`Suggestion ${{ number: at + 1 }} of ${{ count: items.length }}`}{" "}
        · {item.author}
      </button>
      <Button size="icon-xs" variant="ghost" aria-label={gt`Next change`} onClick={() => go(1)}>
        <ChevronRightIcon />
      </Button>
      {item.comment ? (
        <>
          <Button size="xs" disabled={busy} onClick={() => fix([item])}>
            <T>Fix</T>
          </Button>
          {comments.length > 1 && (
            <Button size="xs" variant="outline" disabled={busy} onClick={() => fix(comments)}>
              {gt`Fix all ${{ count: comments.length }}`}
            </Button>
          )}
          <Button size="xs" variant="outline" disabled={busy} onClick={() => save(item)}>
            <T>Later</T>
          </Button>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => run([item], true)}>
            <T>Close</T>
          </Button>
          {comments.length > 1 && (
            <Button size="xs" variant="outline" disabled={busy} onClick={() => run(comments, true)}>
              {gt`Close all ${{ count: comments.length }}`}
            </Button>
          )}
        </>
      ) : (
        <>
          <Button size="xs" disabled={busy} onClick={() => run([item], true)}>
            <T>Keep</T>
          </Button>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => run([item], false)}>
            <T>Discard</T>
          </Button>
        </>
      )}
      {changes.length > 1 && (
        <Button size="xs" variant="outline" disabled={busy} onClick={() => run(changes, true)}>
          <T>Keep all</T>
        </Button>
      )}
      {item.comment ? (
        <p className="basis-full whitespace-pre-wrap">{item.comment.text}</p>
      ) : (
        item.text && <SuggestionBasis {...basis} text={item.text} />
      )}
    </section>
  );
}
