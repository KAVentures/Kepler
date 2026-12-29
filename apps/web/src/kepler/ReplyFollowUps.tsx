import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  findQuote,
  type NextStep,
  nextSteps,
  roomChoices,
  sourceId,
  type SourceMatch,
  sourceMatches,
  uncheckedClaims,
} from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { ArrowRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { useComposerDraftStore } from "../composerDraftStore";
import { useProject, useThreadProjection, useThreadShell } from "../state/entities";
import { primaryServerProvidersAtom } from "../state/server";
import { askWithManuscript, setTogetherMode, useChatMaterial } from "./chatMaterial";
import { useManuscriptProject } from "./manuscriptTarget";
import { incompleteTeam } from "./paidChat";
import { openPaper } from "./paperFiles";
import { draftFile, papersFile, shelfFile } from "./studyData";
import { studyFile } from "./studyFiles";
import { useModeNames } from "./useModeNames";

type Reply = { threadRef: ScopedThreadRef; messageId: string; text: string };

/** What the AI suggests doing with its answer, one press away. */
function NextSteps({
  threadRef,
  messageId,
  steps,
  ask,
}: Omit<Reply, "text"> & { steps: readonly NextStep[]; ask: (text: string) => void }) {
  const gt = useGT();
  const names = useModeNames();
  const several = roomChoices(useAtomValue(primaryServerProvidersAtom)).length > 1;
  const latest = useThreadProjection(threadRef)?.projection.messages.at(-1)?.id === messageId;
  // A step from an older answer no longer follows from the chat.
  if (!latest) return null;
  const go = ({ message }: NextStep, mode: NextStep["mode"]) => {
    setTogetherMode(threadRef.threadId, mode === "chat" ? undefined : mode);
    if (!incompleteTeam(threadRef)) return ask(message);
    const drafts = useComposerDraftStore.getState();
    const typed = drafts.getComposerDraft(threadRef)?.prompt.trim();
    drafts.setPrompt(threadRef, typed ? typed + "\n\n" + message : message);
    useChatMaterial.setState({ choosing: threadRef.threadId });
  };
  return (
    <div role="group" aria-label={gt`Next steps`} className="mt-3 flex flex-wrap gap-2">
      {steps.map((step) => {
        const mode = several ? step.mode : "chat";
        return (
          <Button
            key={step.label + step.message}
            size="sm"
            variant="outline"
            className="h-auto max-w-full whitespace-normal text-start"
            title={step.message}
            onClick={() => go(step, mode)}
          >
            {step.label}
            <span className="text-muted-foreground">{names[mode]}</span>
            <ArrowRightIcon />
          </Button>
        );
      })}
    </div>
  );
}

type Place = { text: string; source?: string; paper?: string; page?: number };
type Checked = { matches: { row: SourceMatch; place: Place | undefined }[]; left: string[] };

/** Looks for every quote in what is saved, so that an AI cannot vouch for itself. */
async function checkQuotes(
  study: Parameters<typeof openPaper>[0],
  rows: readonly SourceMatch[],
): Promise<Checked | null> {
  const [shelf, papers, draft] = await Promise.all([
    studyFile(study, shelfFile).opened(),
    studyFile(study, papersFile).opened(),
    studyFile(study, draftFile).opened(),
  ]);
  if (!shelf || !papers || !draft) return null;
  const saved: Place[] = shelf.items.map((item, i) => ({
    text: item.text,
    source: sourceId(item, i),
  }));
  const pages: Place[] = [];
  for (const item of papers.items) {
    const paper = await openPaper(study, item);
    paper?.pages.forEach((text, i) => pages.push({ text, paper: item.title, page: i + 1 }));
  }
  return {
    matches: rows.map((row) => ({
      row,
      place: findQuote(row.quote, [
        ...saved.filter(({ source }) => source === row.source),
        ...pages,
        ...saved,
      ]),
    })),
    left: uncheckedClaims(draft.body, rows),
  };
}

function MatchList({
  threadRef,
  study,
  rows,
}: {
  threadRef: ScopedThreadRef;
  study: Parameters<typeof openPaper>[0];
  rows: readonly SourceMatch[];
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<Checked | "failed" | null>(null);
  const off = rows.filter(({ match }) => match !== "yes").length;
  const verdicts: Record<SourceMatch["match"], string> = {
    yes: gt`Match`,
    partly: gt`Partly matches`,
    no: gt`Does not match`,
    unread: gt`The AI could not read this source`,
  };
  const where = (row: SourceMatch, place: Place | undefined) => {
    if (!place) return gt`Kepler did not find this quote in your saved sources. Check it yourself.`;
    if (place.paper)
      return gt`Word for word in ${{ title: place.paper }}, page ${{ page: place.page }}.`;
    return place.source === row.source
      ? gt`Word for word in your saved source.`
      : gt`These words are in ${{ other: place.source }}, not in ${{ source: row.source }}.`;
  };
  const fix = ({ sentence, source, match }: SourceMatch) => {
    setTogetherMode(threadRef.threadId, undefined);
    askWithManuscript(
      threadRef,
      (match === "yes"
        ? gt`Kepler did not find your quote for this sentence in ${{ source }}. Read the source again. If it does not support the sentence, correct the sentence or find a source that does.`
        : gt`This sentence of my manuscript does not match its source ${{ source }}. Correct the sentence, or find a source that supports it.`) +
        "\n\n> " +
        sentence,
    );
  };
  const placed = (row: SourceMatch, place: Place | undefined) =>
    place !== undefined && (!place.source || place.source === row.source);
  const certain = (row: SourceMatch, place: Place | undefined) =>
    row.match === "yes" && placed(row, place);
  const missing =
    checked && checked !== "failed"
      ? checked.matches.filter(({ row, place }) => row.quote && !placed(row, place)).length
      : 0;
  const toggle = () => {
    setOpen(!open);
    if (open) return;
    setChecked(null);
    void checkQuotes(study, rows)
      .catch(() => null)
      .then((result) => {
        // What needs a decision comes first.
        result?.matches.sort(
          (a, b) => Number(certain(a.row, a.place)) - Number(certain(b.row, b.place)),
        );
        setChecked(result ?? "failed");
      });
  };
  return (
    <section
      aria-label={gt`Sentences and their sources`}
      className="mt-3 space-y-2 rounded-lg border p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          {off
            ? gt`${{ count: rows.length }} sentences checked. ${{ off }} do not fully match.`
            : gt`${{ count: rows.length }} sentences checked. The AI found a match for all of them.`}
        </p>
        <Button size="xs" variant="outline" aria-expanded={open} onClick={toggle}>
          {open ? gt`Hide sentences` : gt`Show sentences`}
        </Button>
      </div>
      {open && !checked && (
        <p role="status">
          <T>Looking for each quote in your saved sources…</T>
        </p>
      )}
      {open && checked === "failed" && (
        <p role="alert">
          <T>Your saved sources could not be opened. Try again.</T>
        </p>
      )}
      {open && checked && checked !== "failed" && (
        <>
          {missing > 0 && (
            <p>{gt`Quotes that are not in the saved text of their source: ${{ missing }}`}</p>
          )}
          {checked.left.length > 0 && (
            <details>
              <summary className="cursor-pointer">
                {gt`Sentences with a source that were not checked: ${{ count: checked.left.length }}`}
              </summary>
              <ul className="list-disc space-y-1 ps-5">
                {checked.left.map((sentence) => (
                  <li key={sentence}>{sentence}</li>
                ))}
              </ul>
            </details>
          )}
          <ul className="max-h-96 divide-y overflow-y-auto">
            {checked.matches.map(({ row, place }) => (
              <li key={row.source + row.sentence + row.quote} className="space-y-1 py-2">
                <p>
                  <strong>{verdicts[row.match]}</strong> · {row.source}
                </p>
                <p>{row.sentence}</p>
                {row.quote && (
                  <>
                    <blockquote className="border-s-2 ps-2 text-muted-foreground">
                      {row.quote}
                    </blockquote>
                    <p className="text-xs text-muted-foreground">{where(row, place)}</p>
                  </>
                )}
                {!certain(row, place) && (
                  <Button size="xs" variant="outline" onClick={() => fix(row)}>
                    <T>Fix</T>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function SourceMatches({ threadRef, rows }: Pick<Reply, "threadRef"> & { rows: SourceMatch[] }) {
  const thread = useThreadShell(threadRef);
  const own = useProject(
    thread ? scopeProjectRef(threadRef.environmentId, thread.projectId) : null,
  );
  const { project } = useManuscriptProject(threadRef, own);
  return project && <MatchList threadRef={threadRef} study={project} rows={rows} />;
}

/** Below a finished reply: the sentences it checked and what to do next. */
export function ReplyFollowUps({
  threadRef,
  messageId,
  text,
  ask,
}: Reply & { ask: ((text: string) => void) | undefined }) {
  const rows = sourceMatches(text);
  const steps = nextSteps(text);
  return (
    <>
      {rows && <SourceMatches threadRef={threadRef} rows={rows} />}
      {ask && steps.length > 0 && (
        <NextSteps threadRef={threadRef} messageId={messageId} steps={steps} ask={ask} />
      )}
    </>
  );
}
