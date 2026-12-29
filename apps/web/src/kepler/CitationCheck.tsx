import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { SourceMatch } from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { useProject, useThreadShell } from "../state/entities";
import { askWithManuscript, setTogetherMode } from "./chatMaterial";
import {
  checkCitations,
  type CheckedCitations,
  type CheckedRow,
  type CheckedSource,
  correctReference,
} from "./checkCitations";
import { useManuscriptProject } from "./manuscriptTarget";
import type { Citation } from "./researchPlatforms";

type Study = Parameters<typeof checkCitations>[0];

function Published({ record }: { record: Citation }) {
  const gt = useGT();
  const text = [
    record.title,
    record.authors.length > 1
      ? gt`${{ author: record.authors[0]! }} and others`
      : record.authors[0],
    record.journal,
    record.date.slice(0, 4),
  ]
    .filter(Boolean)
    .join(" · ");
  return /^https?:\/\//u.test(record.url) ? (
    <a className="underline" href={record.url} target="_blank" rel="noreferrer">
      {text}
    </a>
  ) : (
    text
  );
}

/** Whether a source exists, and whether its reference points to it. */
function Reference({
  source: { id, title, reference },
  ask,
  correct,
}: {
  source: CheckedSource;
  ask: (request: string) => void;
  correct: (record: Citation) => void;
}) {
  const gt = useGT();
  const details = { title: gt`title`, authors: gt`authors`, year: gt`year`, doi: gt`DOI` };
  const typed = title === id;
  const request =
    title === null
      ? gt`My manuscript cites ${{ id }}, but that is not among my sources. Find out which source belongs there, or take the citation out.`
      : gt`Kepler could not confirm that this source exists or that its DOI is right: ${{ title }}. Find out whether it is a real paper. If it is not, find a real source that supports the sentences citing it, or take the citation out.`;
  const fix = (
    <Button size="xs" variant="outline" onClick={() => ask(request)}>
      <T>Fix</T>
    </Button>
  );
  if (reference === "waiting")
    return (
      <p role="status" className="text-muted-foreground">
        <T>Looking this paper up…</T>
      </p>
    );
  if (!reference)
    return (
      <>
        <p>
          <strong>
            <T>Not among your sources</T>
          </strong>
        </p>
        {fix}
      </>
    );
  if (reference.status === "offline")
    return (
      <p>
        <T>Kepler could not look this source up just now. Hide the list and show it again.</T>
      </p>
    );
  if (reference.status === "missing")
    return (
      <>
        <p>
          <strong>
            <T>No published record found.</T>
          </strong>{" "}
          <T>
            It may not exist. Books, reports and websites are often not in these records, so check
            those yourself.
          </T>
        </p>
        {fix}
      </>
    );
  const { record } = reference;
  if (reference.status === "other")
    return (
      <>
        <p>
          <strong>
            <T>The DOI belongs to another paper:</T>
          </strong>{" "}
          <Published record={record} />
        </p>
        {fix}
      </>
    );
  if (!reference.wrong.length)
    return (
      <p className="text-muted-foreground">
        <T>Real paper, and the reference is right:</T> <Published record={record} />
      </p>
    );
  const wrong = reference.wrong.map((detail) => details[detail]).join(", ");
  return (
    <>
      <p>
        <strong>{gt`Real paper, but your reference differs: ${{ wrong }}.`}</strong>{" "}
        <T>Published as:</T> <Published record={record} />
      </p>
      <Button
        size="xs"
        variant="outline"
        onClick={() =>
          typed
            ? ask(
                gt`Correct this reference in my manuscript, and where I cite it: ${{ id }}` +
                  "\n\n" +
                  [record.authors.join("; "), record.title, record.journal, record.date, record.doi]
                    .filter(Boolean)
                    .join(" · "),
              )
            : correct(record)
        }
      >
        <T>Use the published details</T>
      </Button>
    </>
  );
}

