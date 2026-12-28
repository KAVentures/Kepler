import { useState } from "react";
import { T, useGT } from "gt-react";
import {
  indexSources,
  searchSources,
  votesOn,
  type Ballot,
  type Outcome,
  type ScreenStage,
  type ScreeningFlow,
  type Vote,
} from "@t3tools/client-runtime/research-room";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { ChoiceButtons, PaperDetails } from "./ScreeningCard";
import { useChoiceNames } from "./ScreeningConflict";
import { relabel, type Paper, type Screening } from "./screeningData";

const pageSize = 20;
type Row = { paper: Paper; of?: string; stage: ScreenStage; result?: Outcome };

function RecordRow({
  row,
  plan,
  ballots,
  reviewer,
  papers,
  clearVote,
  settle,
  change,
}: {
  row: Row;
  plan: Screening;
  ballots: readonly Ballot[];
  reviewer: number;
  papers: readonly Paper[];
  clearVote: (stage: ScreenStage, id: string) => void;
  settle: (choice: Omit<Vote, "at">) => void;
  change: (next: (item: Paper) => Paper) => void;
}) {
  const gt = useGT();
  const names = useChoiceNames();
  const { paper, of, stage, result } = row;
  const [target, setTarget] = useState("");
  const votes = votesOn(ballots, stage, paper.id);
  const mine = votes.find((vote) => vote.reviewer === reviewer);
  const settled = plan.settled[stage][paper.id];
  const marked = relabel(papers, paper.id, target.trim().toUpperCase());
  const unmarked = relabel(papers, paper.id, null);
  const status = of
    ? gt`Duplicate of ${{ record: of }}`
    : result?.state === "decided"
      ? [
          stage === "title" && result.choice === "include" ? "" : names[result.choice],
          result.reason,
        ]
          .filter(Boolean)
          .join(" · ")
      : result?.state === "conflict"
        ? gt`Reviewers disagree`
        : stage === "full"
          ? gt`Waiting for a full-text decision`
          : gt`Waiting for a title and abstract decision`;
  return (
    <details className="border-t py-2">
      <summary className="cursor-pointer break-words">
        {paper.id} · {paper.record.title}
        <span className="block text-xs text-muted-foreground">{status}</span>
      </summary>
      <div className="mt-2 space-y-3 rounded-lg bg-muted/40 p-3">
        <PaperDetails paper={paper} />
        {of ? (
          <Button size="sm" variant="outline" onClick={() => unmarked && change(unmarked)}>
            <T>Not a duplicate</T>
          </Button>
        ) : (
          <>
            {result?.state === "waiting" && mine && (
              <Button size="sm" variant="outline" onClick={() => clearVote(stage, paper.id)}>
                <T>Withdraw my decision</T> · {names[mine.choice]}
              </Button>
            )}
            {result?.state === "decided" && (
              <>
                <p className="text-xs">
                  {votes
                    .map((vote) => plan.reviewers[vote.reviewer] + ": " + names[vote.choice])
                    .join(" · ")}
                  {settled && (
                    <>
                      {" · "}
                      <T>Settled by</T> {settled.by}
                      {settled.note && " · " + settled.note}
                    </>
                  )}
                </p>
                <details>
                  <summary className="cursor-pointer text-xs">
                    <T>Change this decision</T>
                  </summary>
                  <div className="mt-2">
                    <ChoiceButtons
                      stage={stage}
                      reasons={plan.reasons}
                      unsure={false}
                      choose={settle}
                    />
                  </div>
                </details>
              </>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="w-36"
                size="sm"
                aria-label={gt`Duplicate of record`}
                placeholder={gt`Duplicate of, e.g. R12`}
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!marked}
                onClick={() => {
                  if (marked) change(marked);
                  setTarget("");
                }}
              >
                <T>Mark as duplicate</T>
              </Button>
            </div>
          </>
        )}
      </div>
    </details>
  );
}

export function ScreeningRecords({
  plan,
  flow,
  papers,
  ballots,
  reviewer,
  clearVote,
  settle,
  relabel: change,
}: {
  plan: Screening;
  flow: ScreeningFlow<Paper>;
  papers: readonly Paper[];
  ballots: readonly Ballot[];
  reviewer: number;
  clearVote: (stage: ScreenStage, id: string) => void;
  settle: (stage: ScreenStage, id: string, choice: Omit<Vote, "at">, note: string) => void;
  relabel: (id: string, next: (item: Paper) => Paper) => void;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const rows: Row[] = [
    ...flow.rows.map(({ item, title, full }): Row =>
      full
        ? { paper: item, stage: "full", result: full }
        : { paper: item, stage: "title", result: title },
    ),
    ...flow.duplicates.map(({ item, of }): Row => ({ paper: item, of, stage: "title" })),
  ];
  const filters: Record<string, { label: string; test: (row: Row) => boolean }> = {
    all: { label: gt`All records`, test: () => true },
    included: {
      label: gt`Included`,
      test: ({ stage, result }) =>
        stage === "full" && result?.state === "decided" && result.choice === "include",
    },
    excluded: {
      label: gt`Excluded`,
      test: ({ result }) => result?.state === "decided" && result.choice === "exclude",
    },
    waiting: { label: gt`Waiting`, test: ({ result }) => result?.state === "waiting" },
    duplicates: { label: gt`Duplicates`, test: ({ of }) => of !== undefined },
  };
  const wanted = query.trim().toUpperCase();
  const kept = rows.filter(filters[filter]!.test);
  const matches = /^R\d+$/u.test(wanted)
    ? kept.filter((row) => row.paper.id === wanted)
    : query.trim()
      ? searchSources(
          indexSources(
            kept.map((row) => ({
              id: row.paper.id,
              title: row.paper.record.title,
              text: row.paper.record.abstract,
              record: { ...row.paper.record, journal: row.paper.record.journal ?? "" },
              row,
            })),
          ),
          query,
        ).map((hit) => hit.source.row)
      : kept;
  const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const current = Math.min(page, last);
  return (
    <div className="space-y-3">
      <Input
        type="search"
        aria-label={gt`Search records`}
        placeholder={gt`Title, author, DOI, abstract or R12`}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(0);
        }}
      />
      <div className="flex flex-wrap gap-1">
        {Object.entries(filters).map(([id, { label }]) => (
          <Button
            key={id}
            size="sm"
            variant={filter === id ? "outline" : "ghost"}
            aria-pressed={filter === id}
            onClick={() => {
              setFilter(id);
              setPage(0);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <div>
        {matches.slice(current * pageSize, (current + 1) * pageSize).map((row) => (
          <RecordRow
            key={row.paper.id + row.stage}
            row={row}
            plan={plan}
            ballots={ballots}
            reviewer={reviewer}
            papers={papers}
            clearVote={clearVote}
            settle={(choice) => settle(row.stage, row.paper.id, choice, "")}
            change={(next) => change(row.paper.id, next)}
          />
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs">
        <Button
          size="sm"
          variant="outline"
          disabled={!current}
          onClick={() => setPage(current - 1)}
        >
          <T>Previous</T>
        </Button>
        {matches.length ? current + 1 : 0}/{matches.length ? last + 1 : 0} · {matches.length}
        <Button
          size="sm"
          variant="outline"
          disabled={current === last}
          onClick={() => setPage(current + 1)}
        >
          <T>Next</T>
        </Button>
      </div>
    </div>
  );
}
