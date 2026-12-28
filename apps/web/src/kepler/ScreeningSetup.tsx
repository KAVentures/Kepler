import { useState } from "react";
import { T, useGT } from "gt-react";
import { uniqueRecords } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { newMessageId } from "../lib/utils";
import { FileButton } from "./StudyStatus";
import { parseLibrary } from "./referenceExchange";
import {
  numberPapers,
  papersFile,
  splitPapers,
  type Paper,
  type Screening,
  type Search,
} from "./screeningData";
import { studyFile } from "./studyFiles";

const note = "text-xs leading-relaxed text-muted-foreground";
async function readResults(file: File) {
  if (file.size > 50_000_000) throw new Error("Search export too large");
  return parseLibrary(await file.text(), new Date().toISOString(), 20_000);
}

export function ScreeningSetup({
  project,
  plan,
  papers,
  save,
}: {
  project: EnvironmentProject;
  plan: Screening;
  papers: readonly Paper[];
  save: (next: Partial<Screening>) => Promise<boolean>;
}) {
  const gt = useGT();
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [found, setFound] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reasons, setReasons] = useState<string>();
  async function add(file: File) {
    setBusy(true);
    setMessage("");
    try {
      const { records, skipped } = await readResults(file);
      const id = newMessageId();
      const added = numberPapers(plan, id, papers, records);
      const parts = splitPapers(added);
      const files = parts.map((_, i) => plan.nextFile + i);
      const search: Search = {
        id,
        source: source.trim(),
        query: query.trim(),
        date,
        found: /^\d+$/u.test(found) ? Number(found) : null,
        files,
        skipped,
      };
      // The records go first, so the list of searches never names a file that is not there.
      const written = await Promise.all(
        parts.map((items, i) => studyFile(project, papersFile(files[i]!)).save({ items }, true)),
      );
      const saved =
        written.every(Boolean) &&
        (await save({
          nextRecord: plan.nextRecord + added.length,
          nextFile: plan.nextFile + files.length,
          searches: [...plan.searches, search],
        }));
      if (saved) {
        setSource("");
        setQuery("");
        setFound("");
        setMessage(gt`Search results added.`);
      } else setMessage(gt`The search results could not be saved in the study folder.`);
    } catch {
      setMessage(
        gt`Could not read the file. Export the results as PubMed, RIS, BibTeX or CSL JSON, up to 20,000 records and 50 MB.`,
      );
    }
    setBusy(false);
  }
  const { duplicates } = uniqueRecords(papers);
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <label className="block space-y-1">
          <span className="font-medium">
            <T>Eligibility criteria</T>
          </span>
          <Textarea
            rows={3}
            defaultValue={plan.criteria}
            placeholder={gt`Which people, treatments, comparisons, outcomes and study types belong in this review?`}
            onBlur={(event) => {
              if (event.target.value !== plan.criteria) void save({ criteria: event.target.value });
            }}
          />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">
            <T>Reasons for excluding a full text, one per line</T>
          </span>
          <Textarea
            rows={4}
            value={reasons ?? plan.reasons.join("\n")}
            onChange={(event) => setReasons(event.target.value)}
            onBlur={() => {
              if (reasons === undefined) return;
              const next = [
                ...new Set(
                  reasons
                    .split("\n")
                    .map((reason) => reason.trim())
                    .filter(Boolean),
                ),
              ];
              if (next.length) void save({ reasons: next });
              setReasons(undefined);
            }}
          />
        </label>
        <label className="flex flex-wrap items-center gap-2">
          <T>Decisions needed for each paper</T>
          <select
            className="rounded-lg border bg-background p-2"
            value={plan.needed}
            onChange={(event) => void save({ needed: event.target.value === "1" ? 1 : 2 })}
          >
            <option value={2}>{gt`Two people, separately`}</option>
            <option value={1}>{gt`One person`}</option>
          </select>
        </label>
        <p className={note}>
          <T>
            Kepler hides what the other person chose until you have both decided. Anyone who opens
            the files in this study folder can still read the decisions.
          </T>
        </p>
      </div>
      <div className="space-y-2">
        <strong>
          <T>Searches</T>
        </strong>
        {plan.searches.map((search) => {
          const own = papers.filter((paper) => paper.search === search.id);
          const repeated = duplicates.filter(({ item }) => item.search === search.id).length;
          return (
            <div key={search.id} className="space-y-1 rounded-lg border p-3 break-words">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="font-medium">
                  {search.source} · {search.date}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (
                      window.confirm(
                        gt`Remove this search and its records from the review? Decisions on them no longer count.`,
                      )
                    )
                      void save({
                        searches: plan.searches.filter((item) => item.id !== search.id),
                      });
                  }}
                >
                  <T>Remove</T>
                </Button>
              </div>
              {search.query && <p className="font-mono text-xs">{search.query}</p>}
              <p className={note}>
                {own.length} <T>records</T> · {repeated} <T>duplicates</T>
                {search.skipped > 0 && (
                  <>
                    {" · "}
                    {search.skipped} <T>skipped without titles</T>
                  </>
                )}
              </p>
              {search.found !== null && search.found !== own.length && (
                <p className="text-xs font-medium">
                  <T>The database reported a different number of results</T> · {search.found}
                </p>
              )}
            </div>
          );
        })}
        <div className="space-y-2 rounded-lg border p-3">
          <p className="font-medium">
            <T>Add search results</T>
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              aria-label={gt`Database`}
              placeholder={gt`Database, e.g. PubMed`}
              value={source}
              onChange={(event) => setSource(event.target.value)}
            />
            <Input
              type="date"
              aria-label={gt`Date of the search`}
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
            <Input
              inputMode="numeric"
              aria-label={gt`Results reported (optional)`}
              placeholder={gt`Results reported (optional)`}
              value={found}
              onChange={(event) => setFound(event.target.value.trim())}
            />
          </div>
          <Textarea
            rows={2}
            aria-label={gt`Exact search`}
            placeholder={gt`Paste the exact search you ran`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <fieldset disabled={busy || !source.trim() || !date}>
            <FileButton
              label={gt`Choose the exported results`}
              accept=".nbib,.txt,.ris,.bib,.bibtex,.json"
              choose={([file]) => file && void add(file)}
            >
              {busy ? gt`Reading references…` : gt`Choose the exported results`}
            </FileButton>
          </fieldset>
          {!source.trim() && (
            <p className={note}>
              <T>Name the database first. PRISMA reports each one separately.</T>
            </p>
          )}
        </div>
        {message && <p role="status">{message}</p>}
      </div>
    </div>
  );
}