function Sentence({ checked, ask }: { checked: CheckedRow; ask: (request: string) => void }) {
  const gt = useGT();
  const { row, place, settled } = checked;
  const { sentence, source, quote, match, why } = row;
  const verdicts: Record<SourceMatch["match"], string> = {
    yes: settled
      ? gt`Supports it`
      : gt`The AI says it supports this, but Kepler could not confirm the quote`,
    partly: gt`Supports it only partly`,
    no: gt`Does not support it`,
    unread: gt`The AI could not read this source`,
  };
  const where = !place
    ? gt`Kepler did not find this quote in your saved sources. Check it yourself.`
    : place.paper
      ? gt`Word for word in ${{ title: place.paper }}, page ${{ page: place.page }}.`
      : place.source === source
        ? gt`Word for word in your saved source.`
        : gt`These words are in ${{ other: place.source }}, not in ${{ source }}.`;
  return (
    <li className="space-y-1">
      <p>{sentence}</p>
      {quote && (
        <blockquote className="border-s-2 ps-2 text-muted-foreground">
          {quote}
          <span className="block text-xs">{where}</span>
        </blockquote>
      )}
      <p>
        <strong>{verdicts[match]}</strong>
        {why && " · " + why}
      </p>
      {!settled && (
        <Button
          size="xs"
          variant="outline"
          onClick={() =>
            ask(
              (match === "yes"
                ? gt`Kepler did not find your quote for this sentence in ${{ source }}. Read the source again. If it does not support the sentence, correct the sentence or find a source that does.`
                : gt`This sentence of my manuscript is not supported by its source ${{ source }}. Correct the sentence, or find a source that supports it.`) +
                "\n\n> " +
                sentence,
            )
          }
        >
          <T>Fix</T>
        </Button>
      )}
    </li>
  );
}

function CitationList({
  threadRef,
  study,
  rows,
}: {
  threadRef: ScopedThreadRef;
  study: Study;
  rows: readonly SourceMatch[];
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<CheckedCitations | "failed" | null>(null);
  const [notice, setNotice] = useState("");
  const off = rows.filter(({ match }) => match !== "yes").length;
  const ask = (request: string) => {
    setTogetherMode(threadRef.threadId, undefined);
    askWithManuscript(threadRef, request);
  };
  const latest = useRef(0);
  const check = () => {
    const turn = ++latest.current;
    return checkCitations(study, rows, (found) => {
      if (turn === latest.current) setChecked(found);
    })
      .catch(() => false)
      .then((opened) => {
        if (!opened && turn === latest.current) setChecked("failed");
      });
  };
  const toggle = () => {
    setOpen(!open);
    if (open) return;
    setChecked(null);
    void check();
  };
  const correct = (id: string) => (record: Citation) =>
    void correctReference(study, id, record)
      .catch(() => false)
      .then((done) => {
        setNotice(done ? "" : gt`The reference could not be changed. Try again.`);
        return check();
      });
  const sources = checked && checked !== "failed" ? checked.sources : [];
  const waiting = sources.filter(({ reference }) => reference === "waiting").length;
  const doubtful = sources.filter(
    ({ reference }) =>
      reference !== "waiting" && (reference?.status !== "real" || reference.wrong.length > 0),
  ).length;
  return (
    <section
      aria-label={gt`Citation check`}
      className="mt-3 space-y-2 rounded-lg border p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          {off
            ? gt`${{ count: rows.length }} citations checked. The AI has doubts about ${{ off }}.`
            : gt`${{ count: rows.length }} citations checked. The AI found support for all of them.`}
        </p>
        <Button size="xs" variant="outline" aria-expanded={open} onClick={toggle}>
          {open ? gt`Hide citations` : gt`Show citations`}
        </Button>
      </div>
      {notice && <p role="alert">{notice}</p>}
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
          <p role="status">
            {waiting
              ? gt`Kepler is looking up each paper itself. Still to do: ${{ waiting }} of ${{ total: checked.sources.length }}.`
              : doubtful
                ? gt`Sources to look at: ${{ doubtful }} of ${{ total: checked.sources.length }}.`
                : gt`All ${{ total: checked.sources.length }} sources are real papers with the right reference.`}
          </p>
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
            {checked.sources.map((source) => (
              <li key={source.id} className="space-y-2 py-3">
                <h4 className="font-medium break-words">
                  {source.title === source.id
                    ? source.id
                    : [source.id, source.title].filter(Boolean).join(" · ")}
                </h4>
                <Reference source={source} ask={ask} correct={correct(source.id)} />
                <ul className="space-y-3 ps-3">
                  {source.rows.map((row) => (
                    <Sentence key={row.row.sentence + row.row.quote} checked={row} ask={ask} />
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Each citation a reply checked: is the paper real, is the reference right, does it support the text. */
export function CitationCheck({
  threadRef,
  rows,
}: {
  threadRef: ScopedThreadRef;
  rows: readonly SourceMatch[];
}) {
  const thread = useThreadShell(threadRef);
  const own = useProject(
    thread ? scopeProjectRef(threadRef.environmentId, thread.projectId) : null,
  );
  const { project } = useManuscriptProject(threadRef, own);
  return project && <CitationList threadRef={threadRef} study={project} rows={rows} />;
}
