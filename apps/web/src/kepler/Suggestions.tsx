import { T, useGT, useMessages } from "gt-react";
import { ChevronLeftIcon, ChevronRightIcon, MessageSquareIcon, PencilIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Textarea } from "../components/ui/textarea";
import { usePrimarySettings } from "../hooks/useSettings";
import { formatDayAwareTimestamp } from "../timestampFormat";
import type { Origin } from "./manuscriptWorkflow";
import { type Basis, SuggestionBasis } from "./SuggestionBasis";

export type Suggestion = {
  key: string;
  author: string;
  ids: string[];
  /** Set for a margin comment, which has nothing to keep or discard. */
  comment?: { id: number; text: string };
  /** Names it even after the file was saved and opened again. */
  mark: string;
  /** The first words it adds, and the first ones it takes out. */
  added?: string;
  removed?: string;
  /** The paragraphs it changes, as they read with the change. */
  text?: string;
};

/** The number of a comment and the form of a date can change when the file is saved. */
export const markOf = ({
  author,
  date,
  comment,
}: {
  author: string;
  date?: string | null;
  comment?: { text: string } | undefined;
}) =>
  author +
  "\n" +
  (comment ? comment.text.replaceAll(/\s+/gu, " ").trim() : String(Date.parse(date ?? "")));

/** The tracked changes on the pages, one suggestion of an AI or a coauthor at a time. */
export function groupSuggestions(
  revisions: readonly {
    id: string;
    author: string;
    date: string | null;
    kind?: string;
    preview?: string;
  }[],
  comments: readonly {
    id: number;
    parentId: number | null;
    author: string;
    text: string;
    done: boolean;
  }[],
): Suggestion[] {
  const groups = new Map<string, Suggestion>();
  for (const { id, author, date, kind, preview = "" } of revisions) {
    const key = author + "\n" + (date ?? id);
    const group = groups.get(key) ?? {
      key,
      mark: date ? markOf({ author, date }) : key,
      author,
      ids: [],
    };
    if (!group.ids.includes(id)) group.ids.push(id);
    const words = preview.trim();
    if (words && kind === "insertion") group.added ??= words;
    else if (words && kind === "deletion") group.removed ??= words;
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
        mark: markOf({ author, comment: { text } }),
        comment: { id, text },
      })),
  ];
}

/** A comment's own number can change when the file is saved, so what it says names it. */
const nameOf = ({ author, comment }: Suggestion) => author + "\n" + (comment?.text ?? "");

/** The part of a paragraph where its new words are. */
function around(item: Suggestion) {
  // Pictures and citations count as one character without a shape.
  const [text, added, removed] = [item.text, item.added, item.removed].map((words = "") =>
    words.replaceAll(/\s*\uFFFC/gu, "").trim(),
  ) as [string, string, string];
  const at = added ? text.indexOf(added) : -1;
  if (at < 0) return added || removed || text;
  const from = at > 40 ? text.lastIndexOf(" ", at - 20) + 1 : 0;
  return (from ? "…" : "") + text.slice(from, from + 160);
}

type Actions = {
  /** What a suggested change rests on. */
  basis: Basis;
  show: (item: Suggestion) => void;
  decide: (items: readonly Suggestion[], keep: boolean) => Promise<void>;
  /** Asks the AI of the chat to do what these comments say. */
  fix: (items: readonly Suggestion[]) => void;
  /** What the researcher answers to a suggestion, by its mark. */
  replies: Readonly<Record<string, string>>;
  write: (mark: string, text: string) => void;
  /** Sends the replies to these suggestions in one message. */
  reply: (items: readonly Suggestion[]) => Promise<void>;
  /** False while the pages open, when nothing can be decided. */
  ready: boolean;
};

/** What is open on the pages, and the comments set aside for later. */
export function Suggestions({
  items,
  origins,
  later,
  setLater,
  ...actions
}: Actions & {
  items: readonly Suggestion[];
  /** Which message each of them came from. */
  origins: readonly Origin[];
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
        origins={origins}
        save={(more) => setLater([...new Set([...names, ...more.map(nameOf)])])}
      />
      {saved.length > 0 && (
        <Saved
          show={actions.show}
          decide={actions.decide}
          fix={actions.fix}
          ready={actions.ready}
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
  ready,
  back,
}: Pick<Actions, "show" | "decide" | "fix" | "ready"> & {
  items: readonly Suggestion[];
  back: (item: Suggestion) => void;
}) {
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
              <Button
                size="xs"
                variant="outline"
                disabled={!ready}
                onClick={() => void decide([item], true)}
              >
                <T>Close</T>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The suggestions of each reply together, the newest reply first. */
function byOrigin(items: readonly Suggestion[], origins: readonly Origin[]) {
  const groups = new Map<Origin | undefined, Suggestion[]>();
  for (const origin of origins.toReversed()) groups.set(origin, []);
  groups.set(undefined, []);
  for (const item of items)
    groups.get(origins.findLast(({ marks }) => marks.includes(item.mark)))!.push(item);
  return [...groups].filter(([, found]) => found.length > 0);
}

function Open({
  items,
  origins,
  basis,
  show,
  decide,
  fix,
  replies,
  write,
  reply,
  ready,
  save,
}: Actions & {
  items: readonly Suggestion[];
  origins: readonly Origin[];
  save: (items: readonly Suggestion[]) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const [chosen, setChosen] = useState<Suggestion>();
  const [ticks, setTicks] = useState<readonly string[]>([]);
  const [sent, setSent] = useState<readonly string[]>([]);
  const [deciding, setDeciding] = useState(false);
  const [replying, setReplying] = useState("");
  const busy = deciding || !ready;
  const groups = byOrigin(items, origins);
  const ordered = groups.flatMap(([, found]) => found);
  // Its number is new after the file was saved, and then what it says finds it.
  const same = ordered.some(({ key, mark }) => key === chosen?.key && mark === chosen.mark);
  const at = Math.max(
    0,
    ordered.findIndex(({ key, mark }) => (same ? key === chosen?.key : mark === chosen?.mark)),
  );
  const item = ordered[at];
  if (!item) return null;
  const ticked = ordered.filter(({ mark }) => ticks.includes(mark));
  const some = ticked.length > 0;
  const acting = some ? ticked : ordered;
  const changes = acting.filter(({ comment }) => !comment);
  const comments = acting.filter(({ comment }) => comment);
  // Two comments that say the same share one reply.
  const answered = acting.filter(
    ({ mark }, i) =>
      replies[mark]?.trim() && acting.findIndex((other) => other.mark === mark) === i,
  );
  const answer = replies[item.mark] ?? "";
  const choose = (next: Suggestion) => {
    setChosen(next);
    show(next);
  };
  const go = (by: number) => choose(ordered[(at + by + ordered.length) % ordered.length]!);
  const run = (which: readonly Suggestion[], keep: boolean) => {
    setDeciding(true);
    // Deciding on this one goes on to the next, not back to the first.
    if (which.includes(item)) {
      setChosen(ordered.slice(at).find((other) => !which.includes(other)));
    }
    void decide(which, keep).finally(() => setDeciding(false));
  };
  const asked = (which: readonly Suggestion[]) => {
    const marks = which.map(({ mark }) => mark);
    setSent([...sent, ...marks]);
    setTicks(ticks.filter((mark) => !marks.includes(mark)));
  };
  const sendReplies = (which: readonly Suggestion[]) => {
    setDeciding(true);
    setReplying("");
    asked(which);
    void reply(which).finally(() => setDeciding(false));
  };
  const askToFix = (which: readonly Suggestion[]) => {
    fix(which);
    asked(which);
  };
  const tick = (which: readonly Suggestion[], on: boolean) => {
    const marks = which.map(({ mark }) => mark);
    const others = ticks.filter((mark) => !marks.includes(mark));
    setTicks(on ? [...others, ...marks] : others);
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
          <Button size="xs" onClick={() => askToFix([item])}>
            <T>Fix</T>
          </Button>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => save([item])}>
            <T>Later</T>
          </Button>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => run([item], true)}>
            <T>Close</T>
          </Button>
        </>
      ) : (
        <>
          <Button size="xs" disabled={busy} onClick={() => run([item], true)}>
            <T>Accept</T>
          </Button>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => run([item], false)}>
            <T>Discard</T>
          </Button>
        </>
      )}
      <Button
        size="xs"
        variant="outline"
        aria-expanded={replying === item.mark}
        onClick={() => setReplying(replying === item.mark ? "" : item.mark)}
      >
        <T>Reply</T>
      </Button>
      {item.comment ? (
        <p className="basis-full whitespace-pre-wrap">{item.comment.text}</p>
      ) : (
        item.text && <SuggestionBasis {...basis} text={item.text} />
      )}
      {replying === item.mark && (
        <div className="basis-full space-y-1.5">
          <Textarea
            autoFocus
            aria-label={gt`Your reply`}
            placeholder={gt`What should be different, or what do you think?`}
            rows={2}
            maxLength={4000}
            value={answer}
            onChange={(event) => write(item.mark, event.target.value)}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {item.comment ? (
                <T>Send it now, or reply to more first and send them together.</T>
              ) : (
                <T>
                  Send it now, or reply to more first and send them together. The change leaves your
                  pages when you send.
                </T>
              )}
            </span>
            <Button size="xs" disabled={busy || !answer.trim()} onClick={() => sendReplies([item])}>
              <T>Send</T>
            </Button>
          </div>
        </div>
      )}
      {ordered.length > 1 && (
        <details open className="w-full min-w-0 border-t pt-1.5">
          <summary className="cursor-pointer text-xs text-muted-foreground">
            <T>All suggestions, by message</T>
          </summary>
          <div className="overflow-x-hidden">
            {groups.map(([origin, found]) => {
              const on = found.filter(({ mark }) => ticks.includes(mark)).length;
              const name = origin?.question || gt`Other suggestions`;
              return (
                <div key={origin?.id ?? ""} role="group" aria-label={name} className="pt-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                    <Checkbox
                      checked={on === found.length}
                      indeterminate={on > 0 && on < found.length}
                      disabled={busy}
                      onCheckedChange={(checked) => tick(found, checked)}
                    />
                    <span className="min-w-0 truncate">{name}</span>
                    {origin && (
                      <span className="shrink-0 font-normal text-muted-foreground">
                        {formatDayAwareTimestamp(
                          origin.at,
                          timestampFormat,
                          undefined,
                          undefined,
                          m,
                        )}
                      </span>
                    )}
                  </label>
                  <ul>
                    {found.map((entry) => {
                      const words = entry.comment?.text ?? around(entry);
                      return (
                        <li key={entry.key} className="flex flex-wrap items-center gap-x-2 ps-5">
                          <Checkbox
                            aria-label={words}
                            checked={ticks.includes(entry.mark)}
                            disabled={busy}
                            onCheckedChange={(checked) => tick([entry], checked)}
                          />
                          <button
                            type="button"
                            aria-current={entry === item}
                            className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-start hover:bg-accent aria-current:bg-accent"
                            onClick={() => choose(entry)}
                          >
                            {entry.comment ? (
                              <MessageSquareIcon className="size-3 shrink-0" />
                            ) : (
                              <PencilIcon className="size-3 shrink-0" />
                            )}
                            {entry.removed && !entry.added ? (
                              <del className="truncate">{words}</del>
                            ) : (
                              <span className="truncate">{words}</span>
                            )}
                          </button>
                          {sent.includes(entry.mark) && (
                            <span className="shrink-0 text-xs text-muted-foreground">
                              <T>Sent to the chat</T>
                            </span>
                          )}
                          {replies[entry.mark]?.trim() && (
                            <button
                              type="button"
                              className="basis-full truncate ps-7 text-start text-xs text-muted-foreground"
                              onClick={() => {
                                choose(entry);
                                setReplying(entry.mark);
                              }}
                            >
                              {gt`You: ${{ reply: replies[entry.mark]! }}`}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="sticky bottom-0 -mb-1.5 flex flex-wrap gap-1.5 bg-muted py-2">
            {answered.length > 0 && (
              <Button size="xs" disabled={busy} onClick={() => sendReplies(answered)}>
                {gt`Send replies (${{ count: answered.length }})`}
              </Button>
            )}
            {changes.length > 0 && (
              <>
                <Button size="xs" disabled={busy} onClick={() => run(changes, true)}>
                  {some
                    ? gt`Accept ${{ count: changes.length }}`
                    : gt`Accept all ${{ count: changes.length }}`}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => run(changes, false)}
                >
                  {some
                    ? gt`Discard ${{ count: changes.length }}`
                    : gt`Discard all ${{ count: changes.length }}`}
                </Button>
              </>
            )}
            {comments.length > 0 && (
              <>
                <Button size="xs" disabled={busy} onClick={() => askToFix(comments)}>
                  {some
                    ? gt`Fix ${{ count: comments.length }}`
                    : gt`Fix all ${{ count: comments.length }}`}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => run(comments, true)}
                >
                  {some
                    ? gt`Close ${{ count: comments.length }}`
                    : gt`Close all ${{ count: comments.length }}`}
                </Button>
              </>
            )}
          </div>
        </details>
      )}
    </section>
  );
}
